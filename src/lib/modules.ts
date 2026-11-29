import type { Area } from "./roles";

export type ModuleKey = "machinery" | "watchers" | "poll" | "verifier";

export const MODULES: {
  key: ModuleKey;
  number: string;
  name: string;
  tagline: string;
  purpose: string;
  buildStep: number;
  live: boolean;
  features: string[];
}[] = [
  {
    key: "machinery",
    number: "01",
    name: "The Machinery",
    tagline: "Campaign personnel and organisational hierarchy",
    purpose:
      "Register, verify, document and monitor authorised campaign personnel and their reporting relationships, by geography or organisation.",
    buildStep: 2,
    live: true,
    features: [
      "Individual and bulk (Excel/CSV) registration",
      "Configurable hierarchy and interactive organisational tree",
      "Duplicate detection and geographic filtering",
      "Verification through The Verifier",
      "Human approval and activation",
      "Dashboard and roster exports",
    ],
  },
  {
    key: "watchers",
    number: "02",
    name: "The Watchers",
    tagline: "Election watchers, precincts and appointments",
    purpose:
      "Document election watchers, qualifications, appointments and polling-place assignments against the COMELEC Project of Precincts.",
    buildStep: 3,
    live: false,
    features: [
      "Version-controlled precinct reference import",
      "Watcher registration (individual and bulk)",
      "Qualification review and assignment records",
      "Conflict detection for duplicate appointments",
      "Signed appointment document management",
      "Dashboard and appointment roster exports",
    ],
  },
  {
    key: "poll",
    number: "03",
    name: "The Poll",
    tagline: "SurveyMonkey ingestion and statistical reporting",
    purpose:
      "Ingest pseudonymised SurveyMonkey responses, run quality control and produce aggregate statistics and wave comparisons.",
    buildStep: 4,
    live: false,
    features: [
      "CSV/Excel SurveyMonkey import (API sync later)",
      "Survey waves and enumerator monitoring",
      "Quality control: incomplete, duplicate and inconsistent responses",
      "Toplines, cross-tabulations and wave comparison",
      "Anonymised exports with methodology disclosure",
    ],
  },
  {
    key: "verifier",
    number: "04",
    name: "The Verifier",
    tagline: "Purpose-limited voter-registration verification",
    purpose:
      "A shared, purpose-limited service that returns only the minimum verification status each module needs, with every request audited.",
    buildStep: 2,
    live: true,
    features: [
      "Purpose-specific verification requests",
      "Standard statuses (verified, ambiguous, not found, ...)",
      "Exception routing to human review",
      "Reference version tracking",
      "Full request audit trail",
    ],
  },
];

export const MODULE_BY_KEY = Object.fromEntries(MODULES.map((m) => [m.key, m])) as Record<
  ModuleKey,
  (typeof MODULES)[number]
>;

export const AREA_LABELS: Record<Area, string> = {
  dashboard: "Dashboard",
  machinery: "The Machinery",
  watchers: "The Watchers",
  poll: "The Poll",
  verifier: "The Verifier",
  audit: "Audit log",
  users: "Users and roles",
};
