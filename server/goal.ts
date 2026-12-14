import type { PluginServerContext } from "@getpaseo/plugin/server";
import { goalSnapshotRpc, goalStartRpc, goalStatusRpc, goalStopRpc } from "../shared/goal";

// The server bundle resolves @getpaseo/plugin types but not @getpaseo/client.
// Keep the small surface this plugin uses so a Git install needs no client package.
interface PaseoAgentRunResult {
  // Paseo reports "idle" when the turn finished without needing attention.
  status: "idle" | "error" | "permission" | "timeout" | string;
  lastMessage?: string | null;
  error?: string | null;
}

interface PaseoAgentRef {
  run(prompt: string, options?: { timeoutMs?: number }): Promise<PaseoAgentRunResult>;
  refresh(): Promise<{ agent: { provider?: string | null } } | null | undefined>;
}

interface PaseoApi {
  agents: {
    ref(agentId: string): PaseoAgentRef;
  };
}

const MAX_TURN_MS = 30 * 60 * 1000;
const MAX_INTERVAL_MIN = 120;
const MAX_RUNS_LIMIT = 50;

interface GoalLoop {
  agentId: string;
  paseo: PaseoApi;
  goal: string;
  intervalMinutes: number;
  maxRuns: number;
  runs: number;
  startedAt: number;
  nextRunAt: number | null;
  timer: ReturnType<typeof setTimeout> | null;
  running: boolean;
  stopped: boolean;
  stopReason: string | null;
  lastMessage: string | null;
}

const loops = new Map<string, GoalLoop>();

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function truncate(value: string, max: number): string {
  const oneLine = value.replace(/\s+/g, " ").trim();
  return oneLine.length <= max ? oneLine : `${oneLine.slice(0, max - 1)}…`;
}

async function notify(
  server: PluginServerContext,
  agentId: string,
  title: string,
  body: string,
): Promise<void> {
  try {
    await server.notifications.send({
      title,
      body,
      key: `doubao-goal:${agentId}:${Date.now()}`,
      open: { type: "agent", agentId },
    });
  } catch {
    // Notifications are best-effort; the loop must keep working without them.
  }
}

function buildPrompt(loop: GoalLoop): string {
  return [
    "你正在执行一个由 Paseo 插件 /goal 设置的长期目标，不要等待用户新指令。",
    "",
    `目标：${loop.goal}`,
    "",
    "这一轮的要求：",
    "1. 先回顾最近对话和当前工作区里的进度记录，确认上次做到哪里。",
    "2. 只推进一个最小的、可验证的下一步，并把结果或进度写下来。",
    "3. 不要重复已完成的工作，不要只做泛泛总结。",
    "4. 如果目标已经完成，或遇到无法自行解决的阻塞，请在回复最后单独一行写：GOAL_DONE: <原因>",
  ].join("\n");
}

function stopLoop(loop: GoalLoop, reason: string): void {
  if (loop.stopped) return;
  loop.stopped = true;
  loop.stopReason = reason;
  loop.nextRunAt = null;
  if (loop.timer) {
    clearTimeout(loop.timer);
    loop.timer = null;
  }
}

function runsText(loop: GoalLoop): string {
  return loop.maxRuns > 0 ? `${loop.runs}/${loop.maxRuns} 次` : `${loop.runs} 次（不限）`;
}

function statusText(loop: GoalLoop): string {
  const goal = truncate(loop.goal, 100);
  if (loop.stopped) {
    return `已停止（${loop.stopReason ?? "未知原因"}）。已跑 ${runsText(loop)}。目标：${goal}`;
  }
  if (loop.running) {
    return `正在跑当前一轮。已跑 ${runsText(loop)}。目标：${goal}`;
  }
  const next = loop.nextRunAt
    ? `下次约 ${Math.max(0, Math.ceil((loop.nextRunAt - Date.now()) / 60_000))} 分钟后。`
    : "";
  return `运行中：每 ${loop.intervalMinutes} 分钟，已跑 ${runsText(loop)}。${next}目标：${goal}`;
}

async function tick(server: PluginServerContext, loop: GoalLoop): Promise<void> {
  if (loop.stopped) return;
  loop.running = true;
  loop.nextRunAt = null;

  try {
    const agent = loop.paseo.agents.ref(loop.agentId);
    const result = await agent.run(buildPrompt(loop), { timeoutMs: MAX_TURN_MS });
    loop.runs += 1;
    loop.lastMessage = result.lastMessage ?? null;

    // The user may have stopped or replaced this loop while the turn was running.
    if (loop.stopped) return;

    if (result.status === "permission") {
      stopLoop(loop, "需要你在 Paseo 里授权");
      await notify(server, loop.agentId, "Doubao Goal 暂停", "这一轮需要你授权，续跑已暂停。处理完后重新 /goal 即可。");
      return;
    }

    if (result.status === "error") {
      stopLoop(loop, result.error ?? "运行出错");
      await notify(server, loop.agentId, "Doubao Goal 已停止", statusText(loop));
      return;
    }

    if (result.status === "timeout") {
      stopLoop(loop, "单轮超时");
      await notify(server, loop.agentId, "Doubao Goal 已停止", statusText(loop));
      return;
    }

    if (result.lastMessage && /GOAL_DONE\s*[:：]/i.test(result.lastMessage)) {
      stopLoop(loop, "目标完成");
      await notify(server, loop.agentId, "Doubao Goal 完成", statusText(loop));
      return;
    }

    if (loop.maxRuns > 0 && loop.runs >= loop.maxRuns) {
      stopLoop(loop, `达到最大续跑次数 ${loop.maxRuns}`);
      await notify(server, loop.agentId, "Doubao Goal 已停止", statusText(loop));
      return;
    }

    const delay = loop.intervalMinutes * 60_000;
    loop.nextRunAt = Date.now() + delay;
    loop.timer = setTimeout(() => {
      void tick(server, loop);
    }, delay);
  } catch (error) {
    stopLoop(loop, error instanceof Error ? error.message : String(error));
    await notify(server, loop.agentId, "Doubao Goal 已停止", statusText(loop));
  } finally {
    loop.running = false;
  }
}

