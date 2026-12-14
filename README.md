# doubao-goal

English | [中文](README.zh-CN.md)

A deliberately small Paseo plugin: it adds a **Goal pill** to agents whose provider starts with `doubao`, then re-prompts the same session at a fixed interval. A `/goal` command remains for people who prefer the keyboard.

It is not a provider-level goal system. It turns "keep going until done" into a periodic prompt; disabling the plugin or restarting Paseo ends the loop.

## Requirements

- Paseo 0.20.2 or newer, the floor declared in `paseo-plugin.json`.
- The doubao provider plugin, so the agent's `provider` starts with `doubao`.
- The pill and popover labels are Chinese; the pill itself reads `Goal`.

## Pill (recommended)

Click **Goal** above the composer in a doubao agent:

- Enter a goal, for example "finish this research report".
- Pick an interval: 5 / 10 / 30 / 60 minutes.
- Pick a maximum number of runs: 6 / 12 / 24 / 50.
- Click **启动** (Start). While running, the pill shows `Goal runs/limit`; reopen it to update the goal or stop.

No command to remember.

## Command (optional)

```text
/goal finish this research report
/goal 15m x20 finish this research report
/goal status
/goal stop
```

- A bare goal uses the defaults: every 10 minutes, at most 12 runs.
- `15m`: optional interval, `s` / `m` / `h`, 1–120 minutes. The floor is one minute: a run is a full agent turn, so a shorter pause saves nothing. Values outside the range are clamped.
- `x20`: optional maximum runs, 1–50; `x0` means no limit. Values outside the range are clamped.
- `/goal status`: send a Paseo notification with current progress.
- `/goal stop`: stop the loop for the current agent.

## Behavior

- Only agents whose `provider` starts with `doubao` get the pill.
- The first run starts immediately; each later run waits for the previous one to finish, so runs never overlap.
- Each prompt asks the agent to review progress, advance one minimal verifiable step, and write down progress. On completion it ends with `GOAL_DONE: <reason>`.
- Stops on `GOAL_DONE`, a permission request, an error, a per-run timeout, or the run limit; sends a notification.
- Each run is capped at 30 minutes; a slower turn counts as a timeout and stops the loop.
- One loop per agent; starting again replaces the old one.

## Install and lifecycle

```powershell
paseo plugin install git:https://github.com/fly8848/paseo-doubao-goal.git
paseo plugin reload doubao-goal
paseo plugin disable doubao-goal
paseo plugin enable doubao-goal
```

Use `paseo plugin install ./paseo-doubao-goal` only for local development. Normal installs use the Git URL, so the local directory can move freely.

- Editing a local development install: `paseo plugin reload doubao-goal`.
- Picking up newer commits on a Git install: `paseo plugin update doubao-goal` (add `--check` to only look).

If the Goal pill does not appear in the composer, reload the Paseo window (Ctrl+R) or restart the app.

## Development

Node 20.19.4 or newer, the `react-native` floor.

```powershell
npm ci
npm run typecheck
```

There is no build step (`tsc --noEmit`) and no test suite; `typecheck` is the only automated check.

## Limits

- Loop state lives in the plugin process memory and is lost when Paseo or the daemon restarts.
- It goes through Paseo's agent queue one turn at a time; a turn that ends in `error` stops the loop instead of retrying.
- It is not a model API proxy and does not change the doubao CLI's capability boundary.

## License

MIT
