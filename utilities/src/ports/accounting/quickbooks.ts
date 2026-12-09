// QuickBooks Online Accounting API v3 (OAuth 2 bearer token; company realmId in settings).
//   GET  /v3/company/{realmId}/query?query=select * from Vendor where DisplayName = '...'
//   POST /v3/company/{realmId}/vendor
//   POST /v3/company/{realmId}/bill
//   GET  /v3/company/{realmId}/bill/{id}          (Balance 0 means paid; the linked BillPayment gives the date)
//   GET  /v3/company/{realmId}/billpayment/{id}
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { Bill, BillStatus, Ledger, Payee } from "./types.ts";

export function quickbooks(conn: Connection): Ledger {
  const rec = fixture<any>("quickbooks.json");
  let nextVendor = Number(rec?.vendorCreate?.Vendor?.Id ?? 0), nextBill = Number(rec?.billCreate?.Bill?.Id ?? 0);
  const base = () => {
    if (!conn.settings.realmId) throw new Error("The QuickBooks connection needs settings.realmId");
    return `https://${conn.settings.environment === "sandbox" ? "sandbox-quickbooks" : "quickbooks"}.api.intuit.com/v3/company/${conn.settings.realmId}`;
  };
  const call = (path: string, init?: RequestInit) => api<any>(`${base()}${path}${path.includes("?") ? "&" : "?"}minorversion=75`, secret(conn, "token"), init);
  return {
    provider: "QuickBooks Online", prefix: "qbo",
    async findOrCreateVendor(p: Payee) {
      if (rec) return String(rec.vendors?.[p.name] ?? nextVendor++);
      const name = p.name.replace(/'/g, "\\'");
      const found = await call(`/query?query=${encodeURIComponent(`select * from Vendor where DisplayName = '${name}'`)}`);
      const v = found?.QueryResponse?.Vendor?.[0];
      if (v) return String(v.Id);
      const made = await call("/vendor", { method: "POST", body: JSON.stringify({ DisplayName: p.name, ...(p.email ? { PrimaryEmailAddr: { Address: p.email } } : {}) }) });
      return String(made.Vendor.Id);
    },
    async postBill(b: Bill) {
      if (rec) return String(nextBill++);
      const made = await call("/bill", { method: "POST", body: JSON.stringify({
        VendorRef: { value: b.vendorId }, TxnDate: b.date, DueDate: b.date, DocNumber: b.reference.slice(0, 21),
        PrivateNote: [b.memo, b.fund ? `Fund: ${b.fund}` : ""].filter(Boolean).join(" | "),
        ...(b.department ? { DepartmentRef: { value: b.department } } : {}),
        Line: [{ Amount: b.amount, DetailType: "AccountBasedExpenseLineDetail", Description: b.memo,
                 AccountBasedExpenseLineDetail: { AccountRef: { value: b.glAccount }, ...(b.className ? { ClassRef: { value: b.className } } : {}) } }] }) });
      return String(made.Bill.Id);
    },
    async paidStatus(ids: string[]) {
      const out: BillStatus[] = [];
      for (const id of ids) {
        const bill = rec ? rec.bills?.[id] : await call(`/bill/${id}`).catch((e: Error) => (/answered 4\d\d/.test(e.message) ? null : Promise.reject(e)));
        if (bill === undefined) { out.push({ billId: id, status: "open" }); continue; }
        if (bill === null || bill.Bill?.status === "Deleted") { out.push({ billId: id, status: "voided" }); continue; }
        if (Number(bill.Bill.Balance) > 0) { out.push({ billId: id, status: "open" }); continue; }
        const payId = (bill.Bill.LinkedTxn ?? []).find((t: any) => t.TxnType === "BillPaymentCheck" || t.TxnType === "BillPayment")?.TxnId;
        const pay = payId ? (rec ? rec.billPayments?.[payId] : await call(`/billpayment/${payId}`)) : null;
        out.push({ billId: id, status: "paid", paidDate: pay?.BillPayment?.TxnDate ?? null });
      }
      return out;
    },
  };
}