export function registerGoal(server: PluginServerContext): void {
  server.handle(goalStartRpc, async (input, { paseo }) => {
    const goal = input.goal.trim();
    if (!goal) {
      const message = "点输入框上方的 Goal 胶囊，或直接用 /goal <目标>。";
      await notify(server, input.agentId, "Doubao Goal", message);
      return { ok: false, message };
    }

    let provider = "";
    try {
      const refreshed = await paseo.agents.ref(input.agentId).refresh();
      if (!refreshed) {
        const message = "找不到这个 agent，可能已经被归档或删除。";
        await notify(server, input.agentId, "Doubao Goal", message);
        return { ok: false, message };
      }
      provider = String(refreshed.agent.provider ?? "");
    } catch (error) {
      const message = `读取 agent 失败：${error instanceof Error ? error.message : String(error)}`;
      await notify(server, input.agentId, "Doubao Goal", message);
      return { ok: false, message };
    }

    if (!provider.toLowerCase().startsWith("doubao")) {
      const message = `这个插件只对 doubao agent 生效，当前 provider 是 ${provider || "未知"}。`;
      await notify(server, input.agentId, "Doubao Goal", message);
      return { ok: false, message };
    }

    const previous = loops.get(input.agentId);
    if (previous) stopLoop(previous, "被新的 goal 替换");

    const intervalMinutes = clamp(input.intervalMinutes, 1, MAX_INTERVAL_MIN);
    const maxRuns = clamp(input.maxRuns, 0, MAX_RUNS_LIMIT);
    const loop: GoalLoop = {
      agentId: input.agentId,
      paseo,
      goal,
      intervalMinutes,
      maxRuns,
      runs: 0,
      startedAt: Date.now(),
      nextRunAt: null,
      timer: null,
      running: false,
      stopped: false,
      stopReason: null,
      lastMessage: null,
    };
    loops.set(input.agentId, loop);

    const message = `Goal 已启动：每 ${intervalMinutes} 分钟续跑，${maxRuns > 0 ? `最多 ${maxRuns} 次` : "不限次数"}。目标：${truncate(goal, 120)}`;
    await notify(server, input.agentId, "Doubao Goal 已启动", message);
    void tick(server, loop);
    return { ok: true, message };
  });

  server.handle(goalStopRpc, async (input) => {
    const loop = loops.get(input.agentId);
    if (!loop) {
      const message = "当前 agent 没有运行中的 goal。";
      await notify(server, input.agentId, "Doubao Goal", message);
      return { ok: false, message };
    }
    if (loop.stopped) {
      const message = `Goal 已经停止（${loop.stopReason ?? "未知原因"}）。`;
      await notify(server, input.agentId, "Doubao Goal", message);
      return { ok: true, message };
    }
    stopLoop(loop, "手动停止");
    const message = `Goal 已停止。已跑 ${runsText(loop)}。`;
    await notify(server, input.agentId, "Doubao Goal 已停止", message);
    return { ok: true, message };
  });

  server.handle(goalStatusRpc, async (input) => {
    const loop = loops.get(input.agentId);
    const message = loop
      ? statusText(loop)
      : "当前 agent 没有 goal。点输入框上方的 Goal 胶囊，或 /goal <目标> 启动。";
    await notify(server, input.agentId, "Doubao Goal 状态", message);
    return { ok: Boolean(loop), message };
  });

  server.handle(goalSnapshotRpc, async (input) => {
    const loop = loops.get(input.agentId);
    if (!loop) {
      return {
        active: false,
        running: false,
        stopped: false,
        goal: "",
        intervalMinutes: 10,
        maxRuns: 12,
        runs: 0,
        nextRunAt: null,
        stopReason: null,
      };
    }
    return {
      active: !loop.stopped,
      running: loop.running,
      stopped: loop.stopped,
      goal: loop.goal,
      intervalMinutes: loop.intervalMinutes,
      maxRuns: loop.maxRuns,
      runs: loop.runs,
      nextRunAt: loop.nextRunAt,
      stopReason: loop.stopReason,
    };
  });
}

export function disposeGoals(): void {
  for (const loop of loops.values()) stopLoop(loop, "插件已停用");
  loops.clear();
}
