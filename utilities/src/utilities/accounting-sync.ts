// Accounting and ERP: sends approved payments to the funder's ledger as bills and brings back what was actually paid.
//  push: each approved cash or loan payment becomes a bill to its payee, coded from Finance Mappings. The bill ID goes in
//        Disbursements.External Reference and the payment moves to Processing.
//  pull: bills paid in the ledger move to Paid with the paid date; voided bills move to Voided.
// Payee: blank means the recipient, or the fiscal sponsor when there is one. The payee's vendor ID is kept as an
// ACCOUNTING-VENDOR identifier so the ledger never gets a second vendor for the same organization or person.
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";
import type { Ledger } from "../ports/accounting/types.ts";

type Mapping = { applies_to: string; match_value: string; gl_account: string | null; fund: string | null; department: string | null; class: string | null };

// Most specific wins, column by column: funding source, then budget, then program, then grant type, then payment type.
function code(maps: Mapping[], keys: { funding_source: string[]; budget: string[]; program: string | null; grant_type: string | null; disbursement_type: string }) {
  const order: [string, string[]][] = [["funding_source", keys.funding_source], ["budget", keys.budget], ["strategic_area", keys.program ? [keys.program] : []],
                                       ["grant_type", keys.grant_type ? [keys.grant_type] : []], ["disbursement_type", [keys.disbursement_type]]];
  const hits = order.flatMap(([kind, values]) => maps.filter((m) => m.applies_to === kind && values.includes(m.match_value)));
  const pick = (col: keyof Mapping) => hits.map((h) => h[col]).find((v) => v) ?? null;
  return { glAccount: pick("gl_account"), fund: pick("fund"), department: pick("department"), className: pick("class") };
}

export async function push(c: Db, svc: Actor, led: Ledger) {
  const maps = await all<Mapping>(c, "select applies_to, match_value, gl_account, fund, department, class from finance_mapping");
  const due = await all(c, `
    select d.id, d.name, d.type, d.amount, d.scheduled_date, e.grant_code, e.grant_type, p.name as program,
           coalesce(d.payee_id, case when d.payee_contact_id is null then coalesce(sp.organization_id, e.organization_id) end) as payee_org,
           coalesce(d.payee_contact_id, case when d.payee_id is null and sp.organization_id is null and e.organization_id is null then e.recipient_contact_id end) as payee_contact,
           array(select distinct fs.name from payment_budget_allocations x join budgets b on b.id = x.budget_id join funding_sources fs on fs.id = b.funding_source_id where x.disbursement_id = d.id
                 union select distinct fs.name from grant_budget_allocations g join budgets b on b.id = g.budget_id join funding_sources fs on fs.id = b.funding_source_id where g.engagement_id = e.id) as funding_sources,
           array(select distinct b.name from payment_budget_allocations x join budgets b on b.id = x.budget_id where x.disbursement_id = d.id) as budgets
    from disbursements d join engagements e on e.id = d.engagement_id left join strategic_areas p on p.id = e.strategic_area_id
    left join lateral (select organization_id from engagement_parties where engagement_id = e.id and party_role = 'fiscal_sponsor' limit 1) sp on true
    where d.status = 'approved' and d.type in ('cash', 'loan') and d.external_reference is null order by d.scheduled_date`);
  const out = { ledger: led.provider, posted: [] as string[], skipped: [] as string[] };
  for (const d of due) {
    const coding = code(maps, { funding_source: d.funding_sources, budget: d.budgets, program: d.program, grant_type: d.grant_type, disbursement_type: d.type });
    if (!coding.glAccount) { out.skipped.push(`${d.name}: no finance mapping gives a ledger account`); continue; }
    try {
      await asActor(c, svc, async () => {
        const who = d.payee_org ? await one(c, "select name, null as email from organizations where id = $1", [d.payee_org])
                                : await one(c, "select name, email from contacts where id = $1", [d.payee_contact]);
        if (!who) throw new Error("no payee");
        const col = d.payee_org ? "organization_id" : "contact_id";
        const target = d.payee_org ?? d.payee_contact;
        const known = await one(c, `select value from identifiers where scheme = 'ACCOUNTING-VENDOR' and ${col} = $1 and value like $2`, [target, `${led.prefix}:%`]);
        let vendorId = known?.value.slice(led.prefix.length + 1);
        if (!vendorId) {
          vendorId = await led.findOrCreateVendor({ name: who.name, email: who.email });
          await c.query(`insert into identifiers (${col}, scheme, value, is_primary, verified_date) values ($1, 'ACCOUNTING-VENDOR', $2, false, current_date)
                         on conflict (scheme, value) do nothing`, [target, `${led.prefix}:${vendorId}`]);
        }
        const billId = await led.postBill({ reference: `${d.grant_code}-${String(d.id).slice(0, 8)}`, vendorId, amount: Number(d.amount), date: d.scheduled_date,
                                            memo: d.name, glAccount: coding.glAccount!, fund: coding.fund, department: coding.department, className: coding.className });
        await c.query("update disbursements set external_reference = $2, status = 'processing' where id = $1", [d.id, `${led.prefix}:${billId}`]);
      });
      out.posted.push(d.name);
    } catch (e) {
      out.skipped.push(`${d.name}: ${(e as Error).message}`);
    }
  }
  return out;
}

export async function pull(c: Db, svc: Actor, led: Ledger) {
  const open = await all(c, "select id, name, external_reference from disbursements where status = 'processing' and external_reference like $1", [`${led.prefix}:%`]);
  const statuses = await led.paidStatus(open.map((d) => d.external_reference.slice(led.prefix.length + 1)));
  const byBill = new Map(statuses.map((s) => [s.billId, s]));
  const out = { ledger: led.provider, paid: [] as string[], voided: [] as string[], still_open: 0, refused: [] as string[] };
  for (const d of open) {
    const s = byBill.get(d.external_reference.slice(led.prefix.length + 1));
    if (!s || s.status === "open") { out.still_open++; continue; }
    try {
      await asActor(c, svc, async () => {
        if (s.status === "paid") await c.query("update disbursements set status = 'paid', paid_date = coalesce($2::date, current_date) where id = $1", [d.id, s.paidDate ?? null]);
        else await c.query("update disbursements set status = 'voided', notes = concat_ws(E'\\n', notes, 'Voided in the ledger.') where id = $1", [d.id]);
      });
      (s.status === "paid" ? out.paid : out.voided).push(d.name);
    } catch (e) {
      // The payment gate or another rule refused the change: report it, leave the payment as it was.
      out.refused.push(`${d.name}: ${(e as Error).message}`);
    }
  }
  return out;
}
