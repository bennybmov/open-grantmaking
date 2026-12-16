// The shared password for a demo instance. Only reachable when SITE_PASSWORD is set.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import Link from "next/link";
import { PageHead, ShellFooter, ShellHeader, ShellMain } from "@/components/design-system";
import { GATE_COOKIE, gateToken } from "@/lib/site-gate";

const safeNext = (n: unknown) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") ? n : "/signin");

async function enter(form: FormData) {
  "use server";
  const password = process.env.SITE_PASSWORD;
  const next = safeNext(form.get("next"));
  if (!password) redirect(next);
  if (String(form.get("password") ?? "") !== password) redirect(`/gate?wrong=1&next=${encodeURIComponent(next)}`);
  (await cookies()).set(GATE_COOKIE, await gateToken(password), { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  redirect(next);
}

export default async function Gate({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  if (!process.env.SITE_PASSWORD) redirect("/signin");
  return (
    <>
    <ShellHeader org="Open Grantmaking" app="Demo" link={Link} />
    <ShellMain>
      <PageHead title="Enter the demo password" />
      <form action={enter}>
        <input type="hidden" name="next" value={safeNext(sp.next)} />
        <div className={`govuk-form-group${sp.wrong ? " govuk-form-group--error" : ""}`}>
          <label className="govuk-label" htmlFor="password">Password</label>
          {sp.wrong && <p className="govuk-error-message">That password is not right</p>}
          <input className="govuk-input govuk-input--width-20" id="password" name="password" type="password" autoComplete="current-password" autoFocus />
        </div>
        <button className="govuk-button" type="submit">Continue</button>
      </form>
    </ShellMain>
    <ShellFooter left="Open Grantmaking" right="Sample data only" />
    </>
  );
}
