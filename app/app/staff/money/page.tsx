// Money: where it comes from, how it is budgeted by strategic area and year, and what is committed and paid against it.
import { PageHead, Section, Table, Tag, Tiles } from "@/components/ui";
import { row, rows } from "@/lib/db";
import { money } from "@/lib/format";
import { requireSurface } from "@/lib/session";
import { words } from "@/lib/words";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// A bar showing committed and paid as shares of the budget.
function Bar({ budget, committed, paid }: { budget: number; committed: number; paid: number }) {
  const pct = (n: number) => `${Math.min(100, budget ? (n / budget) * 100 : 0)}%`;
  return (
    <div style={{ position: "relative", height: 12, background: "var(--surface)", borderRadius: 6, minWidth: 140 }} title={`${money(committed)} committed, ${money(paid)} paid of ${money(budget)}`}>
      <div style={{ position: "absolute", inset: 0, width: pct(committed), background: "var(--brand-tint)", border: "1px solid var(--brand)", borderRadius: 6 }} />
      <div style={{ position: "absolute", inset: 0, width: pct(paid), background: "var(--brand)", borderRadius: 6 }} />
    </div>
  );
}

export default async function Money() {
  const s = await requireSurface("staff");
  const f = s.funder, w = await words(f);
  const fy = await row(f, `select coalesce((setting_value('fiscal_year_start_month') #>> '{}')::int, 1) as start_month, setting_value('base_currency') #>> '{}' as currency,
                                  fiscal_year(current_date) as current_fy`);
  const [sources, budgets, bases] = await Promise.all([
    rows(f, "select * from funding_source_summary order by name"),
    rows(f, "select * from budget_summary order by fiscal_year desc, strategic_area, name"),
    rows(f, "select basis, fiscal_year, sum(amount) as amount from budget_allocation_facts group by 1, 2 order by 2 desc, 1"),
  ]);
  const thisYear = budgets.filter((b) => b.fiscal_year === fy.current_fy);
  const sum = (xs: any[], k: string) => xs.reduce((t, x) => t + Number(x[k] ?? 0), 0);
  const years = [...new Set(budgets.map((b) => b.fiscal_year))];
  return (
    <>
      <PageHead title="Money" caption={`Fiscal year starts in ${MONTHS[fy.start_month - 1]} · amounts in ${fy.currency}`} />
      <Tiles items={[
        { label: `FY${fy.current_fy} budgeted`, value: money(sum(thisYear, "budget_amount")) },
        { label: `FY${fy.current_fy} committed`, value: money(sum(thisYear, "committed_amount")), tone: "ok" },
        { label: `FY${fy.current_fy} remaining`, value: money(sum(thisYear, "remaining_amount")) },
        { label: `FY${fy.current_fy} paid`, value: money(sum(thisYear, "paid_amount")) },
        { label: `FY${fy.current_fy} scheduled`, value: money(sum(thisYear, "scheduled_amount")), tone: "watch" },
      ]} />
      <Section title="Funding sources">
        <Table head={["Source", "Type", "Status", "From", "Amount", "Budgeted", "Committed", "Paid"]} numeric={[4, 5, 6, 7]} empty="No funding sources."
          rows={sources.map((x) => [x.name, x.type, <Tag key="s" label={x.status} tone={x.status === "Available" ? "green" : "grey"} />, x.provider ?? x.holding_entity,
            money(x.amount), money(x.budgeted_amount), money(x.committed_amount), money(x.paid_amount)])} />
      </Section>
      {years.map((y) => {
        const list = budgets.filter((b) => b.fiscal_year === y);
        return (
          <Section key={y} title={`Budgets, FY${y}`}>
            <Table head={["Budget", w.strategic_area.one, "Funding source", "Budget", "Committed", "Pipeline", "Remaining", "Paid", "Scheduled", ""]} numeric={[3, 4, 5, 6, 7, 8]}
              rows={[...list.map((b) => [b.name, b.strategic_area, b.funding_source ?? "", money(b.budget_amount), money(b.committed_amount), money(b.pipeline_amount),
                money(b.remaining_amount), money(b.paid_amount), money(b.scheduled_amount), <Bar key="b" budget={b.budget_amount} committed={b.committed_amount} paid={b.paid_amount} />]),
                [<strong key="t">Total</strong>, "", "", money(sum(list, "budget_amount")), money(sum(list, "committed_amount")), money(sum(list, "pipeline_amount")),
                  money(sum(list, "remaining_amount")), money(sum(list, "paid_amount")), money(sum(list, "scheduled_amount")), ""]]} />
          </Section>
        );
      })}
      <Section title="Commitment and payment basis by year">
        <Table head={["Fiscal year", "Basis", "Amount"]} numeric={[2]} empty="No allocations."
          rows={bases.map((b) => [`FY${b.fiscal_year}`, b.basis, money(b.amount)])} />
      </Section>
    </>
  );
}
