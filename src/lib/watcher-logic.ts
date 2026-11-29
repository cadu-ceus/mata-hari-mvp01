import type { AppointmentStatus, PersonnelStatus, QualificationStatus, TrainingStatus, VerificationStatus } from "@/db/schema";

/**
 * Pure rules for The Watchers: qualification checks, document completeness
 * and conflict detection. No database access, so it is shared by pages,
 * actions, exports and tests.
 */

export type Requirement = { key: string; label: string; required: boolean };

/**
 * Illustrative checklist modelled on the general watcher qualifications in the
 * Omnibus Election Code. Each election's COMELEC resolution may differ, so
 * administrators can edit it per election and counsel must confirm it.
 */
export const DEFAULT_REQUIREMENTS: Requirement[] = [
  { key: "registered_voter", label: "Registered voter of the city or municipality (checked through The Verifier)", required: true },
  { key: "good_reputation", label: "Of good reputation", required: true },
  { key: "no_conviction", label: "Not convicted by final judgment of an election offense or other crime", required: true },
  { key: "literate", label: "Able to read and write Filipino, English or the local dialect", required: true },
  { key: "not_related", label: "Not related within the fourth civil degree to a member of the Electoral Board", required: true },
];

export const DEFAULT_LEGAL_REFERENCE =
  "Omnibus Election Code, Sec. 178 (official watchers), and the election-specific COMELEC resolution on watchers. To be confirmed by counsel for each election.";

/** "registered_voter" is never ticked by hand: it follows the Verifier status. */
export const AUTO_REQUIREMENT = "registered_voter";

/** Precinct master columns: used by the export and accepted by the import. */
export const PRECINCT_COLUMNS = [
  "Voting center code",
  "Voting center",
  "Address",
  "Barangay",
  "City/Municipality",
  "Clustered precinct",
  "Polling place",
  "Established precincts",
  "Registered voters",
];

/** Watcher bulk-registration columns. */
export const WATCHER_COLUMNS = ["Full name", "Mobile", "Email", "Barangay", "City/Municipality", "Appointing entity"];

export const DOCUMENT_CHECKLIST = [
  { key: "signed_watcher", label: "Signed by the watcher" },
  { key: "signed_authority", label: "Signed by the authorised appointing official" },
  { key: "polling_place", label: "Polling place and clustered precinct match this record" },
  { key: "election_details", label: "Election, contest and date are correct" },
] as const;

export function documentComplete(checklist: Record<string, boolean>) {
  return DOCUMENT_CHECKLIST.every((i) => checklist[i.key]);
}

export function missingDocumentItems(checklist: Record<string, boolean>) {
  return DOCUMENT_CHECKLIST.filter((i) => !checklist[i.key]).map((i) => i.label);
}

export type QualificationInput = {
  verificationStatus: VerificationStatus;
  qualification: Record<string, boolean>;
};

/** Which required items are still unmet for a watcher. */
export function unmetRequirements(w: QualificationInput, requirements: Requirement[], requireVerified: boolean) {
  return requirements.filter((r) => {
    if (!r.required) return false;
    if (r.key === AUTO_REQUIREMENT) return requireVerified && w.verificationStatus !== "verified";
    return !w.qualification[r.key];
  });
}

export const APPOINTMENT_STATUS_META: Record<AppointmentStatus, { label: string; tone: "ok" | "warn" | "bad" | "info" | "neutral"; color: string }> = {
  confirmed: { label: "Confirmed", tone: "ok", color: "#10b981" },
  pending_review: { label: "Pending review", tone: "info", color: "#6366f1" },
  incomplete: { label: "Incomplete documents", tone: "warn", color: "#f59e0b" },
  assigned: { label: "Awaiting document", tone: "neutral", color: "#94a3b8" },
  revoked: { label: "Revoked", tone: "bad", color: "#ef4444" },
};

export const QUALIFICATION_META: Record<QualificationStatus, { label: string; tone: "ok" | "warn" | "bad" | "neutral" }> = {
  pending: { label: "Review pending", tone: "warn" },
  qualified: { label: "Qualified", tone: "ok" },
  not_qualified: { label: "Not qualified", tone: "bad" },
};

export const TRAINING_META: Record<TrainingStatus, { label: string; tone: "ok" | "warn" | "info" | "neutral" }> = {
  not_required: { label: "Not required", tone: "neutral" },
  not_started: { label: "Not started", tone: "warn" },
  scheduled: { label: "Scheduled", tone: "info" },
  completed: { label: "Completed", tone: "ok" },
};

