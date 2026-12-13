// Sign in for this local instance: pick the funder, then the person. Grouped by what each person does, so every surface
// is one click away. A deployed instance replaces this page with Google, Entra or Okta sign-in.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHead, ShellFooter, ShellHeader, ShellMain } from "@/components/design-system";
import { DEFAULT_FUNDER, FUNDERS, type FunderKey, rows } from "@/lib/db";

async function signIn(form: FormData) {
  "use server";
  const funder = String(form.get("funder")) as FunderKey;
  const jar = await cookies();
  jar.set("funder", funder, { httpOnly: true, sameSite: "lax", path: "/" });
  const user = form.get("user");
  if (user) { jar.set("user", String(user), { httpOnly: true, sameSite: "lax", path: "/" }); redirect("/"); }
  jar.delete("user");
  redirect(`/signin?funder=${funder}`);
}

const GROUPS: [string, string[]][] = [["Staff", ["admin", "program_staff", "grants_operations", "finance"]], ["Board and approvers", ["approver"]],
  ["Reviewers", ["reviewer"]], ["Advisors", ["advisor"]], ["Applicants and grantees", ["grantee"]]];

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  const funder = (sp.funder && sp.funder in FUNDERS ? sp.funder : (await cookies()).get("funder")?.value ?? DEFAULT_FUNDER) as FunderKey;
  const people = await rows(funder,
    `select u.id, u.name, coalesce(cs.title, '') as title, coalesce(cs.employer, '') as employer,
            array_agg(distinct a.access_role) as roles,
            string_agg(distinct coalesce(e.grant_code, ap.name, sa.name), ', ') as scope
     from users u left join contact_summary cs on cs.id = u.contact_id
     join user_access_roles a on a.user_id = u.id and (a.end_date is null or a.end_date >= current_date)
     left join engagements e on e.id = a.engagement_id left join application_programs ap on ap.id = a.application_program_id
     left join strategic_areas sa on sa.id = a.strategic_area_id
     where u.kind = 'person' and u.status = 'active' group by u.id, cs.title, cs.employer order by u.name`);
  return (
    <>
    <ShellHeader org="Open Grantmaking" app="Sign in" link={Link} />
    <ShellMain>
      <PageHead title="Sign in" caption="Local instance" />
      <form action={signIn} className="inline-form" style={{ marginBottom: 32 }}>
        <div className="govuk-form-group">
          <label className="govuk-label" htmlFor="funder">Funder</label>
          <select className="govuk-select" id="funder" name="funder" defaultValue={funder}>
            {Object.entries(FUNDERS).map(([k, f]) => <option key={k} value={k}>{f.name}</option>)}
          </select>
        </div>
        <button className="govuk-button govuk-button--secondary" type="submit">Show people</button>
      </form>
      <form action={signIn}>
        <input type="hidden" name="funder" value={funder} />
        {GROUPS.map(([label, roles]) => {
          const group = people.filter((p) => p.roles.some((r: string) => roles.includes(r)) && !GROUPS.slice(0, GROUPS.findIndex((g) => g[0] === label)).some(([, rs]) => p.roles.some((r: string) => rs.includes(r))));
          if (!group.length) return null;
          return (
            <section key={label} className="section">
              <h2 className="cds-block__title">{label}</h2>
              <div className="signin-list">
                {group.map((p) => (
                  <button key={p.id} name="user" value={p.id} type="submit" aria-label={`Sign in as ${p.name}`}>
                    <strong>{p.name}</strong>
                    <small>{[p.title, p.employer].filter(Boolean).join(", ")}</small>
                    {p.scope && <small>{p.scope}</small>}
                  </button>
                ))}
              </div>
            </section>
          );
        })}
      </form>
    </ShellMain>
    <ShellFooter left="Open Grantmaking" right="A deployed instance signs in with Google, Microsoft or Okta" />
    </>
  );
}
