import type { Module, Role } from "@/db/schema";
import { can } from "./roles";

/** Modules whose approval requests this role may see in the queue: approvers, plus the DPO for oversight. */
export function approvableModules(role: Role): Exclude<Module, "system">[] {
  return (["machinery", "watchers", "poll", "verifier"] as const).filter((m) => can(role, m, "approve") || (role === "dpo" && can(role, m, "view")));
}
