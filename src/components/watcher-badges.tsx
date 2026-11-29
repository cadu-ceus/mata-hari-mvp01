import type { AppointmentStatus, QualificationStatus, TrainingStatus } from "@/db/schema";
import { APPOINTMENT_STATUS_META, QUALIFICATION_META, TRAINING_META } from "@/lib/watcher-logic";
import { Badge } from "./ui/badge";

export function AppointmentBadge({ status }: { status: AppointmentStatus }) {
  const m = APPOINTMENT_STATUS_META[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export function QualificationBadge({ status }: { status: QualificationStatus }) {
  const m = QUALIFICATION_META[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}

export function TrainingBadge({ status }: { status: TrainingStatus }) {
  const m = TRAINING_META[status];
  return <Badge tone={m.tone}>{m.label}</Badge>;
}
