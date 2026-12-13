// Picks the payment adapter for a connection's provider.
import type { Connection } from "../connection.ts";
import type { PaymentService } from "./types.ts";
import { billcom } from "./billcom.ts";
import { bankFile } from "./bankfile.ts";

export function paymentService(conn: Connection, files: { outFile?: string; returnsFile?: string } = {}): PaymentService & { flush?: () => void } {
  const p = conn.provider.toLowerCase();
  if (p.includes("bill")) return billcom(conn);
  if (p.includes("bank") || p.includes("file") || p.includes("csv")) return bankFile(files.outFile, files.returnsFile);
  throw new Error(`No payment adapter for "${conn.provider}". Use BILL or a bank file.`);
}
