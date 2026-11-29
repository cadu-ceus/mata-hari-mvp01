/**
 * Pure quality-control and statistics for The Poll. No database access.
 *
 * Statistics follow standard practice for simple random or quota samples:
 * raking weights, Kish effective sample size, 95% margins of error, column
 * percentages for cross-tabulations and two-proportion z-tests for wave
 * comparisons. Small bases are suppressed rather than reported.
 */

export type Option = { code: string; label: string };
export type Question = {
  code: string;
  text: string;
  options: Option[];
  isDemographic: boolean;
  required: boolean;
  condition: { question: string; in: string[] } | null;
};
export type Weighting = { question: string; targets: Record<string, number> };

export const NA = "NA";
export const MIN_BASE = 30;
export const Z95 = 1.96;

export type QcFlag = "incomplete" | "inconsistent" | "too_fast" | "duplicate" | "ineligible";
export const QC_FLAG_META: Record<QcFlag, { label: string; description: string }> = {
  incomplete: { label: "Incomplete", description: "Partial submission or a required answer is missing." },
  inconsistent: { label: "Inconsistent", description: "An answer is not a valid option, or skip logic was not followed." },
  too_fast: { label: "Too fast", description: "Interview shorter than the minimum plausible duration for this wave." },
  duplicate: { label: "Duplicate", description: "Same response ID, or identical answers from the same enumerator within an hour." },
  ineligible: { label: "Eligibility not established", description: "The design requires registered-voter eligibility and it was not verified." },
};

export type QcInput = {
  id: string;
  responseRef: string;
  enumeratorId: string | null;
  complete: boolean;
  durationSeconds: number | null;
  answers: Record<string, string>;
  eligibility: string;
  collectedAt: Date | string;
};

const DUPLICATE_WINDOW_MS = 3600_000;

/** Flags for every response of one wave. Earlier rows win when duplicates are found. */
export function runQc(rows: QcInput[], questions: Question[], opts: { minDurationSeconds: number; requireEligibility: boolean }) {
  const out = new Map<string, QcFlag[]>();
  const refs = new Set<string>();
  const fingerprints = new Map<string, number[]>();
  const byCode = new Map(questions.map((q) => [q.code, q]));
  for (const r of rows) {
    const flags = new Set<QcFlag>();
    if (!r.complete) flags.add("incomplete");
    for (const q of questions) {
      const a = r.answers[q.code];
      const applies = !q.condition || q.condition.in.includes(r.answers[q.condition.question] ?? "");
      if (!applies) {
        if (a && a !== NA) flags.add("inconsistent");
        continue;
      }
      if (!a || a === NA) {
        if (q.required) flags.add("incomplete");
        continue;
      }
      if (!q.options.some((o) => o.code === a)) flags.add("inconsistent");
    }
    for (const k of Object.keys(r.answers)) if (!byCode.has(k)) flags.add("inconsistent");
    if (r.durationSeconds != null && r.durationSeconds < opts.minDurationSeconds) flags.add("too_fast");
    const fp = `${r.enumeratorId ?? ""}|${questions.map((q) => r.answers[q.code] ?? "").join(",")}`;
    const at = new Date(r.collectedAt).getTime();
    const near = r.enumeratorId != null && (fingerprints.get(fp) ?? []).some((t) => Math.abs(t - at) <= DUPLICATE_WINDOW_MS);
    if (refs.has(r.responseRef) || near) flags.add("duplicate");
    refs.add(r.responseRef);
    fingerprints.set(fp, [...(fingerprints.get(fp) ?? []), at]);
    if (opts.requireEligibility && r.eligibility !== "verified") flags.add("ineligible");
    out.set(r.id, [...flags]);
  }
  return out;
}

/* -------------------------------- Weighting -------------------------------- */

/** Raking (iterative proportional fitting) to the given marginal targets. Weights are capped and mean 1. */
export function rakeWeights(rows: { answers: Record<string, string> }[], targets: Weighting[], opts = { iterations: 25, min: 0.3, max: 3 }) {
  const w = rows.map(() => 1);
  const usable = targets.filter((t) => Object.keys(t.targets).length > 0);
  if (!rows.length || !usable.length) return w;
  for (let it = 0; it < opts.iterations; it++) {
    for (const t of usable) {
      const totalTarget = Object.values(t.targets).reduce((s, v) => s + v, 0) || 1;
      const sums = new Map<string, number>();
      let total = 0;
      rows.forEach((r, i) => {
        const a = r.answers[t.question];
        if (a in t.targets) {
          sums.set(a, (sums.get(a) ?? 0) + w[i]);
          total += w[i];
        }
      });
      rows.forEach((r, i) => {
        const a = r.answers[t.question];
        const s = sums.get(a);
        if (s && a in t.targets) w[i] *= ((t.targets[a] / totalTarget) * total) / s;
      });
    }
    for (let i = 0; i < w.length; i++) w[i] = Math.min(opts.max, Math.max(opts.min, w[i]));
  }
  const mean = w.reduce((s, v) => s + v, 0) / w.length;
  return w.map((v) => Number((v / mean).toFixed(4)));
}

/** Kish effective sample size: (Σw)² / Σw². */
export function effectiveN(weights: number[]) {
  const s = weights.reduce((a, b) => a + b, 0);
  const s2 = weights.reduce((a, b) => a + b * b, 0);
  return s2 ? (s * s) / s2 : 0;
}

export function marginOfError(p: number, neff: number) {
  return neff > 0 ? Z95 * Math.sqrt((p * (1 - p)) / neff) : NaN;
}

/* -------------------------------- Toplines --------------------------------- */

type Row = { answers: Record<string, string>; weight: number };

