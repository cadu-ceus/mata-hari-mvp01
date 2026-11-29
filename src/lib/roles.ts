import type { Module, Role } from "@/db/schema";

export const ROLE_LABELS: Record<Role, string> = {
  system_admin: "Minokawa System Administrator",
  principal: "Principal",
  machinery_admin: "Machinery Administrator",
  machinery_leader: "Machinery Leader",
  watcher_admin: "Watcher Administrator",
  research_admin: "Research Administrator",
  enumerator: "Enumerator",
  verification_officer: "Verification Officer",
  dpo: "Legal Counsel / DPO",
};

export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  system_admin: "Configuration, account administration and oversight across all principals.",
  principal: "Approved summaries for their own campaign only.",
  machinery_admin: "Personnel registration and hierarchy management.",
  machinery_leader: "Records under their own responsibility.",
  watcher_admin: "Watcher registration and appointment management.",
  research_admin: "Research imports, validation and reports.",
  enumerator: "Authorised survey collection functions.",
  verification_officer: "Restricted registration-verification activities.",
  dpo: "Compliance review and read-only oversight across all principals.",
};

/** Roles that may enter every principal environment. */
export const GLOBAL_ROLES: Role[] = ["system_admin", "dpo"];

export type Action = "view" | "manage" | "approve";
export type Area = Exclude<Module, "system"> | "dashboard" | "audit" | "users";

const M = { view: true, manage: true, approve: true };
const VM = { view: true, manage: true, approve: false };
const V = { view: true, manage: false, approve: false };
const NONE = { view: false, manage: false, approve: false };

const MATRIX: Record<Role, Record<Area, Record<Action, boolean>>> = {
  system_admin: { dashboard: M, machinery: M, watchers: M, poll: M, verifier: M, audit: V, users: M },
  principal: { dashboard: V, machinery: NONE, watchers: NONE, poll: NONE, verifier: NONE, audit: NONE, users: NONE },
  machinery_admin: { dashboard: V, machinery: M, watchers: NONE, poll: NONE, verifier: NONE, audit: NONE, users: NONE },
  machinery_leader: { dashboard: V, machinery: VM, watchers: NONE, poll: NONE, verifier: NONE, audit: NONE, users: NONE },
  watcher_admin: { dashboard: V, machinery: NONE, watchers: M, poll: NONE, verifier: NONE, audit: NONE, users: NONE },
  research_admin: { dashboard: V, machinery: NONE, watchers: NONE, poll: M, verifier: NONE, audit: NONE, users: NONE },
  enumerator: { dashboard: NONE, machinery: NONE, watchers: NONE, poll: VM, verifier: NONE, audit: NONE, users: NONE },
  verification_officer: { dashboard: V, machinery: NONE, watchers: NONE, poll: NONE, verifier: M, audit: NONE, users: NONE },
  dpo: { dashboard: V, machinery: V, watchers: V, poll: V, verifier: V, audit: V, users: V },
};

export function can(role: Role, area: Area, action: Action = "view") {
  return MATRIX[role][area][action];
}

export function landingArea(role: Role): Area {
  if (can(role, "dashboard")) return "dashboard";
  return (["machinery", "watchers", "poll", "verifier"] as const).find((a) => can(role, a)) ?? "dashboard";
}
