"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import Papa from "papaparse";
import { CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, XCircle } from "lucide-react";
import { importPrecincts } from "../../actions";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/form-field";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { readTable, simple } from "@/lib/table-file";
import { PRECINCT_COLUMNS } from "@/lib/watcher-logic";


type Barangay = { id: string; name: string; city: string };
type Row = {
  line: number;
  votingCenterCode: string;
  votingCenter: string;
  address: string | null;
  barangayId: string | null;
  locality: string;
  clusterCode: string;
  pollingPlace: string | null;
  establishedPrecincts: string[];
  registeredVoters: number;
  errors: string[];
};

export function PrecinctImporter({ principalId, electionId, base, barangays }: { principalId: string; electionId: string; base: string; barangays: Barangay[] }) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [publication, setPublication] = useState("");
  const [refDate, setRefDate] = useState("");
  const [result, setResult] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();

  const validate = (table: string[][]): Row[] => {
    const header = table[0].map((h) => simple(h));
    const idx = Object.fromEntries(PRECINCT_COLUMNS.map((c) => [c, header.indexOf(simple(c))]));
    const missing = PRECINCT_COLUMNS.filter((c) => c !== "Address" && c !== "Polling place" && idx[c] < 0);
    if (missing.length) throw new Error(`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}.`);
    const seen = new Set<string>();
    return table.slice(1).flatMap((cells, i) => {
      const get = (c: string) => (idx[c] >= 0 ? String(cells[idx[c]] ?? "").trim() : "");
      if (cells.every((c) => !String(c ?? "").trim())) return [];
      const errors: string[] = [];
      const clusterCode = get("Clustered precinct");
      if (!clusterCode) errors.push("Clustered precinct is missing");
      else if (seen.has(clusterCode)) errors.push("Clustered precinct appears twice");
      seen.add(clusterCode);
      const votingCenterCode = get("Voting center code");
      const votingCenter = get("Voting center");
      if (!votingCenterCode || votingCenter.length < 2) errors.push("Voting center code and name are required");
      const b = get("Barangay");
      const city = get("City/Municipality");
      const found = barangays.filter((x) => simple(x.name) === simple(b) && (!city || simple(x.city) === simple(city)));
      if (found.length !== 1) errors.push(found.length ? `Barangay "${b}" is ambiguous: add the city` : `Unknown barangay "${b}${city ? `, ${city}` : ""}"`);
      const establishedPrecincts = get("Established precincts").split(/[\s,;]+/).filter(Boolean);
      if (!establishedPrecincts.length) errors.push("List at least one established precinct");
      const voters = Number(get("Registered voters").replace(/,/g, ""));
      if (!Number.isInteger(voters) || voters < 0 || voters > 5000) errors.push("Registered voters must be a whole number up to 5,000");
      return [
        {
          line: i + 2,
          votingCenterCode,
          votingCenter,
          address: get("Address") || null,
          barangayId: found.length === 1 ? found[0].id : null,
          locality: [b, city].filter(Boolean).join(", "),
          clusterCode,
          pollingPlace: get("Polling place") || null,
          establishedPrecincts,
          registeredVoters: Number.isInteger(voters) ? voters : 0,
          errors,
        },
      ];
    });
  };

  const onFile = async (file: File) => {
    setResult(null);
    setParseError(null);
    setFileName(file.name);
    try {
      const table = await readTable(file, 5001);
      setRows(validate(table));
    } catch (e) {
      setRows(null);
      setParseError((e as Error).message);
    }
  };

  const stats = useMemo(() => (rows ? { total: rows.length, invalid: rows.filter((r) => r.errors.length).length } : null), [rows]);

  const submit = () =>
    start(async () => {
      const res = await importPrecincts(principalId, electionId, {
        fileName: fileName ?? "precincts.csv",
        publicationVersion: publication,
        referenceDate: refDate,
        rows: rows!.map((r) => ({
          votingCenterCode: r.votingCenterCode,
          votingCenter: r.votingCenter,
          address: r.address,
          barangayId: r.barangayId!,
          clusterCode: r.clusterCode,
          pollingPlace: r.pollingPlace,
          establishedPrecincts: r.establishedPrecincts,
          registeredVoters: r.registeredVoters,
        })),
      });
      setResult(res);
      if (res.ok) setRows(null);
    });

  return (
    <div className="space-y-6">
      {result?.ok && (
        <div className="flex flex-col gap-2 rounded-lg border border-ok/30 bg-ok-soft px-4 py-3 text-sm text-ok sm:flex-row sm:items-center">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span className="flex-1">{result.ok}</span>
          <Link href={`${base}/precincts`} className="font-medium underline">
            Review the new version
          </Link>
        </div>
      )}
      {result?.error && <p className="rounded-lg bg-bad-soft px-4 py-3 text-sm text-bad">{result.error}</p>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <div>
              <CardTitle>Upload a Project of Precincts file</CardTitle>
              <CardDescription>
                A full snapshot for this election, as CSV or Excel. It is saved as a new version and replaces the current one only after human validation.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border px-6 py-10 text-center transition hover:border-brand/50 hover:bg-surface-2">
              <Upload className="h-8 w-8 text-brand" />
              <span className="font-medium">{fileName ?? "Choose a .csv or .xlsx file"}</span>
              <span className="text-xs text-muted">Up to 5,000 clustered precincts</span>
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
            {parseError && <p className="rounded-lg bg-bad-soft px-3 py-2 text-sm text-bad">{parseError}</p>}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="COMELEC publication version" hint="As printed on the official file, e.g. POP-2028-R4A-v1">
                <Input value={publication} onChange={(e) => setPublication(e.target.value)} placeholder="Publication version" />
              </Field>
              <Field label="Reference date">
                <Input type="date" value={refDate} onChange={(e) => setRefDate(e.target.value)} />
              </Field>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Columns</CardTitle>
              <CardDescription>Same layout as the precinct master export, so you can export, correct and re-import.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="flex flex-wrap gap-1.5">
              {PRECINCT_COLUMNS.map((c) => (
                <Badge key={c}>{c}</Badge>
              ))}
            </ul>
            <p className="text-xs text-muted">Separate established precincts with spaces or commas, e.g. &ldquo;0012A 0013A&rdquo;.</p>
            <a href={`${base}/export?report=precincts`} className="inline-flex items-center gap-2 text-sm font-medium text-brand hover:underline">
              <Download className="h-4 w-4" /> Download the current version as a starting point
            </a>
            <button
              type="button"
              className="block cursor-pointer text-sm text-muted hover:text-fg"
              onClick={() => {
                const blob = new Blob(
                  [Papa.unparse([PRECINCT_COLUMNS, ["VC-CAL-001", "Canlubang Elementary School", "Brgy. Canlubang, City of Calamba", "Canlubang", "Calamba", "CAL-0001", "Room 1", "0001A 0002A", "812"]])],
                  { type: "text/csv" },
                );
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = "precinct-import-template.csv";
                a.click();
                URL.revokeObjectURL(a.href);
              }}
            >
              Or a blank template
            </button>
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
                {stats.total} clustered precincts · {stats.invalid} with errors. A reference must be complete, so fix every error before importing.
              </CardDescription>
            </div>
          </CardHeader>
          <Table>
            <THead>
              <tr>
                <TH>Row</TH>
                <TH>Cluster</TH>
                <TH>Voting center</TH>
                <TH className="hidden md:table-cell">Locality</TH>
                <TH className="hidden md:table-cell">Precincts</TH>
                <TH>Check</TH>
              </tr>
            </THead>
            <TBody>
              {rows.slice(0, 300).map((r) => (
                <TR key={r.line} className={cn(r.errors.length > 0 && "bg-bad-soft/40")}>
                  <TD className="font-mono text-xs text-muted">{r.line}</TD>
                  <TD className="font-mono text-xs">{r.clusterCode}</TD>
                  <TD>
                    {r.votingCenter}
                    <div className="text-xs text-muted">{r.pollingPlace}</div>
                  </TD>
                  <TD className="hidden text-muted md:table-cell">{r.locality}</TD>
                  <TD className="hidden font-mono text-xs md:table-cell">{r.establishedPrecincts.join(" ")}</TD>
                  <TD>
                    {r.errors.length ? (
                      <span className="flex items-start gap-1 text-xs text-bad">
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {r.errors.join("; ")}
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
          <div className="flex flex-col gap-3 border-t border-border p-4 sm:flex-row sm:items-center">
            <p className="flex-1 text-sm text-muted">{!publication || !refDate ? "Enter the publication version and reference date above." : "Ready to save as a new version for validation."}</p>
            <Button onClick={submit} disabled={pending || stats.invalid > 0 || !publication || !refDate || stats.total === 0}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Import {stats.total} clustered precincts
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
