// Xero Accounting API (OAuth 2 bearer token; tenant ID in settings, sent as the xero-tenant-id header).
//   GET  /api.xro/2.0/Contacts?where=Name=="..."
//   POST /api.xro/2.0/Contacts
//   POST /api.xro/2.0/Invoices       (Type ACCPAY: a bill, created AUTHORISED)
//   GET  /api.xro/2.0/Invoices?IDs=a,b   (Status PAID with FullyPaidOnDate; VOIDED or DELETED)
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { Bill, BillStatus, Ledger, Payee } from "./types.ts";

const BASE = "https://api.xero.com/api.xro/2.0";
const xeroDate = (s: string | undefined) => { const m = /\/Date\((\d+)/.exec(s ?? ""); return m ? new Date(Number(m[1])).toISOString().slice(0, 10) : s?.slice(0, 10) ?? null; };

export function xero(conn: Connection): Ledger {
  const rec = fixture<any>("xero.json");
  let next = 0;
  const call = (path: string, init: RequestInit = {}) => {
    if (!conn.settings.tenantId) throw new Error("The Xero connection needs settings.tenantId");
    return api<any>(`${BASE}${path}`, secret(conn, "token"), { ...init, headers: { "xero-tenant-id": conn.settings.tenantId } });
  };
  return {
    provider: "Xero", prefix: "xero",
    async findOrCreateVendor(p: Payee) {
      if (rec) return rec.contacts?.[p.name] ?? `contact-${p.name.toLowerCase().replace(/\W+/g, "-")}`;
      const found = await call(`/Contacts?where=${encodeURIComponent(`Name=="${p.name.replace(/"/g, "")}"`)}`);
      if (found?.Contacts?.[0]) return found.Contacts[0].ContactID;
      const made = await call("/Contacts", { method: "POST", body: JSON.stringify({ Contacts: [{ Name: p.name, ...(p.email ? { EmailAddress: p.email } : {}) }] }) });
      return made.Contacts[0].ContactID;
    },
    async postBill(b: Bill) {
      if (rec) return rec.invoiceIds[next++];
      const tracking = [b.fund ? { Name: "Fund", Option: b.fund } : null, b.department ? { Name: "Department", Option: b.department } : null].filter(Boolean);
      const made = await call("/Invoices", { method: "POST", body: JSON.stringify({ Invoices: [{
        Type: "ACCPAY", Contact: { ContactID: b.vendorId }, Date: b.date, DueDate: b.date, Reference: b.reference, Status: "AUTHORISED",
        LineItems: [{ Description: b.memo, Quantity: 1, UnitAmount: b.amount, AccountCode: b.glAccount, Tracking: tracking }] }] }) });
      return made.Invoices[0].InvoiceID;
    },
    async paidStatus(ids: string[]) {
      if (!ids.length) return [];
      const data = rec?.invoices ?? await call(`/Invoices?IDs=${ids.join(",")}`);
      const byId = new Map<string, any>((data.Invoices ?? []).map((i: any) => [i.InvoiceID, i]));
      return ids.map((id): BillStatus => {
        const i = byId.get(id);
        if (!i || ["VOIDED", "DELETED"].includes(i.Status)) return { billId: id, status: i ? "voided" : "open" };
        return i.Status === "PAID" ? { billId: id, status: "paid", paidDate: xeroDate(i.FullyPaidOnDate ?? i.Payments?.[0]?.Date) } : { billId: id, status: "open" };
      });
    },
  };
}
