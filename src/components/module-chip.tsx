import { Badge } from "./ui/badge";
import type { Module } from "@/db/schema";

const TONES = { system: "neutral", machinery: "brand", watchers: "info", poll: "ok", verifier: "warn" } as const;
const LABELS = { system: "System", machinery: "Machinery", watchers: "Watchers", poll: "Poll", verifier: "Verifier" };

export function ModuleChip({ module }: { module: Module }) {
  return <Badge tone={TONES[module]}>{LABELS[module]}</Badge>;
}
