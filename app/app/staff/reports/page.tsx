// Reports: overdue, received and waiting for review, due in the next 60 days, and accepted recently.
import { A, Notice, PageHead, Section, Table, Tag, Tiles } from "@/components/ui";
import { rows } from "@/lib/db";
import { day } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";
import { ReportActions } from "../grants/_components/row-actions";

export default async function Reports({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams;
  const f = s.funder, w = await words(f);
  const all = await rows(f,
    `select t.*, r.status as status_value from report_tracker t join reports r on r.id = t.id order by t.due_date`);
  const soonDate = new Date(Date.now() + 60 * 86_400_000).toISOString().slice(0, 10);
  const recent = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
  const overdue = all.filter((r) => r.days_overdue > 0).sort((a, b) => b.days_overdue - a.days_overdue);
  const received = all.filter((r) => r.status_value === "received");
  const changes = all.filter((r) => r.status_value === "changes_requested" && !(r.days_overdue > 0));
  const soon = all.filter((r) => r.status_value === "upcoming" && !(r.days_overdue > 0) && r.due_date <= soonDate);
  const accepted = all.filter((r) => r.status_value === "accepted" && (r.accepted_date ?? r.due_date) >= recent).reverse();

  const table = (xs: any[], empty: string) => (
    <Table head={[w.engagement.one, w.organization.one, w.report.one, "Period", "Due", "Status", ""]} empty={empty}
      rows={xs.map((r) => [<A key="g" href={`/staff/grants/${r.grant_code}#reports`}>{r.grant_code}</A>, r.recipient,
        <span key="n">{r.type}{r.releases_payment ? <><br /><span className="muted">{`Releases ${r.releases_payment}`}</span></> : null}</span>,
        r.period_start_date ? `${day(r.period_start_date)} to ${day(r.period_end_date)}` : "", day(r.due_date),
        r.days_overdue > 0 ? <Tag key="s" value="overdue" label={`${r.days_overdue} days overdue`} /> : <Tag key="s" value={r.status_value} label={r.status} />,
        <ReportActions key="a" id={r.id} status={r.status_value} back="/staff/reports" />])} />
  );

  return (
    <>
      <PageHead title={w.report.many} />
      <Notice sp={sp} />
      <Tiles items={[
        { label: "Overdue", value: overdue.length, tone: overdue.length ? "alert" : undefined },
        { label: "Waiting for review", value: received.length, tone: received.length ? "watch" : undefined },
        { label: "Due in 60 days", value: soon.length },
        { label: "Accepted in 90 days", value: accepted.length, tone: "ok" },
      ]} />
      <Section title="Overdue">{table(overdue, "Nothing overdue.")}</Section>
      <Section title="Received, waiting for review">{table(received, "Nothing waiting.")}</Section>
      {changes.length > 0 && <Section title="Changes requested">{table(changes, "")}</Section>}
      <Section title="Due in the next 60 days">{table(soon, "Nothing due soon.")}</Section>
      <Section title="Accepted recently">
        <Table head={[w.engagement.one, w.organization.one, w.report.one, "Accepted", "Submitted by"]} empty="Nothing accepted recently."
          rows={accepted.map((r) => [<A key="g" href={`/staff/grants/${r.grant_code}#reports`}>{r.grant_code}</A>, r.recipient, r.type, day(r.accepted_date), r.submitted_by ?? ""])} />
      </Section>
    </>
  );
}
