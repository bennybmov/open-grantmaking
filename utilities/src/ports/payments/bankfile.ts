// Any bank or payment service, through files. Out: a payment instruction file naming each payee's vendor ID, never bank
// details. In: a returns file with the columns reference,status,date,reason (status: paid, returned or failed).
import { readFileSync, writeFileSync } from "node:fs";
import { parseCsv, toCsv } from "../csv.ts";
import type { PaymentOrder, PaymentService, PaymentState } from "./types.ts";

export function bankFile(outFile?: string, returnsFile?: string): PaymentService & { flush(): void } {
  const batch: PaymentOrder[] = [];
  return {
    provider: "Bank file", prefix: "bankfile",
    async submitPayment(p: PaymentOrder) { batch.push(p); return p.reference; },
    async status(ids: string[]) {
      if (!returnsFile) return ids.map((id) => ({ paymentId: id, status: "processing" as const }));
      const rows = new Map(parseCsv(readFileSync(returnsFile, "utf8")).map((r) => [r.reference, r]));
      return ids.map((id): PaymentState => {
        const r = rows.get(id);
        const s = (r?.status ?? "").toLowerCase();
        return { paymentId: id, status: s === "paid" ? "paid" : s === "returned" ? "returned" : s === "failed" ? "failed" : "processing", date: r?.date || null, reason: r?.reason || null };
      });
    },
    flush() {
      if (!batch.length) return;
      if (!outFile) throw new Error("The bank file adapter needs --file for the instruction file");
      writeFileSync(outFile, toCsv(batch as any, ["reference", "vendorId", "payeeName", "amount", "date", "memo"]));
    },
  };
}
