import type { PersonnelStatus, VerificationStatus } from "@/db/schema";
import { Badge } from "./ui/badge";

const VERIF: Record<VerificationStatus, { label: string; tone: "ok" | "warn" | "bad" | "info" | "neutral" }> = {
  verified: { label: "Verified", tone: "ok" },
  pending: { label: "Pending", tone: "neutral" },
  ambiguous: { label: "Ambiguous", tone: "warn" },
  not_found: { label: "Not found", tone: "warn" },
  geographic_discrepancy: { label: "Locality differs", tone: "warn" },
  outdated_reference: { label: "Outdated reference", tone: "info" },
  manual_review: { label: "In review", tone: "info" },
  not_applicable: { label: "Not applicable", tone: "neutral" },
};

const STATUS: Record<PersonnelStatus, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  pending_review: { label: "Pending review", tone: "warn" },
  active: { label: "Active", tone: "ok" },
  inactive: { label: "Inactive", tone: "neutral" },
  rejected: { label: "Rejected", tone: "bad" },
};

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const m = VERIF[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export function PersonnelStatusBadge({ status }: { status: PersonnelStatus }) {
  const m = STATUS[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export const VERIFICATION_LABELS = Object.fromEntries(Object.entries(VERIF).map(([k, v]) => [k, v.label])) as Record<VerificationStatus, string>;
export const PERSONNEL_STATUS_LABELS = Object.fromEntries(Object.entries(STATUS).map(([k, v]) => [k, v.label])) as Record<PersonnelStatus, string>;
