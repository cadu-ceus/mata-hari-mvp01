/**
 * Reads a SurveyMonkey individual-response export (CSV or Excel, "expanded"
 * layout with two header rows) and maps it to the questionnaire kept in
 * Mata Hari. Pure: runs in the browser before upload, and in tests.
 *
 * Direct identifiers SurveyMonkey can add (IP address, email, first and last
 * name, custom contact fields) are dropped here and never sent to the server.
 */

import type { Question } from "./poll-logic";

export const IDENTITY_COLUMNS = ["ip address", "email address", "email", "first name", "last name", "name", "mobile", "phone", "contact"];
const META = {
  ref: ["respondent id", "response id"],
  start: ["start date"],
  end: ["end date"],
  status: ["status", "response status"],
  enumerator: ["enumerator", "enumerator code", "enumerator id"],
  barangay: ["barangay"],
  eligibility: ["eligibility code"],
};

export type ParsedResponse = {
  line: number;
  responseRef: string;
  enumeratorCode: string | null;
  barangay: string | null;
  eligibilityCode: string | null;
  collectedAt: string; // ISO
  durationSeconds: number | null;
  complete: boolean;
  answers: Record<string, string>;
  errors: string[];
};

export type ParseResult = {
  rows: ParsedResponse[];
  matched: { code: string; header: string }[];
  missingQuestions: string[];
  droppedIdentityColumns: string[];
  ignoredColumns: string[];
};

