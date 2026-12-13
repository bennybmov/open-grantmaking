// The funder's own words for things, from the Words table, with the model's names as the default.
import { type FunderKey, rows } from "./db";

const DEFAULTS: Record<string, [string, string]> = {
  organization: ["Organization", "Organizations"], engagement: ["Grant", "Grants"], contact: ["Person", "People"],
  strategic_area: ["Strategic Area", "Strategic Areas"], application_program: ["Application Program", "Application Programs"],
  report: ["Report", "Reports"], disbursement: ["Payment", "Payments"], finding: ["Finding", "Findings"],
};

export type Words = Record<string, { one: string; many: string }>;

export async function words(funder: FunderKey): Promise<Words> {
  const out: Words = Object.fromEntries(Object.entries(DEFAULTS).map(([k, [one, many]]) => [k, { one, many }]));
  for (const w of await rows<{ key: string; singular: string; plural: string }>(funder, "select key, singular, plural from word"))
    out[w.key] = { one: w.singular, many: w.plural };
  return out;
}

// Every list's labels, for selects and tags: list name to [value, label] in order.
export async function lists(funder: FunderKey, ...names: string[]): Promise<Record<string, [string, string][]>> {
  const r = await rows<{ list: string; value: string; label: string }>(funder,
    "select list, value, label from option where is_active and list = any($1) order by list, sort_order", [names]);
  const out: Record<string, [string, string][]> = {};
  for (const x of r) (out[x.list] ??= []).push([x.value, x.label]);
  return out;
}