export const ACTIVE_APPOINTMENT: AppointmentStatus[] = ["assigned", "pending_review", "incomplete", "confirmed"];

/* ---------------------------- Conflict detection --------------------------- */

export type ExceptionType =
  | "double_booking"
  | "over_limit"
  | "stale_reference"
  | "inactive_watcher"
  | "registration"
  | "qualification"
  | "training"
  | "document"
  | "duplicate_record";

export const EXCEPTION_META: Record<ExceptionType, { label: string; description: string }> = {
  double_booking: { label: "Double booking", description: "One watcher holds appointments in more than one polling place." },
  over_limit: { label: "Representation limit", description: "A polling place has more appointees than this election allows." },
  stale_reference: { label: "Outdated precinct reference", description: "The appointment points to a clustered precinct that is not in the current Project of Precincts." },
  inactive_watcher: { label: "Inactive watcher", description: "The appointee's registry record is not active." },
  registration: { label: "Registration not verified", description: "The Verifier has not confirmed voter registration for an appointee." },
  qualification: { label: "Qualification", description: "Eligibility review is pending or the watcher was found not qualified." },
  training: { label: "Training", description: "Training is required for this election and is not complete." },
  document: { label: "Documentation", description: "The signed appointment document is missing or incomplete." },
  duplicate_record: { label: "Possible duplicate", description: "A registry record may duplicate another watcher." },
};

export type WatcherLite = {
  id: string;
  watcherId: string;
  fullName: string;
  status: PersonnelStatus;
  verificationStatus: VerificationStatus;
  qualificationStatus: QualificationStatus;
  trainingStatus: TrainingStatus;
  duplicateOfId: string | null;
};

export type AppointmentLite = {
  id: string;
  watcherId: string;
  clusterId: string | null;
  clusterCode: string;
  capacity: "watcher" | "substitute";
  status: AppointmentStatus;
};

export type ClusterLite = { id: string; clusterCode: string; label: string };

export type RulesLite = {
  watchersPerPollingPlace: number;
  substitutesPerPollingPlace: number;
  requireVerifiedRegistration: boolean;
  requireTraining: boolean;
};

export type WatcherException = {
  key: string;
  type: ExceptionType;
  severity: "high" | "medium";
  title: string;
  detail: string;
  watcherIds: string[];
  appointmentIds: string[];
  clusterId?: string | null;
};

