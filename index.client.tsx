import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import type {
  PluginClientContext,
  PluginComposerPillItemProps,
  PluginComposerPillPopoverProps,
} from "@getpaseo/plugin/client";
import { useAgent } from "@getpaseo/plugin/client";
import { ComposerPill, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import {
  goalSnapshotRpc,
  goalStartRpc,
  goalStatusRpc,
  goalStopRpc,
} from "./shared/goal";

const INTERVALS = [
  { label: "1 分钟", value: 1 },
  { label: "5 分钟", value: 5 },
  { label: "10 分钟", value: 10 },
  { label: "30 分钟", value: 30 },
  { label: "1 小时", value: 60 },
];

const MAX_RUNS = [
  { label: "6 次", value: 6 },
  { label: "12 次", value: 12 },
  { label: "24 次", value: 24 },
  { label: "50 次", value: 50 },
  { label: "不限", value: 0 },
];

type Snapshot = {
  active: boolean;
  running: boolean;
  stopped: boolean;
  goal: string;
  intervalMinutes: number;
  maxRuns: number;
  runs: number;
  nextRunAt: number | null;
  stopReason: string | null;
};

type Theme = PluginComposerPillPopoverProps["theme"];

function runsLabel(snapshot: Snapshot): string {
  return snapshot.maxRuns > 0 ? `${snapshot.runs}/${snapshot.maxRuns}` : `${snapshot.runs}（不限）`;
}

function formatSnapshot(snapshot: Snapshot | null): string {
  if (!snapshot) return "读取状态中…";
  if (snapshot.stopped) {
    return `已停止${snapshot.stopReason ? `：${snapshot.stopReason}` : ""} · ${runsLabel(snapshot)}`;
  }
  if (!snapshot.active) return "未启动";
  const next = snapshot.nextRunAt
    ? ` · 下次约 ${Math.max(0, Math.ceil((snapshot.nextRunAt - Date.now()) / 60_000))} 分钟后`
    : "";
  return `${snapshot.running ? "正在跑" : "运行中"} · 每 ${snapshot.intervalMinutes} 分钟 · ${runsLabel(snapshot)}${next}`;
}

function Chip({
  label,
  selected,
  theme,
  onPress,
}: {
  label: string;
  selected: boolean;
  theme: Theme;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? theme.colors.accent : theme.colors.border,
        backgroundColor: selected ? theme.colors.accent : theme.colors.surface1,
      }}
    >
      <Text
        style={{
          color: selected ? theme.colors.accentForeground : theme.colors.foreground,
          fontSize: 12,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function parseInterval(token: string): number | null {
  const match = /^(\d+(?:\.\d+)?)(s|m|h)$/i.exec(token);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = match[2].toLowerCase();
  const minutes = unit === "s" ? value / 60 : unit === "h" ? value * 60 : value;
  return Math.max(1, Math.min(120, Math.round(minutes)));
}

function parseMaxRuns(token: string): number | null {
  const match = /^x(\d+)$/i.exec(token);
  if (!match) return null;
  const value = Number(match[1]);
  if (!Number.isFinite(value) || value < 0) return null;
  return Math.max(0, Math.min(50, Math.round(value)));
}

export default function contribute(client: PluginClientContext) {
  function GoalPopover({ agentId, theme, close }: PluginComposerPillPopoverProps) {
    const toast = useToast();
    const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
    const [goal, setGoal] = useState("");
    const [intervalMinutes, setIntervalMinutes] = useState(10);
    const [maxRuns, setMaxRuns] = useState(12);
    const [busy, setBusy] = useState(false);

    async function refresh() {
      try {
        const next = await client.rpc(goalSnapshotRpc, { agentId });
        setSnapshot(next);
        setGoal((current) => current || next.goal);
        setIntervalMinutes(next.intervalMinutes);
        setMaxRuns(next.maxRuns);
      } catch {
        // A missing daemon or an old plugin version just leaves the status unknown.
      }
    }

    useEffect(() => {
      void refresh();
    }, [agentId]);

    async function start() {
      const text = goal.trim();
      if (!text) {
        toast.error("先写一下这一轮要推进的目标。");
        return;
      }
      setBusy(true);
      try {
        const result = await client.rpc(goalStartRpc, {
          agentId,
          goal: text,
          intervalMinutes,
          maxRuns,
        });
        if (result.ok) {
          toast.show(result.message, { variant: "success" });
          close();
        } else {
          toast.error(result.message);
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
      } finally {
        setBusy(false);
      }
    }

    async function stop() {
      setBusy(true);
      try {
        const result = await client.rpc(goalStopRpc, { agentId });
        toast.show(result.message, { variant: result.ok ? "success" : "warning" });
        await refresh();
      } catch (error) {
        toast.error(error instanceof Error ? error.message : String(error));
      } finally {
        setBusy(false);
      }
    }

    const active = Boolean(snapshot?.active);

    return (
      <View style={{ width: 340, maxWidth: "100%", padding: 16, gap: 12 }}>
        <View style={{ gap: 4 }}>
          <Text style={{ color: theme.colors.foreground, fontSize: 16, fontWeight: "600" }}>
            Doubao Goal
          </Text>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>
            {formatSnapshot(snapshot)}
          </Text>
        </View>

        <TextInput
          value={goal}
          onChangeText={setGoal}
          placeholder="这一轮要推进的目标，例如：把调研报告写完"
          placeholderTextColor={theme.colors.foregroundMuted}
          multiline
          style={{
            minHeight: 84,
            textAlignVertical: "top",
            color: theme.colors.foreground,
            backgroundColor: theme.colors.surface1,
            borderColor: theme.colors.border,
            borderWidth: 1,
            borderRadius: 10,
            padding: 10,
            fontSize: 13,
          }}
        />

        <View style={{ gap: 6 }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>间隔</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {INTERVALS.map((item) => (
              <Chip
                key={item.value}
                label={item.label}
                selected={intervalMinutes === item.value}
                theme={theme}
                onPress={() => setIntervalMinutes(item.value)}
              />
            ))}
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>最多跑几次</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {MAX_RUNS.map((item) => (
              <Chip
                key={item.value}
                label={item.label}
                selected={maxRuns === item.value}
                theme={theme}
                onPress={() => setMaxRuns(item.value)}
              />
            ))}
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable
            disabled={busy}
            onPress={() => void start()}
            style={{
              flex: 1,
              alignItems: "center",
              paddingVertical: 10,
              borderRadius: 10,
              backgroundColor: busy ? theme.colors.surface2 : theme.colors.accent,
              opacity: busy ? 0.6 : 1,
            }}
          >
            <Text style={{ color: theme.colors.accentForeground, fontSize: 13, fontWeight: "600" }}>
              {busy ? "处理中…" : active ? "更新目标" : "启动"}
            </Text>
          </Pressable>
          {active ? (
            <Pressable
              disabled={busy}
              onPress={() => void stop()}
              style={{
                alignItems: "center",
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: theme.colors.statusDanger,
              }}
            >
              <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>停止</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  function GoalPill({ agentId, openPopover }: PluginComposerPillItemProps) {
    const agent = useAgent(agentId);
    const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
    const isDoubao = Boolean(agent?.provider.toLowerCase().startsWith("doubao"));

    useEffect(() => {
      if (!agentId || !isDoubao) return;
      let cancelled = false;

      async function load() {
        try {
          const next = await client.rpc(goalSnapshotRpc, { agentId });
          if (!cancelled) setSnapshot(next);
        } catch {
          // Keep the last known state.
        }
      }

      void load();
      const timer = setInterval(() => void load(), 5_000);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }, [agentId, isDoubao]);

    if (!isDoubao) return null;

    const active = Boolean(snapshot?.active);
    const label = active ? `Goal ${snapshot?.runs ?? 0}/${snapshot?.maxRuns ?? 0}` : "Goal";
    const title = active
      ? `Doubao Goal：${formatSnapshot(snapshot)}`
      : "给当前 doubao agent 设置周期性续跑目标";

    return (
      <ComposerPill
        icon="Target"
        label={label}
        title={title}
        onPress={() => openPopover(GoalPopover)}
      />
    );
  }

  const removePill = client.addComposerPillItem({
    id: "doubao-goal",
    title: "Doubao Goal",
    Component: GoalPill,
  });

  const removeCommand = client.addSlashCommand({
    name: "goal",
    description: "给当前 doubao agent 设置周期性续跑目标（本地插件，仅启用时生效）",
    argumentHint: "<目标> | status | stop",
    context: "agent",
    async onSubmit({ agent, args, rpc }) {
      const raw = args.trim();
      if (/^(stop|pause|停|停止)$/i.test(raw)) {
        try {
          await rpc(goalStopRpc, { agentId: agent.id });
        } catch (error) {
          console.error("[doubao-goal] stop failed", error);
        }
        return;
      }

      if (/^(status|状态)$/i.test(raw)) {
        try {
          await rpc(goalStatusRpc, { agentId: agent.id });
        } catch (error) {
          console.error("[doubao-goal] status failed", error);
        }
        return;
      }

      const tokens = raw.split(/\s+/).filter(Boolean);
      let index = 0;
      let intervalMinutes = 10;
      let maxRuns = 12;

      const interval = parseInterval(tokens[index] ?? "");
      if (interval !== null) {
        intervalMinutes = interval;
        index += 1;
      }

      const max = parseMaxRuns(tokens[index] ?? "");
      if (max !== null) {
        maxRuns = max;
        index += 1;
      }

      const goal = tokens.slice(index).join(" ");
      try {
        await rpc(goalStartRpc, {
          agentId: agent.id,
          goal,
          intervalMinutes,
          maxRuns,
        });
      } catch (error) {
        console.error("[doubao-goal] start failed", error);
      }
    },
  });

  return () => {
    removePill();
    removeCommand();
  };
}