const norm = (s: unknown) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** "11/24/2026 09:14:03 AM" (SurveyMonkey), ISO, or an Excel date. Times are Philippine time. */
export function parseSmDate(v: unknown): Date | null {
  if (v instanceof Date) return v;
  const s = String(v ?? "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (m) {
    let h = Number(m[4]);
    const ap = m[7]?.toUpperCase();
    if (ap === "AM" && h === 12) h = 0;
    else if (ap === "PM" && h < 12) h += 12;
    const iso = `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}T${String(h).padStart(2, "0")}:${m[5]}:${m[6] ?? "00"}+08:00`;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) || !/T|\d:\d/.test(s) ? s : `${s.replace(" ", "T")}+08:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function matchQuestion(header: string, questions: Question[]) {
  const h = norm(header);
  return (
    questions.find((q) => h === norm(q.code) || h.startsWith(`${norm(q.code)} `)) ??
    questions.find((q) => h === norm(q.text) || h.includes(norm(q.text)))
  );
}

export function parseSurveyMonkey(table: unknown[][], questions: Question[]): ParseResult {
  if (table.length < 2) throw new Error("The file has no responses.");
  const h1 = table[0].map((c) => String(c ?? "").trim());
  const h2 = table[1].map((c) => String(c ?? "").trim());
  // Carry the question header across merged cells.
  const headers: string[] = [];
  h1.forEach((h, i) => headers.push(h || headers[i - 1] || ""));

  const idx: Partial<Record<keyof typeof META, number>> = {};
  const qcol = new Map<string, number>();
  const dropped: string[] = [];
  const ignored: string[] = [];
  headers.forEach((h, i) => {
    const n = norm(h);
    if (!n) return;
    const meta = (Object.keys(META) as (keyof typeof META)[]).find((k) => META[k].includes(n));
    if (meta) {
      idx[meta] ??= i;
      return;
    }
    if (IDENTITY_COLUMNS.includes(n)) {
      if (!dropped.includes(h)) dropped.push(h);
      return;
    }
    const q = matchQuestion(h, questions);
    if (q && !qcol.has(q.code)) qcol.set(q.code, i);
    else if (!q && !ignored.includes(h) && !/^collector id$/.test(n)) ignored.push(h);
  });
  if (idx.ref == null) throw new Error('Missing the "Respondent ID" column. Export individual responses from SurveyMonkey (all responses, expanded).');
  // SurveyMonkey's second header row says "Response", "Open-Ended Response" or an option label, with no respondent ID.
  const start = h2.some((c) => /^(response|open-ended response)$/i.test(c)) || !h2[idx.ref] ? 2 : 1;

  const optionOf = (q: Question, raw: string) => {
    const v = norm(raw);
    if (!v) return "";
    return q.options.find((o) => norm(o.code) === v || norm(o.label) === v)?.code ?? `?${raw}`;
  };

  const rows: ParsedResponse[] = [];
  table.slice(start).forEach((cells, i) => {
    if (!cells || cells.every((c) => !String(c ?? "").trim())) return;
    const get = (k: keyof typeof META) => (idx[k] != null ? String(cells[idx[k]!] ?? "").trim() : "");
    const errors: string[] = [];
    const ref = get("ref");
    if (!ref) errors.push("Respondent ID is missing");
    const startAt = parseSmDate(idx.start != null ? cells[idx.start] : null);
    const endAt = parseSmDate(idx.end != null ? cells[idx.end] : null);
    if (!startAt && !endAt) errors.push("Start/End date is missing or unreadable");
    const answers: Record<string, string> = {};
    for (const q of questions) {
      const col = qcol.get(q.code);
      if (col == null) continue;
      const raw = String(cells[col] ?? "").trim();
      const code = optionOf(q, raw);
      if (code) answers[q.code] = code;
      else if (q.condition) answers[q.code] = "NA";
    }
    const status = get("status").toLowerCase();
    rows.push({
      line: i + start + 1,
      responseRef: ref,
      enumeratorCode: get("enumerator") || null,
      barangay: get("barangay") || null,
      eligibilityCode: get("eligibility") || null,
      collectedAt: (endAt ?? startAt ?? new Date(0)).toISOString(),
      durationSeconds: startAt && endAt ? Math.max(0, Math.round((endAt.getTime() - startAt.getTime()) / 1000)) : null,
      complete: status ? !/partial|incomplete/.test(status) : true,
      answers,
      errors,
    });
  });
  return {
    rows,
    matched: [...qcol.entries()].map(([code, i]) => ({ code, header: headers[i] })),
    missingQuestions: questions.filter((q) => !qcol.has(q.code)).map((q) => q.code),
    droppedIdentityColumns: dropped,
    ignoredColumns: ignored,
  };
}

/** A synthetic export in SurveyMonkey's layout, so the import can be tried without a real account. */
export function sampleExport(
  questions: Question[],
  opts: { enumerators: string[]; barangays: string[]; count: number; startRef: number; day: Date; seed?: number; eligibilityCodes?: string[] },
) {
  let x = opts.seed ?? 7;
  const rand = () => ((x = (x * 16807) % 2147483647) - 1) / 2147483646;
  const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
  const fmt = (d: Date) => {
    const p = new Date(d.getTime() + 8 * 3600_000);
    const h = p.getUTCHours();
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${p.getUTCMonth() + 1}/${p.getUTCDate()}/${p.getUTCFullYear()} ${pad(h % 12 || 12)}:${pad(p.getUTCMinutes())}:${pad(p.getUTCSeconds())} ${h < 12 ? "AM" : "PM"}`;
  };
  const head1 = ["Respondent ID", "Collector ID", "Start Date", "End Date", "IP Address", "Email Address", "First Name", "Last Name", "Enumerator", "Barangay", "Eligibility code", ...questions.map((q) => `${q.code}. ${q.text}`)];
  const head2 = ["", "", "", "", "", "", "", "", "", "", "", ...questions.map(() => "Response")];
  const out: string[][] = [head1, head2];
  for (let i = 0; i < opts.count; i++) {
    const begin = new Date(opts.day.getTime() + rand() * 8 * 3600_000);
    const fast = i % 37 === 5;
    const end = new Date(begin.getTime() + (fast ? 150 : 420 + rand() * 600) * 1000);
    const answers: Record<string, string> = {};
    const codes: Record<string, string> = {};
    for (const q of questions) {
      const asked = !q.condition || q.condition.in.includes(codes[q.condition.question]);
      const o = asked ? pick(q.options) : null;
      codes[q.code] = o?.code ?? "";
      answers[q.code] = o?.label ?? "";
    }
    if (i % 41 === 9) answers[questions.at(-1)!.code] = "";
    out.push([
      String(opts.startRef + i),
      "4" + String(51200000 + (i % 3)),
      fmt(begin),
      fmt(end),
      "203.0.113." + (i % 250),
      "",
      "",
      "",
      pick(opts.enumerators),
      pick(opts.barangays),
      // One code per interview; a few are left blank to show the eligibility check in QC.
      i % 29 === 11 ? "" : opts.eligibilityCodes?.length ? opts.eligibilityCodes[i % opts.eligibilityCodes.length] : "",
      ...questions.map((q) => answers[q.code]),
    ]);
  }
  return out;
}
