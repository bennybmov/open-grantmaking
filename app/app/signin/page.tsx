// Sign in. Deployed (AUTH_MODE=oidc): a button per configured provider, Google, Microsoft or Okta, and a funder picker when
// the instance serves more than one. Local: one list of sample people per funder, each with their user type.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHead, ShellFooter, ShellHeader, ShellMain } from "@/components/design-system";
import { DEFAULT_FUNDER, FUNDERS, type FunderKey, rows } from "@/lib/db";
import { oidcOn, providers } from "@/lib/auth";

async function signIn(form: FormData) {
  "use server";
  if (oidcOn()) redirect("/signin");
  const picked = String(form.get("funder"));
  const funder = (picked in FUNDERS ? picked : DEFAULT_FUNDER) as FunderKey;
  const jar = await cookies();
  jar.set("funder", funder, { httpOnly: true, sameSite: "lax", path: "/" });
  const user = form.get("user");
  if (user) { jar.set("user", String(user), { httpOnly: true, sameSite: "lax", path: "/" }); redirect("/"); }
  redirect("/signin");
}

// User types are the access roles in the data model (the access_role code set); the face is the person's main one.
const ROLE_ORDER = ["admin", "program_staff", "grants_operations", "finance", "approver", "reviewer", "advisor", "grantee"];
const FACE: Record<string, string> = { admin: "😎", program_staff: "🙂", grants_operations: "🤓", finance: "🧐",
  approver: "🧑‍⚖️", reviewer: "🤔", advisor: "🧓", grantee: "😊" };

export default async function SignIn({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  // A funder remembered from an earlier setup (the sample funders, say) may no longer be served: fall back to the default.
  const remembered = (await cookies()).get("funder")?.value;
  const funder = (sp.funder && sp.funder in FUNDERS ? sp.funder : remembered && remembered in FUNDERS ? remembered : DEFAULT_FUNDER) as FunderKey;
  if (oidcOn()) {
    const list = providers(), many = Object.keys(FUNDERS).length > 1, f = funder in FUNDERS ? funder : DEFAULT_FUNDER;
    const next = sp.next?.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/";
    return (
      <>
      <ShellHeader org={many ? "Open Grantmaking" : FUNDERS[f].name} app="Sign in" link={Link} />
      <ShellMain>
        <PageHead title="Sign in" caption={process.env.INSTANCE_LABEL ?? (many ? undefined : FUNDERS[f].name)} />
        {sp.error && <div className="govuk-error-summary" role="alert"><p className="govuk-body">{sp.error}</p></div>}
        {!list.length && <p className="govuk-body">No sign-in provider is set up yet. Set the CONNECTION_GOOGLE_*, CONNECTION_MICROSOFT_* or CONNECTION_OKTA_* secrets.</p>}
        <form action="/auth/start" method="get">
          <input type="hidden" name="next" value={next} />
          {many && (
            <div className="govuk-form-group">
              <label className="govuk-label" htmlFor="funder">Funder</label>
              <select className="govuk-select" id="funder" name="funder" defaultValue={f}>
                {Object.entries(FUNDERS).map(([k, x]) => <option key={k} value={k}>{x.name}</option>)}
              </select>
            </div>
          )}
          {!many && <input type="hidden" name="funder" value={f} />}
          <div className="govuk-button-group">
            {list.map((p) => <button key={p.key} className="govuk-button" type="submit" name="provider" value={p.key}>Sign in with {p.label}</button>)}
          </div>
        </form>
      </ShellMain>
      <ShellFooter left="Open Grantmaking" right="Access comes from the roles your funder gives you" />
      </>
    );
  }
  const lists = await Promise.all(Object.entries(FUNDERS).map(async ([key, f]) => ({ key, name: f.name, people: await rows(key,
    `select u.id, u.name, concat_ws(', ', nullif(cs.title, ''), nullif(cs.employer, '')) as detail,
            array_agg(distinct a.access_role) as roles, string_agg(distinct r.label, ' · ') as types
     from users u left join contact_summary cs on cs.id = u.contact_id
     join user_access_roles a on a.user_id = u.id and (a.end_date is null or a.end_date >= current_date)
     join access_role r on r.key = a.access_role
     where u.kind = 'person' and u.status in ('active', 'invited') group by u.id, cs.title, cs.employer`) })));
  const rank = (roles: string[]) => Math.min(...roles.map((r) => ROLE_ORDER.indexOf(r)).filter((i) => i >= 0));
  return (
    <>
    <ShellHeader org="Open Grantmaking" app="Sign in" link={Link} />
    <ShellMain>
      <PageHead title="Pick a person to sign in as" caption={process.env.INSTANCE_LABEL ?? "Sample instance"} />
      {lists.map((l) => (
        <section key={l.key} className="section">
          <h2 className="cds-block__title">{l.name}</h2>
          <form action={signIn}>
            <input type="hidden" name="funder" value={l.key} />
            <ul className="signin-people">
              {[...l.people].sort((a, b) => rank(a.roles) - rank(b.roles) || a.name.localeCompare(b.name)).map((p) => (
                <li key={p.id}>
                  <button name="user" value={p.id} type="submit" aria-label={`Sign in as ${p.name}`}>
                    <span className="signin-people__face" aria-hidden="true">{FACE[ROLE_ORDER[rank(p.roles)]] ?? "🙂"}</span>
                    <strong>{p.name}</strong>
                    <span className="signin-people__type">{p.types}</span>
                    <small>{p.detail}</small>
                  </button>
                </li>
              ))}
            </ul>
          </form>
        </section>
      ))}
    </ShellMain>
    <ShellFooter left="Open Grantmaking" right="A deployed instance signs in with Google, Microsoft or Okta" />
    </>
  );
}
