// Payments: what is held by a report, what is due in the next 30 days, what is scheduled later, and what was paid recently.
import { A, Notice, PageHead, Section, Table, Tag, Tiles } from "@/components/ui";
import { rows } from "@/lib/db";
import { day, money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";
import { PaymentActions } from "../grants/_components/row-actions";

export default async function Payments({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams;
  const f = s.funder, w = await words(f);
  const all = await rows(f,
    `select d.*, x.status as status_value from disbursement_facts d join disbursements x on x.id = d.id
     where x.type <> 'repayment' order by coalesce(d.paid_date, d.scheduled_date)`);
  const open = all.filter((p) => !["paid", "canceled", "voided", "failed", "returned"].includes(p.status_value));
  const gated = open.filter((p) => p.waiting_on_reports);
  const soon = open.filter((p) => !p.waiting_on_reports && p.scheduled_date && p.scheduled_date <= addDays(30));
  const later = open.filter((p) => !p.waiting_on_reports && (!p.scheduled_date || p.scheduled_date > addDays(30)));
  const paid = all.filter((p) => p.status_value === "paid" && p.paid_date && p.paid_date >= addDays(-90)).reverse();
  const problems = all.filter((p) => ["returned", "failed"].includes(p.status_value));
  const sum = (xs: any[]) => xs.reduce((a, b) => a + (b.currency === "USD" || !b.currency ? b.amount : b.amount), 0);

  const table = (xs: any[], empty: string, gate = false) => (
    <Table head={[w.engagement.one, w.disbursement.one, "Payee", "Amount", gate ? "Waiting on" : "Scheduled", "Status", ""]} numeric={[3]} empty={empty}
      rows={xs.map((p) => [<A key="g" href={`/staff/grants/${p.grant_code}`}>{p.grant_code}</A>, <span key="n">{p.name}<br /><span className="muted">{p.type}</span></span>,
        p.payee ?? "", money(p.amount), gate ? p.waiting_on_reports : day(p.scheduled_date),
        <Tag key="s" value={p.status_value} label={p.status} />, <PaymentActions key="a" id={p.id} status={p.status_value} back="/staff/payments" />])} />
  );

  return (
    <>
      <PageHead title={w.disbursement.many} />
      <Notice sp={sp} />
      <Tiles items={[
        { label: "Due in 30 days", value: money(sum(soon)), tone: soon.length ? "watch" : undefined },
        { label: "Held by a report", value: money(sum(gated)), tone: gated.length ? "alert" : undefined },
        { label: "Scheduled later", value: money(sum(later)) },
        { label: "Paid in the last 90 days", value: money(sum(paid)), tone: "ok" },
      ]} />
      {problems.length > 0 && <Section title="Returned or failed">{table(problems, "")}</Section>}
      <Section title="Due in the next 30 days">{table(soon, "Nothing due.")}</Section>
      <Section title="Held until a report is accepted">{table(gated, "Nothing held.", true)}</Section>
      <Section title="Scheduled later">{table(later, "Nothing scheduled.")}</Section>
      <Section title="Paid in the last 90 days">
        <Table head={[w.engagement.one, w.disbursement.one, "Payee", "Amount", "Paid", "Method"]} numeric={[3]} empty="Nothing paid recently."
          rows={paid.map((p) => [<A key="g" href={`/staff/grants/${p.grant_code}`}>{p.grant_code}</A>, p.name, p.payee ?? "", money(p.amount), day(p.paid_date), p.method ?? ""])} />
      </Section>
    </>
  );
}

function addDays(n: number) {
  const d = new Date(); d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
