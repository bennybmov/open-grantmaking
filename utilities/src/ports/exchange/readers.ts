// Source readers: CSV (including Excel's CSV with a byte-order mark and CRLF line ends) and Airtable's REST API.
// Airtable runs from fixture pages when FIXTURES is set, so imports are testable without a token.
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { api, secret } from "../connection.ts";
import type { Mapping, SourceRow } from "./mapping.ts";

export function parseCsv(text: string): string[][] {
  const t = text.replace(/^﻿/, "");
  const rows: string[][] = []; let row: string[] = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (ch !== "\r") cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// Rows of a CSV file keyed by trimmed header names.
export function readCsv(path: string): SourceRow[] {
  const [header, ...rows] = parseCsv(readFileSync(path, "utf8"));
  if (!header) return [];
  const cols = header.map((h) => h.trim());
  return rows.map((r, i) => ({ id: String(i + 2), index: i, values: Object.fromEntries(cols.map((c, j) => [c, (r[j] ?? "").trim()])) }));
}

// Every record of an Airtable table, page by page. The token is the secret CONNECTION_<KEY>_TOKEN.
export async function readAirtable(m: Extract<Mapping["reader"], { type: "airtable" }>, table: string): Promise<SourceRow[]> {
  const pages: any[] = [];
  const dir = process.env.FIXTURES;
  if (dir) {
    const f = join(dir, "airtable", `${table.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.json`);
    if (!existsSync(f)) return [];
    pages.push(...JSON.parse(readFileSync(f, "utf8")).pages);
  } else {
    const token = secret({ key: m.connection ?? "airtable" }, "token");
    let offset: string | undefined;
    do {
      const qs = new URLSearchParams({ pageSize: "100", ...(offset ? { offset } : {}) });
      const page = await api<any>(`https://api.airtable.com/v0/${m.base}/${encodeURIComponent(table)}?${qs}`, token);
      pages.push(page); offset = page.offset;
      await new Promise((r) => setTimeout(r, 220)); // Airtable allows five requests a second
    } while (offset);
  }
  return pages.flatMap((p) => p.records).map((r: any, i: number) => ({ id: r.id, index: i, values: r.fields ?? {} }));
}
