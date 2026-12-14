# doubao-goal

[English](README.md) | 中文

一个很小的 Paseo 本地插件：给 `doubao` provider 的 agent 加一个 **Goal 胶囊**，按固定间隔往同一个会话里续跑。也保留了 `/goal` 命令给习惯键盘的人。

它不是 provider 级真正的 goal，只是把“继续做，直到完成”变成周期性 prompt；插件禁用或 Paseo 重启后，循环就没了。

## 前置条件

- Paseo 0.20.2 或更高版本（`paseo-plugin.json` 里声明的最低版本）。
- 已安装 doubao provider 插件，agent 的 `provider` 以 `doubao` 开头。

## 胶囊（推荐）

在 doubao agent 的输入框上方点 **Goal**：

- 填目标，例如“把这份调研报告写完”。
- 选间隔：5 / 10 / 30 / 60 分钟。
- 选最多跑几次：6 / 12 / 24 / 50。
- 点“启动”；运行中胶囊会显示 `Goal 已跑/上限`，再点开可以“更新目标”或“停止”。

不用记命令。

## 命令（可选）

```text
/goal 把这份调研报告写完
/goal 15m x20 把这份调研报告写完
/goal status
/goal stop
```

- 只写目标是默认用法：每 10 分钟，最多 12 次。
- `15m`：可选间隔，支持 `s` / `m` / `h`，范围 1–120 分钟，最小 1 分钟。一轮就是一次完整对话回合，间隔再短也省不掉回合本身的耗时。超出范围会夹到边界值。
- `x20`：可选最大次数，范围 1–50；`x0` 表示不限次数。超出范围会夹到边界值。
- `/goal status`：发一条 Paseo 通知，显示当前进度。
- `/goal stop`：停止当前 agent 的循环。

## 行为

- 只对 `provider` 以 `doubao` 开头的 agent 生效；其他 agent 不显示胶囊。
- 启动后立刻跑第一轮，之后每轮结束后再等间隔跑下一轮（不会重叠）。
- 每轮 prompt 要求 agent：回顾进度 → 只推进一个最小可验证步骤 → 写进度；完成时在最后一行输出 `GOAL_DONE: <原因>`。
- 检测到 `GOAL_DONE`、权限请求、错误、单轮超时或达到最大次数时停止，并发通知。
- 单轮最多 30 分钟，超时按失败停止循环。
- 同一个 agent 同时只有一个循环；再次启动会替换旧的。

## 安装 / 启停

```powershell
paseo plugin install git:https://github.com/fly8848/paseo-doubao-goal.git
paseo plugin reload doubao-goal
paseo plugin disable doubao-goal
paseo plugin enable doubao-goal
```

本地开发时才用 `paseo plugin install ./paseo-doubao-goal`；日常安装直接走上面的 Git 地址，插件目录可以随便挪。

- 改本地开发目录的代码：`paseo plugin reload doubao-goal`。
- Git 安装要跟进新提交：`paseo plugin update doubao-goal`（只查看可加 `--check`）。

如果 composer 里没看到 Goal 胶囊，重载 Paseo 窗口（Ctrl+R）或重启 app。

## 开发

需要 Node 20.19.4 或更高版本（`react-native` 的要求）。

```powershell
npm ci
npm run typecheck
```

没有构建步骤（`tsc --noEmit`），目前也没有测试；`typecheck` 是唯一的自动检查。

## 限制

- 循环状态在插件进程内存里，Paseo/daemon 重启后丢失。
- 依赖 Paseo 的 agent 队列，一次只跑一轮；单轮以 `error` 结束就停，不会重试。
- 不是模型 API 反代，也不改变 doubao CLI 的能力边界。

## License

MIT
