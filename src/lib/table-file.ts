import Papa from "papaparse";

/** Normalises a header or locality name for loose matching. */
export const simple = (s: unknown) =>
  String(s ?? "")
    .trim()
    .toLowerCase()
    .replace(/^city of\s+/, "")
    .replace(/\s+city$/, "")
    .replace(/[^a-z0-9ñ]/g, "");

/** Reads a CSV or XLSX file in the browser into rows of strings (header first). */
export async function readTable(file: File, maxRows: number): Promise<string[][]> {
  let table: string[][];
  if (/\.xlsx$/i.test(file.name)) {
    const { readSheet } = await import("read-excel-file/browser");
    table = ((await readSheet(file)) as unknown[][]).map((r) => r.map((c) => (c == null ? "" : String(c))));
  } else if (/\.csv$/i.test(file.name)) {
    const text = await file.text();
    table = Papa.parse<string[]>(text.replace(/^﻿/, ""), { skipEmptyLines: true }).data;
  } else throw new Error("Upload a .csv or .xlsx file.");
  if (table.length < 2) throw new Error("The file has no data rows.");
  if (table.length > maxRows) throw new Error(`Import up to ${(maxRows - 1).toLocaleString()} rows at a time.`);
  return table;
}
