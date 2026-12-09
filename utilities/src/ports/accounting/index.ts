// Picks the ledger adapter for a connection's provider.
import type { Connection } from "../connection.ts";
import type { Ledger } from "./types.ts";
import { quickbooks } from "./quickbooks.ts";
import { xero } from "./xero.ts";
import { csvLedger } from "./csv.ts";

export function ledger(conn: Connection, files: { exportFile?: string; paidFile?: string } = {}): Ledger & { flush?: () => void } {
  const p = conn.provider.toLowerCase();
  if (p.includes("quickbooks")) return quickbooks(conn);
  if (p.includes("xero")) return xero(conn);
  if (p.includes("csv") || p.includes("file")) return csvLedger(files.exportFile, files.paidFile);
  throw new Error(`No accounting adapter for "${conn.provider}". Use QuickBooks Online, Xero or CSV files.`);
}