export type ToplineRow = { code: string; label: string; n: number; pct: number; weightedPct: number; moe: number };

/** Frequencies for one question among respondents it applied to. */
export function topline(rows: Row[], q: Question) {
  const asked = rows.filter((r) => r.answers[q.code] && r.answers[q.code] !== NA && q.options.some((o) => o.code === r.answers[q.code]));
  const base = asked.length;
  const wsum = asked.reduce((s, r) => s + r.weight, 0);
  const neff = effectiveN(asked.map((r) => r.weight));
  const rowsOut: ToplineRow[] = q.options.map((o) => {
    const hit = asked.filter((r) => r.answers[q.code] === o.code);
    const p = wsum ? hit.reduce((s, r) => s + r.weight, 0) / wsum : 0;
    return { code: o.code, label: o.label, n: hit.length, pct: base ? hit.length / base : 0, weightedPct: p, moe: marginOfError(p, neff) };
  });
  return { base, neff, maxMoe: marginOfError(0.5, neff), rows: rowsOut, designEffect: neff ? base / neff : 1 };
}

/** Column percentages of question q by dimension d, weighted. Columns with a base under MIN_BASE are suppressed. */
export function crosstab(rows: Row[], q: Question, d: Question) {
  const asked = rows.filter((r) => q.options.some((o) => o.code === r.answers[q.code]));
  const columns = d.options.map((dOpt) => {
    const col = asked.filter((r) => r.answers[d.code] === dOpt.code);
    const wsum = col.reduce((s, r) => s + r.weight, 0);
    const suppressed = col.length < MIN_BASE;
    return {
      code: dOpt.code,
      label: dOpt.label,
      base: col.length,
      suppressed,
      moe: marginOfError(0.5, effectiveN(col.map((r) => r.weight))),
      cells: q.options.map((o) => (suppressed || !wsum ? null : col.filter((r) => r.answers[q.code] === o.code).reduce((s, r) => s + r.weight, 0) / wsum)),
    };
  });
  return { rows: q.options, columns, total: topline(rows, q) };
}

/** Compares a question across two waves. Significant when |z| ≥ 1.96 on effective sample sizes. */
export function compareWaves(a: Row[], b: Row[], q: Question) {
  const ta = topline(a, q);
  const tb = topline(b, q);
  return q.options.map((o, i) => {
    const p1 = ta.rows[i].weightedPct;
    const p2 = tb.rows[i].weightedPct;
    const n1 = ta.neff;
    const n2 = tb.neff;
    const pooled = n1 + n2 ? (p1 * n1 + p2 * n2) / (n1 + n2) : 0;
    const se = Math.sqrt(pooled * (1 - pooled) * (1 / (n1 || 1) + 1 / (n2 || 1)));
    const z = se ? (p2 - p1) / se : 0;
    return { code: o.code, label: o.label, before: p1, after: p2, change: p2 - p1, z, significant: Math.abs(z) >= Z95 && n1 >= MIN_BASE && n2 >= MIN_BASE };
  });
}

/** Questions can be compared only when the option codes are identical in both waves. */
export function compatible(a: Question, b: Question) {
  return a.code === b.code && a.options.map((o) => o.code).join("|") === b.options.map((o) => o.code).join("|");
}

export const pct = (v: number | null | undefined, digits = 0) => (v == null || Number.isNaN(v) ? "—" : `${(v * 100).toFixed(digits)}%`);

export const WAVE_STATUS_META: Record<"planning" | "fieldwork" | "closed" | "validated", { label: string; tone: "neutral" | "info" | "warn" | "ok" }> = {
  planning: { label: "Planning", tone: "neutral" },
  fieldwork: { label: "Fieldwork", tone: "info" },
  closed: { label: "Closed, in review", tone: "warn" },
  validated: { label: "Validated", tone: "ok" },
};

export const QC_STATUS_META = {
  accepted: { label: "Accepted", tone: "ok", color: "#10b981" },
  flagged: { label: "Flagged", tone: "warn", color: "#f59e0b" },
  excluded: { label: "Excluded", tone: "bad", color: "#ef4444" },
} as const;

/** Administrative performance and data quality per enumerator (no answers involved). */
export function enumeratorReport(
  enumerators: { id: string; code: string; area: string | null; isActive: boolean }[],
  rows: { enumeratorId: string | null; qcStatus: string; qcFlags: string[]; durationSeconds: number | null; collectedAt: Date | string }[],
) {
  return enumerators.map((e) => {
    const mine = rows.filter((r) => r.enumeratorId === e.id);
    const d = mine.map((r) => r.durationSeconds).filter((x): x is number => x != null).sort((a, b) => a - b);
    const has = (f: QcFlag) => mine.filter((r) => r.qcFlags.includes(f)).length;
    const days = new Set(mine.map((r) => new Date(r.collectedAt).toISOString().slice(0, 10))).size;
    const last = mine.reduce<number>((m, r) => Math.max(m, new Date(r.collectedAt).getTime()), 0);
    const notAccepted = mine.filter((r) => r.qcStatus !== "accepted").length;
    return {
      ...e,
      submissions: mine.length,
      accepted: mine.filter((r) => r.qcStatus === "accepted").length,
      flagged: mine.filter((r) => r.qcStatus === "flagged").length,
      excluded: mine.filter((r) => r.qcStatus === "excluded").length,
      tooFast: has("too_fast"),
      duplicates: has("duplicate"),
      incomplete: has("incomplete"),
      medianSeconds: d.length ? d[Math.floor(d.length / 2)] : null,
      perDay: days ? mine.length / days : 0,
      last: last ? new Date(last) : null,
      issueRate: mine.length ? notAccepted / mine.length : 0,
    };
  });
}
