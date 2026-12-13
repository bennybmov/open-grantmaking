// Any ledger, through files: an AP batch file out (no bank details, only the payee's vendor ID) and a paid file in
// with the columns reference,paid_date,amount,status (status: paid, open or voided).
import { readFileSync, writeFileSync } from "node:fs";
import { parseCsv, toCsv } from "../csv.ts";
import type { Bill, BillStatus, Ledger, Payee } from "./types.ts";

export function csvLedger(exportFile?: string, paidFile?: string): Ledger & { flush(): void } {
  const batch: (Bill & { billId: string })[] = [];
  return {
    provider: "CSV", prefix: "csv",
    async findOrCreateVendor(p: Payee) { return `V-${p.name.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30)}`; },
    async postBill(b: Bill) { const billId = b.reference; batch.push({ ...b, billId }); return billId; },
    async paidStatus(ids: string[]) {
      if (!paidFile) return ids.map((id) => ({ billId: id, status: "open" as const }));
      const rows = new Map(parseCsv(readFileSync(paidFile, "utf8")).map((r) => [r.reference, r]));
      return ids.map((id): BillStatus => {
        const r = rows.get(id);
        const s = (r?.status ?? "open").toLowerCase();
        return { billId: id, status: s === "paid" ? "paid" : s === "voided" || s === "void" ? "voided" : "open", paidDate: r?.paid_date || null };
      });
    },
    flush() {
      if (!exportFile) throw new Error("The CSV ledger needs --file for the AP batch");
      writeFileSync(exportFile, toCsv(batch, ["billId", "vendorId", "amount", "date", "glAccount", "fund", "department", "className", "memo"]));
    },
  };
}
