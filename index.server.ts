import type { PluginServerContext } from "@getpaseo/plugin/server";
import { disposeGoals, registerGoal } from "./server/goal";

export default function contribute(server: PluginServerContext) {
  registerGoal(server);
  return () => {
    disposeGoals();
  };
}
