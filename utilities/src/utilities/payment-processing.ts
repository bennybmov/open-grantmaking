// Payment Processing: sends approved payments to the funder's payment service and records what happened to them.
//  submit: approved cash and loan payments go out under the payee's vendor ID in that service; the payment ID goes in
//          Disbursements.External Reference and the payment moves to Processing.
//  status: paid payments move to Paid; returns and failures move to Returned or Failed with the reason in the notes,
//          including a return that arrives after a payment was marked paid.
// Bank account and routing numbers never pass through this system: the payment service holds them against its vendor ID.
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";
import type { PaymentService } from "../ports/payments/types.ts";

export async function submit(c: Db, svc: Actor, pay: PaymentService) {
  const due = await all(c, `
    select d.id, d.name, d.amount, d.scheduled_date, e.grant_code,
           coalesce(d.payee_id, case when d.payee_contact_id is null then coalesce(sp.organization_id, e.organization_id) end) as payee_org,
           coalesce(d.payee_contact_id, case when d.payee_id is null and sp.organization_id is null and e.organization_id is null then e.recipient_contact_id end) as payee_contact
    from disbursements d join engagements e on e.id = d.engagement_id
    left join lateral (select organization_id from engagement_parties where engagement_id = e.id and party_role = 'fiscal_sponsor' limit 1) sp on true
    where d.status = 'approved' and d.type in ('cash', 'loan') and d.external_reference is null order by d.scheduled_date`);
  const out = { service: pay.provider, submitted: [] as string[], skipped: [] as string[] };
  for (const d of due) {
    const col = d.payee_org ? "organization_id" : "contact_id";
    const target = d.payee_org ?? d.payee_contact;
    const payee = await one(c, `select name from ${d.payee_org ? "organizations" : "contacts"} where id = $1`, [target]);
    const vendor = await one(c, `select value from identifiers where scheme = 'ACCOUNTING-VENDOR' and ${col} = $1
                                 order by (value like $2) desc limit 1`, [target, `${pay.prefix}:%`]);
    if (!vendor) { out.skipped.push(`${d.name}: ${payee?.name ?? "the payee"} has no vendor ID in ${pay.provider}; add the vendor there first`); continue; }
    try {
      await asActor(c, svc, async () => {
        const id = await pay.submitPayment({ reference: `${d.grant_code}-${String(d.id).slice(0, 8)}`, vendorId: vendor.value.replace(/^[a-z]+:/, ""),
                                             payeeName: payee?.name ?? "", amount: Number(d.amount), date: d.scheduled_date, memo: d.name });
        await c.query("update disbursements set external_reference = $2, status = 'processing' where id = $1", [d.id, `${pay.prefix}:${id}`]);
      });
      out.submitted.push(d.name);
    } catch (e) {
      out.skipped.push(`${d.name}: ${(e as Error).message}`);
    }
  }
  return out;
}

export async function status(c: Db, svc: Actor, pay: PaymentService) {
  const open = await all(c, "select id, name, status, external_reference from disbursements where status in ('processing', 'paid') and external_reference like $1", [`${pay.prefix}:%`]);
  const states = new Map((await pay.status(open.map((d) => d.external_reference.slice(pay.prefix.length + 1)))).map((s) => [s.paymentId, s]));
  const out = { service: pay.provider, paid: [] as string[], returned: [] as string[], failed: [] as string[], refused: [] as string[] };
  for (const d of open) {
    const s = states.get(d.external_reference.slice(pay.prefix.length + 1));
    if (!s || s.status === "processing" || (s.status === "paid" && d.status === "paid")) continue;
    try {
      await asActor(c, svc, async () => {
        if (s.status === "paid") await c.query("update disbursements set status = 'paid', paid_date = coalesce($2::date, current_date) where id = $1", [d.id, s.date ?? null]);
        else await c.query(`update disbursements set status = $2, notes = concat_ws(E'\\n', notes, $3::text) where id = $1`,
          [d.id, s.status, `${s.status === "returned" ? "Returned" : "Failed"} ${s.date ?? ""}: ${s.reason ?? "no reason given"}`.replace("  ", " ")]);
      });
      out[s.status].push(d.name);
    } catch (e) {
      out.refused.push(`${d.name}: ${(e as Error).message}`);
    }
  }
  return out;
}
