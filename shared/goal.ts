import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const goalStartRpc = defineRpc({
  name: "doubao.goal.start",
  input: z.object({
    agentId: z.string(),
    goal: z.string(),
    intervalMinutes: z.number().int().min(1).max(120),
    maxRuns: z.number().int().min(0).max(50),
  }),
  output: z.object({
    ok: z.boolean(),
    message: z.string(),
  }),
});

export const goalStopRpc = defineRpc({
  name: "doubao.goal.stop",
  input: z.object({
    agentId: z.string(),
  }),
  output: z.object({
    ok: z.boolean(),
    message: z.string(),
  }),
});

export const goalStatusRpc = defineRpc({
  name: "doubao.goal.status",
  input: z.object({
    agentId: z.string(),
  }),
  output: z.object({
    ok: z.boolean(),
    message: z.string(),
  }),
});

export const goalSnapshotRpc = defineRpc({
  name: "doubao.goal.snapshot",
  input: z.object({
    agentId: z.string(),
  }),
  output: z.object({
    active: z.boolean(),
    running: z.boolean(),
    stopped: z.boolean(),
    goal: z.string(),
    intervalMinutes: z.number(),
    maxRuns: z.number(),
    runs: z.number(),
    nextRunAt: z.number().nullable(),
    stopReason: z.string().nullable(),
  }),
});
