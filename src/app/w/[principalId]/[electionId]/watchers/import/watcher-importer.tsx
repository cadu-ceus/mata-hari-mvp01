"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import Papa from "papaparse";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, XCircle } from "lucide-react";
import { importWatchers } from "../actions";
import { nameKey, normaliseMobile } from "@/lib/names";
import { readTable, simple } from "@/lib/table-file";
import { WATCHER_COLUMNS } from "@/lib/watcher-logic";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Row = {
  line: number;
  fullName: string;
  mobile: string | null;
  email: string | null;
  barangayId: string | null;
  locality: string;
  appointingEntity: string | null;
  errors: string[];
  warnings: string[];
};

export function WatcherImporter({
  principalId,
  electionId,
  base,
  barangays,
  existing,
}: {
  principalId: string;
  electionId: string;
  base: string;
  barangays: { id: string; name: string; city: string }[];
  existing: { nameKey: string; mobile: string | null }[];
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [verify, setVerify] = useState(true);
  const [result, setResult] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  const validate = (table: string[][]): Row[] => {
    const header = table[0].map((h) => simple(h));
    const idx = Object.fromEntries(WATCHER_COLUMNS.map((c) => [c, header.indexOf(simple(c))]));
    const missing = ["Full name", "Barangay"].filter((c) => idx[c] < 0);
    if (missing.length) throw new Error(`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Use the template.`);
    const names = new Set(existing.map((e) => e.nameKey));
    const mobiles = new Set(existing.map((e) => e.mobile).filter(Boolean));
    const seen = new Set<string>();
    return table.slice(1).flatMap((cells, i) => {
      if (cells.every((c) => !String(c ?? "").trim())) return [];
      const get = (c: string) => (idx[c] >= 0 ? String(cells[idx[c]] ?? "").trim() : "");
      const errors: string[] = [];
      const warnings: string[] = [];
      const fullName = get("Full name");
      const key = nameKey(fullName);
      if (key.length < 3) errors.push("Full name is missing");
      const mobile = normaliseMobile(get("Mobile"));
      if (mobile === undefined) errors.push("Mobile is not a PH mobile number");
      const b = get("Barangay");
      const city = get("City/Municipality");
      const found = barangays.filter((x) => simple(x.name) === simple(b) && (!city || simple(x.city) === simple(city)));
      if (!b) errors.push("Barangay is missing");
      else if (found.length !== 1) errors.push(found.length ? `Barangay "${b}" exists in several cities: add the city` : `Unknown barangay "${b}${city ? `, ${city}` : ""}"`);
      if (key && (names.has(key) || seen.has(key))) warnings.push("Possible duplicate name");
      else if (mobile && mobiles.has(mobile)) warnings.push("Mobile already registered");
      if (key) seen.add(key);
      return [
        {
          line: i + 2,
          fullName,
          mobile: mobile ?? null,
          email: get("Email") || null,
          barangayId: found.length === 1 ? found[0].id : null,
          locality: [b, city].filter(Boolean).join(", "),
          appointingEntity: get("Appointing entity") || null,
          errors,
          warnings,
        },
      ];
    });
  };

  const onFile = async (file: File) => {
    setResult(null);
    setParseError(null);
    setFileName(file.name);
    try {
      setRows(validate(await readTable(file, 2001)));
    } catch (e) {
      setRows(null);
      setParseError((e as Error).message);
    }
  };

  const stats = useMemo(() => {
    if (!rows) return null;
    const valid = rows.filter((r) => !r.errors.length);
    return { total: rows.length, valid: valid.length, invalid: rows.length - valid.length, warnings: valid.filter((r) => r.warnings.length).length };
  }, [rows]);

  const submit = () =>
    start(async () => {
      const valid = rows!.filter((r) => !r.errors.length);
      const res = await importWatchers(principalId, electionId, {
        fileName: fileName ?? "watchers.csv",
        consentConfirmed: consent,
        verify,
        rows: valid.map((r) => ({ fullName: r.fullName, mobile: r.mobile, email: r.email, barangayId: r.barangayId!, appointingEntity: r.appointingEntity })),
      });
      setResult(res);
      if (res.ok) setRows(null);
    });

  const template = () => {
    const blob = new Blob(
      [Papa.unparse([WATCHER_COLUMNS, ["Juana Dela Paz", "0917 555 0101", "", "Canlubang", "Calamba", ""], ["Pedro Magtanggol", "0918 555 0102", "", "Dita", "Santa Rosa", ""]])],
      { type: "text/csv" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "watcher-import-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <div className="space-y-6">
      {result?.ok && (
        <div className="flex flex-col gap-2 rounded-lg border border-ok/30 bg-ok-soft px-4 py-3 text-sm text-ok sm:flex-row sm:items-center">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span className="flex-1">{result.ok} They stay pending until approved.</span>
          <Link href={`${base}/watchers/review`} className="font-medium underline">
            Review records
          </Link>
          <Link href={`${base}/approvals`} className="font-medium underline">
            Approve whole batch
          </Link>
        </div>
      )}
      {result?.error && <p className="rounded-lg bg-bad-soft px-4 py-3 text-sm text-bad">{result.error}</p>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Upload prospective watchers</CardTitle>
              <CardDescription>Excel (.xlsx) or CSV. Rows are checked here before anything is saved.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border px-6 py-10 text-center transition hover:border-brand/50 hover:bg-surface-2">
              <Upload className="h-8 w-8 text-brand" />
              <span className="font-medium">{fileName ?? "Choose a .csv or .xlsx file"}</span>
              <span className="text-xs text-muted">Up to 2,000 rows</span>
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
            {parseError && <p className="mt-3 rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{parseError}</p>}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Template</CardTitle>
              <CardDescription>Barangay is where the watcher is registered as a voter.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="flex flex-wrap gap-1.5">
              {WATCHER_COLUMNS.map((c) => (
                <Badge key={c}>{c}</Badge>
              ))}
            </ul>
            <p className="text-xs text-muted">Leave &ldquo;Appointing entity&rdquo; blank to use this principal.</p>
            <Button variant="secondary" size="sm" onClick={template}>
              <Download className="h-4 w-4" /> Download CSV template
            </Button>
          </CardContent>
        </Card>
      </div>
      {rows && stats && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle className="flex items-center gap-2">
                <FileSpreadsheet className="h-4 w-4" /> Preview: {fileName}
              </CardTitle>
              <CardDescription>
                {stats.valid} ready · {stats.invalid} with errors (will be skipped) · {stats.warnings} flagged as possible duplicates
              </CardDescription>
            </div>
          </CardHeader>
          <Table>
            <THead>
              <tr>
                <TH>Row</TH>
                <TH>Name</TH>
                <TH className="hidden md:table-cell">Registered in</TH>
                <TH>Check</TH>
              </tr>
            </THead>
            <TBody>
              {rows.slice(0, 300).map((r) => (
                <TR key={r.line} className={cn(r.errors.length > 0 && "bg-bad-soft/40")}>
                  <TD className="font-mono text-xs text-muted">{r.line}</TD>
                  <TD className="font-medium">{r.fullName || "—"}</TD>
                  <TD className="hidden text-muted md:table-cell">{r.locality || "—"}</TD>
                  <TD>
                    {r.errors.length ? (
                      <span className="flex items-start gap-1 text-xs text-bad">
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {r.errors.join("; ")}
                      </span>
                    ) : r.warnings.length ? (
                      <span className="flex items-start gap-1 text-xs text-warn">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {r.warnings.join("; ")}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1 text-xs text-ok">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Ready
                      </span>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
          <div className="flex flex-col gap-3 border-t border-border p-4 lg:flex-row lg:items-center">
            <div className="flex-1 space-y-2">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
                Privacy notices were given and consent is on file for everyone in this file.
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" checked={verify} onChange={(e) => setVerify(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
                Request registration verification for each watcher through The Verifier.
              </label>
            </div>
            <Button onClick={submit} disabled={pending || !consent || stats.valid === 0}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Import {stats.valid} watchers for review
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
