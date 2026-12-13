// Picks the HR adapter for a connection's provider, or the CSV adapter when a file is given.
import type { Connection } from "../connection.ts";
import type { HrSystem } from "./types.ts";
import { bamboohr } from "./bamboohr.ts";
import { rippling } from "./rippling.ts";
import { csvHr } from "./csv.ts";

export function hrSystem(conn: Connection | null, file?: string): HrSystem {
  if (file) return csvHr(file);
  if (!conn) throw new Error("No HR connection and no --file");
  const p = conn.provider.toLowerCase();
  if (p.includes("bamboo")) return bamboohr(conn);
  if (p.includes("rippling")) return rippling(conn);
  if (p.includes("csv")) { if (!conn.settings.file) throw new Error("The CSV HR connection needs settings.file or --file"); return csvHr(conn.settings.file); }
  throw new Error(`No HR adapter for "${conn.provider}". Use BambooHR, Rippling or a CSV export.`);
}
