// Import mappings: how a source system's columns become the model's objects.
// One JSON file per source. Each object section lists model fields and where each comes from:
//   "name": "Organization"                                        a column, as is
//   "stage": {"column": "Status", "values": {"Funded": "active"}}   a column through a value map (unknown values are flagged, never guessed)
//   "start_date": {"column": "Start", "type": "date"}               typed: date, money, number, list, text
//   "organization": {"link": "Organization"}                        Airtable: a link field holding record ids of another mapped table
//   "program": {"link": "Strategic Areas", "lookup": {"table": "Strategic Areas", "field": "Name"}}   resolve a link to a name
//   "country": {"default": "US"}                                    a constant
// For a flat CSV every object reads the same row, so links are implicit: the row's organization, contact and grant belong together.
// For related CSV files, each object names its file in "table" and its own id column in "id", and links name the column
// holding the other object's id, such as "organization": {"link": "AccountId"}. See mappings/salesforce-csv.json.
import { readFileSync } from "node:fs";

export type ValueSpec = string | {
  column?: string; link?: string; values?: Record<string, string>; default?: string | number | boolean;
  type?: "text" | "date" | "money" | "number" | "list"; lookup?: { table: string; field: string };
};

export type ObjectSpec = {
  table?: string;            // Airtable: the table name. CSV: the file in the --file folder holding this object, such as "Account.csv"
  id?: ValueSpec;            // the source's own id for the row; Airtable uses the record id when omitted
  when?: string;             // only rows where this column has a value produce this object
  fields: Record<string, ValueSpec>;
  role?: string;             // contacts: their role on the grant (default primary_contact)
};

export type Mapping = {
  source: string;
  reader: { type: "csv" } | { type: "airtable"; base: string; connection?: string };
  dateFormat?: "MDY" | "DMY" | "ISO";
  defaults?: { program?: string; country?: string; budgetCategory?: string };
  organizations?: ObjectSpec;
  contacts?: ObjectSpec;
  engagements?: ObjectSpec;
  disbursements?: ObjectSpec[];
  reports?: ObjectSpec[];
};

export function loadMapping(path: string): Mapping {
  const m = JSON.parse(readFileSync(path, "utf8")) as Mapping;
  if (!m.source || !/^[a-z0-9-]+$/.test(m.source)) throw new Error("A mapping needs a short lowercase source name, such as \"fluxx-export\"");
  if (!m.reader?.type) throw new Error("A mapping needs a reader: csv or airtable");
  return m;
}

// A source record: its id, its values by column, and (Airtable) the record ids in link fields.
export type SourceRow = { id: string; values: Record<string, unknown>; index: number };

// Turn a raw source value into the model's type. Returns undefined when there is no value.
export function convert(raw: unknown, type: string | undefined, dateFormat: Mapping["dateFormat"] = "ISO"): unknown {
  if (raw === null || raw === undefined) return undefined;
  if (Array.isArray(raw)) return type === "list" ? raw.map(String) : raw.length ? convert(raw[0], type, dateFormat) : undefined;
  const s = String(raw).trim();
  if (!s) return undefined;
  if (type === "money" || type === "number") {
    const n = Number(s.replace(/[$£€,\s]/g, "").replace(/^\((.*)\)$/, "-$1"));
    if (Number.isNaN(n)) throw new Error(`"${s}" is not a number`);
    return n;
  }
  if (type === "date") return toIsoDate(s, dateFormat);
  if (type === "list") return s.split(/[;,]/).map((x) => x.trim()).filter(Boolean);
  return s;
}

export function toIsoDate(s: string, fmt: Mapping["dateFormat"] = "ISO"): string {
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (!m) throw new Error(`"${s}" is not a date`);
  let [a, b, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 100) y += 2000;
  const [month, day] = fmt === "DMY" ? [b, a] : [a, b];
  if (month < 1 || month > 12 || day < 1 || day > 31) throw new Error(`"${s}" is not a valid date`);
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function normalizeName(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\b(inc|llc|ltd|the|of|and|co|corp|corporation)\b/g, " ").replace(/\s+/g, " ").trim();
}

export function domainOf(s?: string | null): string | null {
  if (!s) return null;
  const at = s.lastIndexOf("@");
  const host = at >= 0 ? s.slice(at + 1) : s.replace(/^[a-z]+:\/\//i, "").split("/")[0];
  return host.toLowerCase().replace(/^www\./, "") || null;
}
