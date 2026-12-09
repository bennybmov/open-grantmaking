// Add an organization: from its IRS record by EIN (the profile utility fills the rest), or by hand.
import { redirect } from "next/navigation";
import { Notice, PageHead, Section, Submit } from "@/components/ui";
import { asUser } from "@/lib/db";
import { requireSurface } from "@/lib/session";
import { runUtility } from "@/lib/utilities";
import { lists, words } from "@/lib/words";
import { text } from "../../admin/_lib/act";

export default async function NewOrganization({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const s = await requireSurface("staff");
  const sp = await searchParams, f = s.funder, w = await words(f);
  const types = await lists(f, "organizations.type");

  async function byEin(form: FormData) {
    "use server";
    const me = await requireSurface("staff");
    let to = "", error = "";
    try {
      const r = await runUtility(me.funder, ["profiles", "add", "--ein", String(text(form, "ein")), "--as", String(me.user.email)]);
      to = `/staff/organizations/${r.orgId}?done=${encodeURIComponent(r.created ? `Added with ${r.filings} filings. ${r.proposed.length} profile changes wait in Findings.` : "Already here; profile refreshed.")}`;
    } catch (e) { error = e instanceof Error ? e.message : String(e); }
    redirect(to || `/staff/organizations/new?error=${encodeURIComponent(error)}`);
  }
  async function manual(form: FormData) {
    "use server";
    const me = await requireSurface("staff");
    let id = "", error = "";
    try {
      id = await asUser(me.funder, me.user, async (c) => (await c.query(
        "insert into organizations (name, legal_name, type, website, city, state_or_region, country) values ($1, $1, $2, $3, $4, $5, $6) returning id",
        [text(form, "name"), text(form, "type"), text(form, "website"), text(form, "city"), text(form, "state"), text(form, "country")])).rows[0].id);
    } catch (e) { error = e instanceof Error ? e.message : String(e); }
    redirect(id ? `/staff/organizations/${id}?done=Added.` : `/staff/organizations/new?error=${encodeURIComponent(error)}`);
  }

  return (
    <>
      <PageHead title={`Add ${w.organization.one.toLowerCase()}`} />
      <Notice sp={sp} />
      <div className="grid-even">
        <Section title="From the IRS record">
          <form action={byEin}>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="ein">EIN</label>
              <input className="govuk-input govuk-input--width-10" id="ein" name="ein" placeholder="12-3456789" pattern="\d{2}-?\d{7}" required /></div>
            <Submit>Add from IRS record</Submit>
          </form>
        </Section>
        <Section title="By hand">
          <form action={manual}>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="name">Name</label><input className="govuk-input" id="name" name="name" required /></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="type">Type</label>
              <select className="govuk-select" id="type" name="type">{(types["organizations.type"] ?? []).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="website">Website</label><input className="govuk-input" id="website" name="website" /></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="city">City</label><input className="govuk-input" id="city" name="city" /></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="state">State or region</label><input className="govuk-input govuk-input--width-10" id="state" name="state" /></div>
            <div className="govuk-form-group"><label className="govuk-label" htmlFor="country">Country code</label><input className="govuk-input govuk-input--width-3" id="country" name="country" defaultValue="US" maxLength={2} /></div>
            <Submit secondary>Add</Submit>
          </form>
        </Section>
      </div>
    </>
  );
}
