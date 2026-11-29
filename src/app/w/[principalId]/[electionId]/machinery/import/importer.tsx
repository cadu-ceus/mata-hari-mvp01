"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import Papa from "papaparse";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, XCircle } from "lucide-react";
import { importPeople } from "../actions";
import { nameKey, normaliseMobile } from "@/lib/names";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { cn } from "@/lib/utils";

type Level = { id: string; title: string; rank: number };
type Barangay = { id: string; name: string; city: string };
type Existing = { machineryId: string; nameKey: string; mobile: string | null; rank: number; active: boolean };

const COLUMNS = ["Full name", "Mobile", "Email", "Position", "Reports to", "Barangay", "City/Municipality", "Zone/Purok"];

type Parsed = {
  line: number;
  fullName: string;
  mobile: string | null;
  email: string | null;
  levelId: string | null;
  levelTitle: string;
  superiorRef: string | null;
  barangayId: string | null;
  locality: string;
  zonePurok: string | null;
  errors: string[];
  warnings: string[];
};

const norm = (s: unknown) => String(s ?? "").trim();
const simple = (s: string) => s.toLowerCase().replace(/^city of\s+/, "").replace(/\s+city$/, "").replace(/[^a-z0-9ñ]/g, "");

export function Importer({
  principalId,
  electionId,
  base,
  levels,
  barangays,
  existing,
}: {
  principalId: string;
  electionId: string;
  base: string;
  levels: Level[];
  barangays: Barangay[];
  existing: Existing[];
}) {
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<Parsed[] | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [result, setResult] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const [dragging, setDragging] = useState(false);

  const template = () => {
    const sample = [
      COLUMNS,
      ["Juana Dela Paz", "0917 555 0101", "", "Purok Leader", "Barangay coordinator's Machinery ID or full name", "Canlubang", "Calamba", "Purok 2"],
      ["Pedro Magtanggol", "0918 555 0102", "", "Member", "Juana Dela Paz", "Canlubang", "Calamba", "Purok 2"],
    ];
    const blob = new Blob([Papa.unparse(sample)], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "machinery-import-template.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const validate = (table: string[][]): Parsed[] => {
    const header = table[0].map((h) => simple(norm(h)));
    const col = (name: string) => header.indexOf(simple(name));
    const idx = Object.fromEntries(COLUMNS.map((c) => [c, col(c)]));
    const missing = ["Full name", "Position"].filter((c) => idx[c] < 0);
    if (missing.length) throw new Error(`Missing column${missing.length > 1 ? "s" : ""}: ${missing.join(", ")}. Use the template.`);
    const existingIds = new Map(existing.map((e) => [e.machineryId.toUpperCase(), e]));
    const existingNames = new Map(existing.map((e) => [e.nameKey, e]));
    const existingMobiles = new Set(existing.map((e) => e.mobile).filter(Boolean));
    const seen = new Map<string, { rank: number }>();
    const out: Parsed[] = [];
    table.slice(1).forEach((cells, i) => {
      const get = (c: string) => (idx[c] >= 0 ? norm(cells[idx[c]]) : "");
      if (cells.every((c) => !norm(c))) return;
      const errors: string[] = [];
      const warnings: string[] = [];
      const fullName = get("Full name");
      const key = nameKey(fullName);
      if (key.length < 3) errors.push("Full name is missing");
      const mobileRaw = get("Mobile");
      const mobile = normaliseMobile(mobileRaw);
      if (mobile === undefined) errors.push("Mobile is not a PH mobile number");
      const levelTitle = get("Position");
      const level = levels.find((l) => simple(l.title) === simple(levelTitle));
      if (!level) errors.push(levelTitle ? `Unknown position "${levelTitle}"` : "Position is missing");
      const brgyName = get("Barangay");
      const cityName = get("City/Municipality");
      let barangayId: string | null = null;
      if (brgyName) {
        const found = barangays.filter((b) => simple(b.name) === simple(brgyName) && (!cityName || simple(b.city) === simple(cityName)));
        if (found.length === 1) barangayId = found[0].id;
        else if (found.length > 1) errors.push(`Barangay "${brgyName}" exists in several cities: add the city`);
        else errors.push(`Unknown barangay "${brgyName}${cityName ? `, ${cityName}` : ""}"`);
      }
      const superiorRef = get("Reports to") || null;
      if (level && level.rank !== levels[0].rank) {
        if (!superiorRef) errors.push("Reports to is missing");
        else {
          const sup = existingIds.get(superiorRef.toUpperCase()) ?? seen.get(nameKey(superiorRef)) ?? existingNames.get(nameKey(superiorRef));
          if (!sup) errors.push(`Superior "${superiorRef}" not found (use a Machinery ID or a name listed above this row)`);
          else if (sup.rank >= level.rank) errors.push(`Superior "${superiorRef}" does not hold a higher position`);
        }
      }
      if (key && (existingNames.has(key) || seen.has(key))) warnings.push("Possible duplicate name");
      else if (mobile && existingMobiles.has(mobile)) warnings.push("Mobile already registered");
      if (key && level && !errors.length) seen.set(key, { rank: level.rank });
      out.push({
        line: i + 2,
        fullName,
        mobile: mobile ?? null,
        email: get("Email") || null,
        levelId: level?.id ?? null,
        levelTitle,
        superiorRef,
        barangayId,
        locality: [brgyName, cityName].filter(Boolean).join(", "),
        zonePurok: get("Zone/Purok") || null,
        errors,
        warnings,
      });
    });
    return out;
  };

  const onFile = async (file: File) => {
    setResult(null);
    setParseError(null);
    setFileName(file.name);
    try {
      let table: string[][];
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        table = ((await readSheet(file)) as unknown[][]).map((r) => r.map((c) => (c == null ? "" : String(c))));
      } else if (/\.csv$/i.test(file.name)) {
        const text = await file.text();
        table = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: true }).data;
      } else throw new Error("Upload a .csv or .xlsx file.");
      if (table.length < 2) throw new Error("The file has no data rows.");
      if (table.length > 2001) throw new Error("Import up to 2,000 rows at a time.");
      setRows(validate(table));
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
      const res = await importPeople(principalId, electionId, {
        fileName: fileName ?? "upload.csv",
        consentConfirmed: consent,
        rows: valid.map((r) => ({
          fullName: r.fullName,
          mobile: r.mobile,
          email: r.email,
          levelId: r.levelId!,
          superiorRef: r.superiorRef,
          barangayId: r.barangayId,
          zonePurok: r.zonePurok,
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
          <span className="flex-1">{result.ok} They stay pending until approved.</span>
          <Link href={`${base}/machinery/review`} className="font-medium underline">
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
              <CardTitle>Upload a roster</CardTitle>
              <CardDescription>Excel (.xlsx) or CSV. Rows are checked here before anything is saved.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <label
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const f = e.dataTransfer.files[0];
                if (f) onFile(f);
              }}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition",
                dragging ? "border-brand bg-brand-soft" : "border-border hover:border-brand/50 hover:bg-surface-2",
              )}
            >
              <Upload className="h-8 w-8 text-brand" />
              <span className="font-medium">{fileName ?? "Drop a file here or click to choose"}</span>
              <span className="text-xs text-muted">.xlsx or .csv, up to 2,000 rows</span>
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
              <CardDescription>Use these columns. Position must match a configured level.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="flex flex-wrap gap-1.5">
              {COLUMNS.map((c) => (
                <Badge key={c}>{c}</Badge>
              ))}
            </ul>
            <p className="text-xs text-muted">Positions: {levels.map((l) => l.title).join(", ")}.</p>
            <p className="text-xs text-muted">
              &ldquo;Reports to&rdquo; takes an existing Machinery ID (e.g. MCH-A-00012) or the full name of someone listed earlier in the file.
            </p>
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
                <TH>Position</TH>
                <TH className="hidden md:table-cell">Reports to</TH>
                <TH className="hidden md:table-cell">Locality</TH>
                <TH>Check</TH>
              </tr>
            </THead>
            <TBody>
              {rows.slice(0, 300).map((r) => (
                <TR key={r.line} className={cn(r.errors.length > 0 && "bg-bad-soft/40")}>
                  <TD className="font-mono text-xs text-muted">{r.line}</TD>
                  <TD className="font-medium">{r.fullName || "—"}</TD>
                  <TD>{r.levelTitle}</TD>
                  <TD className="hidden text-muted md:table-cell">{r.superiorRef ?? "—"}</TD>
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
          {rows.length > 300 && <p className="px-4 py-2 text-xs text-muted">Showing the first 300 rows.</p>}
          <div className="flex flex-col gap-3 border-t border-border p-4 sm:flex-row sm:items-center">
            <label className="flex flex-1 items-start gap-2 text-sm">
              <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[var(--brand)]" />
              Privacy notices were given and consent is on file for everyone in this file.
            </label>
            <Button onClick={submit} disabled={pending || !consent || stats.valid === 0}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} Import {stats.valid} records for review
            </Button>
          </div>
        </Card>
      )}
    </div>
  );
}
