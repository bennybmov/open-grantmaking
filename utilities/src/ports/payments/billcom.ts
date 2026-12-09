// BILL (Bill.com) v3 API. Sign in for a session, then create and read payments.
//   POST {base}/v3/login            { username, password, organizationId, devKey } -> sessionId
//   POST {base}/v3/payments         { vendorId, amount, processDate, fundingAccount: { type, id }, description }
//   GET  {base}/v3/payments/{id}    status: SCHEDULED, PROCESSING, PAID, VOID, FAILED, RETURNED
// base is https://gateway.prod.bill.com/connect (or gateway.stage.bill.com for sandbox). The funding account is BILL's own ID
// for the funder's bank account, set in settings.fundingAccountId; the account number itself never touches this system.
import { type Connection, fixture, secret } from "../connection.ts";
import type { PaymentOrder, PaymentService, PaymentState } from "./types.ts";

const MAP: Record<string, PaymentState["status"]> = { SCHEDULED: "processing", PROCESSING: "processing", PAID: "paid", CLEARED: "paid",
                                                       VOID: "failed", FAILED: "failed", RETURNED: "returned", CANCELLED: "failed" };

export function billcom(conn: Connection): PaymentService {
  const rec = fixture<any>("billcom.json");
  let next = 0, session: string | null = null;
  const base = `https://gateway.${conn.settings.environment === "sandbox" ? "stage" : "prod"}.bill.com/connect/v3`;
  async function call(path: string, init: RequestInit = {}) {
    if (!session) {
      const res = await fetch(`${base}/login`, { method: "POST", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(30_000),
        body: JSON.stringify({ username: secret(conn, "username"), password: secret(conn, "password"), organizationId: conn.settings.organizationId, devKey: secret(conn, "dev_key") }) });
      if (!res.ok) throw new Error(`BILL sign-in answered ${res.status}`);
      session = (await res.json()).sessionId;
    }
    const res = await fetch(`${base}${path}`, { ...init, signal: AbortSignal.timeout(60_000),
      headers: { "content-type": "application/json", devKey: secret(conn, "dev_key"), sessionId: session! } });
    if (!res.ok) throw new Error(`BILL ${init.method ?? "GET"} ${path} answered ${res.status}`);
    return res.json();
  }
  return {
    provider: "BILL", prefix: "billcom",
    async submitPayment(p: PaymentOrder) {
      if (rec) return rec.paymentIds[next++];
      if (!conn.settings.fundingAccountId) throw new Error("The BILL connection needs settings.fundingAccountId");
      const made: any = await call("/payments", { method: "POST", body: JSON.stringify({ vendorId: p.vendorId, amount: p.amount, processDate: p.date,
        description: `${p.reference} ${p.memo}`.slice(0, 200), fundingAccount: { type: "BANK_ACCOUNT", id: conn.settings.fundingAccountId } }) });
      return made.id;
    },
    async status(ids: string[]) {
      const out: PaymentState[] = [];
      for (const id of ids) {
        const p: any = rec ? rec.payments?.[id] : await call(`/payments/${id}`);
        out.push(p ? { paymentId: id, status: MAP[String(p.status).toUpperCase()] ?? "processing", date: p.processDate ?? p.paidDate ?? null,
                       reason: p.failureReason ?? p.statusDetail ?? null } : { paymentId: id, status: "processing" });
      }
      return out;
    },
  };
}