export function detectExceptions(input: {
  watchers: WatcherLite[];
  appointments: AppointmentLite[];
  clusters: ClusterLite[];
  rules: RulesLite;
}): WatcherException[] {
  const out: WatcherException[] = [];
  const byId = new Map(input.watchers.map((w) => [w.id, w]));
  const clusters = new Map(input.clusters.map((c) => [c.id, c]));
  const active = input.appointments.filter((a) => ACTIVE_APPOINTMENT.includes(a.status));
  const name = (id: string) => byId.get(id)?.fullName ?? "Unknown watcher";
  const place = (a: AppointmentLite) => (a.clusterId && clusters.get(a.clusterId)?.label) || `cluster ${a.clusterCode}`;

  // One watcher, several polling places.
  const perWatcher = new Map<string, AppointmentLite[]>();
  for (const a of active) perWatcher.set(a.watcherId, [...(perWatcher.get(a.watcherId) ?? []), a]);
  for (const [wid, list] of perWatcher) {
    if (list.length < 2) continue;
    out.push({
      key: `double:${wid}`,
      type: "double_booking",
      severity: "high",
      title: `${name(wid)} is appointed to ${list.length} polling places`,
      detail: list.map(place).join("; "),
      watcherIds: [wid],
      appointmentIds: list.map((a) => a.id),
    });
  }

  // Representation limits per polling place.
  const perCluster = new Map<string, AppointmentLite[]>();
  for (const a of active) if (a.clusterId && clusters.has(a.clusterId)) perCluster.set(a.clusterId, [...(perCluster.get(a.clusterId) ?? []), a]);
  for (const [cid, list] of perCluster) {
    const w = list.filter((a) => a.capacity === "watcher");
    const s = list.filter((a) => a.capacity === "substitute");
    for (const [group, limit, label] of [
      [w, input.rules.watchersPerPollingPlace, "watchers"],
      [s, input.rules.substitutesPerPollingPlace, "substitutes"],
    ] as const) {
      if (group.length <= limit) continue;
      out.push({
        key: `limit:${cid}:${label}`,
        type: "over_limit",
        severity: "high",
        title: `${clusters.get(cid)!.label}: ${group.length} ${label}, limit is ${limit}`,
        detail: group.map((a) => name(a.watcherId)).join(", "),
        watcherIds: group.map((a) => a.watcherId),
        appointmentIds: group.map((a) => a.id),
        clusterId: cid,
      });
    }
  }

  for (const a of active) {
    const w = byId.get(a.watcherId);
    if (!w) continue;
    const base = { watcherIds: [w.id], appointmentIds: [a.id], clusterId: a.clusterId };
    if (!a.clusterId || !clusters.has(a.clusterId)) {
      out.push({
        ...base,
        key: `stale:${a.id}`,
        type: "stale_reference",
        severity: "high",
        title: `${w.fullName}: clustered precinct ${a.clusterCode} is not in the current reference`,
        detail: "Re-assign to a polling place from the current Project of Precincts.",
      });
    }
    if (w.status === "inactive" || w.status === "rejected") {
      out.push({ ...base, key: `inactive:${a.id}`, type: "inactive_watcher", severity: "high", title: `${w.fullName} is ${w.status} but still appointed`, detail: place(a) });
    }
    if (input.rules.requireVerifiedRegistration && w.verificationStatus !== "verified") {
      out.push({
        ...base,
        key: `reg:${a.id}`,
        type: "registration",
        severity: a.status === "confirmed" ? "high" : "medium",
        title: `${w.fullName}: voter registration not verified`,
        detail: `${place(a)}. Verifier status: ${w.verificationStatus.replace(/_/g, " ")}.`,
      });
    }
    if (w.qualificationStatus !== "qualified") {
      out.push({
        ...base,
        key: `qual:${a.id}`,
        type: "qualification",
        severity: w.qualificationStatus === "not_qualified" ? "high" : "medium",
        title: `${w.fullName}: ${w.qualificationStatus === "not_qualified" ? "found not qualified" : "qualification review pending"}`,
        detail: place(a),
      });
    }
    if (input.rules.requireTraining && w.trainingStatus !== "completed" && w.trainingStatus !== "not_required") {
      out.push({ ...base, key: `train:${a.id}`, type: "training", severity: "medium", title: `${w.fullName}: training ${w.trainingStatus.replace(/_/g, " ")}`, detail: place(a) });
    }
    if (a.status === "incomplete" || a.status === "assigned") {
      out.push({
        ...base,
        key: `doc:${a.id}`,
        type: "document",
        severity: "medium",
        title: `${w.fullName}: ${a.status === "incomplete" ? "appointment document incomplete" : "no signed appointment document"}`,
        detail: place(a),
      });
    }
  }

  for (const w of input.watchers) {
    if (w.duplicateOfId && w.status === "pending_review") {
      out.push({
        key: `dup:${w.id}`,
        type: "duplicate_record",
        severity: "medium",
        title: `${w.fullName} (${w.watcherId}) may duplicate ${name(w.duplicateOfId)}`,
        detail: "Review the registration before approving it.",
        watcherIds: [w.id, w.duplicateOfId],
        appointmentIds: [],
      });
    }
  }

  return out.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "high" ? -1 : 1));
}

/** Checks a proposed appointment before it is saved. Returns blocking errors and warnings. */
export function checkNewAppointment(input: {
  watcher: WatcherLite;
  clusterId: string;
  capacity: "watcher" | "substitute";
  appointments: AppointmentLite[];
  rules: RulesLite;
}) {
  const errors: string[] = [];
  const warnings: string[] = [];
  const active = input.appointments.filter((a) => ACTIVE_APPOINTMENT.includes(a.status));
  if (input.watcher.status !== "active") errors.push("Only active (approved) watchers can be appointed.");
  if (active.some((a) => a.watcherId === input.watcher.id)) errors.push("This watcher already holds an appointment. Revoke it first.");
  const here = active.filter((a) => a.clusterId === input.clusterId && a.capacity === input.capacity).length;
  const limit = input.capacity === "watcher" ? input.rules.watchersPerPollingPlace : input.rules.substitutesPerPollingPlace;
  if (here >= limit) errors.push(`This polling place already has ${here} ${input.capacity}${here === 1 ? "" : "s"} (limit ${limit}).`);
  if (input.watcher.qualificationStatus === "not_qualified") errors.push("This watcher was found not qualified.");
  else if (input.watcher.qualificationStatus === "pending") warnings.push("Qualification review is still pending.");
  if (input.rules.requireVerifiedRegistration && input.watcher.verificationStatus !== "verified") warnings.push("Voter registration is not yet verified.");
  return { errors, warnings };
}
