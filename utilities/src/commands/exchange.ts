// Commands for Data Exchange (import and export) and Funding Landscape.
import { writeFileSync } from "node:fs";
import { actor } from "../lib/db.ts";
import { loadMapping } from "../ports/exchange/mapping.ts";
import type { Area } from "./types.ts";

export const areas: Area[] = [
  { name: "import", help: ["import run --mapping <file> [--file <csv or folder>] [--apply]   Dry run unless --apply"],
    commands: {
      run: async ({ c, opt, need }) => (await import("../utilities/data-import.ts"))
        .runImport(c, await actor(c, "Data Exchange"), loadMapping(need("mapping")), opt.file, opt.apply === "true") } },
  { name: "export", help: ["export 360giving --out <file>", "export candid --out <file> [--amounts paid]", "export iati --out <file>"],
    commands: {
      "360giving": async ({ c, need }) => {
        const m = await import("../utilities/data-export.ts");
        const { data, skipped } = await m.to360Giving(c);
        const errors = m.validate360(data);
        writeFileSync(need("out"), JSON.stringify(data, null, 2));
        return { grants: data.grants.length, skipped, valid: errors.length === 0, errors: errors.slice(0, 20) };
      },
      candid: async ({ c, opt, need }) => {
        const { csv, rows } = await (await import("../utilities/data-export.ts")).toCandid(c, opt.amounts === "paid" ? "paid" : "authorized");
        writeFileSync(need("out"), csv);
        return { rows };
      },
      iati: async ({ c, need }) => {
        const { xml, activities } = await (await import("../utilities/data-export.ts")).toIati(c);
        writeFileSync(need("out"), xml);
        return { activities };
      } } },
  { name: "landscape", help: ["landscape funder --ein 12-3456789", "landscape who-funds --org <id>"],
    commands: {
      funder: async ({ c, need }) => (await import("../utilities/funding-landscape.ts")).funder(c, await actor(c, "Funding Landscape"), need("ein")),
      "who-funds": async ({ c, need }) => (await import("../utilities/funding-landscape.ts")).whoFunds(c, need("org")) } },
];
