"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import Papa from "papaparse";
import { CheckCircle2, Download, EyeOff, FileSpreadsheet, Loader2, ShieldCheck, Upload, XCircle } from "lucide-react";
import { importResponses } from "../actions";
import { readTable } from "@/lib/table-file";
import { parseSurveyMonkey, sampleExport, type ParseResult } from "@/lib/surveymonkey";
import { runQc, QC_FLAG_META, type QcFlag, type Question } from "@/lib/poll-logic";
import { Field, selectClass } from "@/components/form-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";

type Props = {
  principalId: string;
  electionId: string;
  base: string;
  surveys: { id: string; code: string; title: string; requireEligibility: boolean }[];
  waves: { id: string; surveyId: string; name: string; status: string }[];
  questions: Record<string, Question[]>;
  enumerators: string[];
  barangays: string[];
  sampleCodes: Record<string, string[]>;
};

export function SurveyImporter({ principalId, electionId, base, surveys, waves, questions, enumerators, barangays, sampleCodes }: Props) {
  const [surveyId, setSurveyId] = useState(surveys[0]?.id ?? "");
  const open = waves.filter((w) => w.surveyId === surveyId && (w.status === "fieldwork" || w.status === "closed"));
  const [waveId, setWaveId] = useState(open.at(-1)?.id ?? "");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<ParseResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const qs = useMemo(() => questions[surveyId] ?? [], [questions, surveyId]);
  const survey = surveys.find((s) => s.id === surveyId);

  const onFile = async (file: File) => {
    setResult(null);
    setError(null);
    setFileName(file.name);
    try {
      setParsed(parseSurveyMonkey(await readTable(file, 5002), qs));
    } catch (e) {
      setParsed(null);
      setError((e as Error).message);
    }
  };

  // Preview QC (the server re-runs it against the whole wave).
  const preview = useMemo(() => {
    if (!parsed) return null;
    const valid = parsed.rows.filter((r) => !r.errors.length);
    const flags = runQc(
      valid.map((r, i) => ({ ...r, id: String(i), enumeratorId: r.enumeratorCode, eligibility: r.eligibilityCode || !survey?.requireEligibility ? "verified" : "pending" })),
      qs,
      { minDurationSeconds: 240, requireEligibility: !!survey?.requireEligibility },
    );
    const byFlag = new Map<QcFlag, number>();
    let flagged = 0;
    for (const f of flags.values()) {
      if (f.length) flagged++;
      for (const x of f) byFlag.set(x, (byFlag.get(x) ?? 0) + 1);
    }
    const unknownEnum = [...new Set(valid.map((r) => r.enumeratorCode).filter((c): c is string => !!c && !enumerators.includes(c.toUpperCase())))];
    const badAnswers = valid.filter((r) => Object.values(r.answers).some((a) => a.startsWith("?"))).length;
    return { valid, invalid: parsed.rows.length - valid.length, flags, flagged, byFlag, unknownEnum, badAnswers };
  }, [parsed, qs, survey, enumerators]);

  const submit = () =>
    start(async () => {
      const res = await importResponses(principalId, electionId, {
        waveId,
        fileName: fileName ?? "surveymonkey-export.csv",
        rows: preview!.valid.map((r) => ({
          responseRef: r.responseRef,
          enumeratorCode: r.enumeratorCode,
          barangay: r.barangay,
          eligibilityCode: r.eligibilityCode,
          collectedAt: r.collectedAt,
          durationSeconds: r.durationSeconds,
          complete: r.complete,
          answers: r.answers,
        })),
      });
      setResult(res);
      if (res.ok) setParsed(null);
    });

  const sample = () => {
    const rows = sampleExport(qs, { enumerators, barangays: barangays.slice(0, 12), count: 60, eligibilityCodes: survey?.requireEligibility ? sampleCodes[surveyId] ?? [] : [], startRef: 11_490_000_000 + Math.floor(Math.random() * 100_000), day: new Date(new Date().setUTCHours(0, 0, 0, 0)), seed: Date.now() % 10_000 });
    const blob = new Blob([Papa.unparse(rows)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${survey?.code ?? "survey"}_sample_SurveyMonkey_export.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      {result?.ok && (
        <div className="flex flex-col gap-2 rounded-lg border border-ok/30 bg-ok-soft px-4 py-3 text-sm text-ok sm:flex-row sm:items-center">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span className="flex-1">{result.ok}</span>
          <Link href={`${base}/review?survey=${surveyId}&wave=${waveId}`} className="font-medium underline">
            Open quality review
          </Link>
        </div>
      )}
      {result?.error && <p className="rounded-lg bg-bad-soft px-4 py-3 text-sm text-bad">{result.error}</p>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Upload a SurveyMonkey export</CardTitle>
              <CardDescription>All individual responses, CSV or Excel, expanded layout. Checked in your browser before anything is sent.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Research project">
                <select
                  className={selectClass}
                  value={surveyId}
                  onChange={(e) => {
                    setSurveyId(e.target.value);
                    setWaveId(waves.filter((w) => w.surveyId === e.target.value && (w.status === "fieldwork" || w.status === "closed")).at(-1)?.id ?? "");
                    setParsed(null);
                  }}
                >
                  {surveys.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.code} · {s.title}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Wave" hint={open.length ? "Only waves in fieldwork or review accept imports" : "No wave is in fieldwork. Start one under Surveys & waves."}>
                <select className={selectClass} value={waveId} onChange={(e) => setWaveId(e.target.value)}>
                  {open.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border px-6 py-10 text-center transition hover:border-brand/50 hover:bg-surface-2">
              <Upload className="h-8 w-8 text-brand" />
              <span className="font-medium">{fileName ?? "Choose a .csv or .xlsx export"}</span>
              <span className="text-xs text-muted">Up to 5,000 responses per file</span>
              <input
                type="file"
                accept=".csv,.xlsx"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onFile(f);
                  e.target.value = "";
                }}
              />
            </label>
            {error && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{error}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>How columns are read</CardTitle>
              <CardDescription>Question columns are matched by ID (e.g. &ldquo;Q5.&rdquo;) or wording.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <p className="flex gap-2">
              <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-brand" /> IP address, email and name columns are dropped here and never uploaded.
            </p>
            <p className="flex gap-2">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" /> Custom variables: <b>Enumerator</b>, <b>Barangay</b> and <b>Eligibility code</b> (from the eligibility check).
            </p>
            <p className="text-xs text-muted">No SurveyMonkey account connected in this prototype; API synchronisation is P1.</p>
            <Button variant="secondary" size="sm" onClick={sample} disabled={!qs.length}>
              <Download className="h-4 w-4" /> Download a sample export
            </Button>
          </CardContent>
        </Card>
      </div>

      {parsed && preview && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4" /> Preview: {fileName}
              </CardTitle>
              <CardDescription>
                {preview.valid.length} readable · {preview.invalid} unreadable (skipped) · {preview.flagged} will be flagged by quality control
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex flex-wrap gap-1.5">
              {parsed.matched.map((m) => (
                <Badge key={m.code} tone="ok">
                  {m.code} matched
                </Badge>
              ))}
              {parsed.missingQuestions.map((c) => (
                <Badge key={c} tone="warn">
                  {c} not in file
                </Badge>
              ))}
              {parsed.droppedIdentityColumns.map((c) => (
                <Badge key={c} tone="info">
                  <EyeOff className="h-3 w-3" /> {c} dropped
                </Badge>
              ))}
            </div>
            {preview.byFlag.size > 0 && (
              <p className="text-muted">
                {[...preview.byFlag.entries()].map(([f, n]) => `${QC_FLAG_META[f].label}: ${n}`).join(" · ")}
              </p>
            )}
            {preview.unknownEnum.length > 0 && <p className="text-warn">Unknown enumerator codes (kept without an enumerator): {preview.unknownEnum.slice(0, 8).join(", ")}</p>}
            {preview.badAnswers > 0 && <p className="text-warn">{preview.badAnswers} responses have answers that match no option; they will be flagged as inconsistent.</p>}
          </CardContent>
          <Table>
            <THead>
              <tr>
                <TH>Row</TH>
                <TH>Response ID</TH>
                <TH className="hidden md:table-cell">Enumerator</TH>
                <TH className="hidden md:table-cell">Length</TH>
                <TH>Check</TH>
              </tr>
            </THead>
            <TBody>
              {parsed.rows.slice(0, 200).map((r) => {
                const i = preview.valid.indexOf(r);
                const f = i >= 0 ? preview.flags.get(String(i)) ?? [] : [];
                return (
                  <TR key={r.line}>
                    <TD className="font-mono text-xs text-muted">{r.line}</TD>
                    <TD className="font-mono text-xs">{r.responseRef || "—"}</TD>
                    <TD className="hidden md:table-cell">{r.enumeratorCode ?? "—"}</TD>
                    <TD className="hidden text-muted md:table-cell">{r.durationSeconds != null ? `${Math.round(r.durationSeconds / 60)} min` : "—"}</TD>
                    <TD className="text-xs">
                      {r.errors.length ? (
                        <span className="flex items-center gap-1 text-bad">
                          <XCircle className="h-3.5 w-3.5" /> {r.errors.join("; ")}
                        </span>
                      ) : f.length ? (
                        <span className="text-warn">{f.map((x) => QC_FLAG_META[x].label).join(", ")}</span>
                      ) : (
                        <span className="text-ok">Passes</span>
                      )}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
          <div className="flex flex-col gap-3 border-t border-border p-4 sm:flex-row sm:items-center">
            <p className="flex-1 text-xs text-muted">Flagged responses are kept but left out of results until a research administrator reviews them.</p>
            <Button onClick={submit} disabled={pending || !waveId || preview.valid.length === 0}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Import {preview.valid.length} responses
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
