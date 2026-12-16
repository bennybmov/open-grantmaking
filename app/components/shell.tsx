// The frame every surface shares, drawn with the design system's shell: the funder and surface, the surface's navigation,
// who is signed in, and a switch between surfaces for people who use more than one.
import Link from "next/link";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { ShellFooter, ShellHeader, ShellMain } from "@/components/design-system";
import { type Session, type Surface, SURFACE_HOME, SURFACE_LABEL, surfacesFor } from "@/lib/session";
import { words } from "@/lib/words";
import { oidcOn } from "@/lib/auth";

export async function Shell({ session, surface, children }: { session: Session; surface: Surface; children: ReactNode }) {
  const w = await words(session.funder);
  const path = (await headers()).get("x-path") ?? "";
  const NAV: Record<Surface, [string, string][]> = {
    staff: [["Dashboard", "/staff"], [w.engagement.many, "/staff/grants"], [w.organization.many, "/staff/organizations"], [w.contact.many, "/staff/people"],
            ["Strategy", "/staff/strategy"], ["Money", "/staff/money"], [w.disbursement.many, "/staff/payments"], [w.report.many, "/staff/reports"],
            [w.finding.many, "/staff/findings"], ...(session.user?.roles.includes("admin") ? [["Admin", "/staff/admin"] as [string, string]] : [])],
    decide: [["Decisions", "/decide"]],
    review: [["My reviews", "/review"]],
    advise: [[`${w.engagement.many} I support`, "/advise"]],
    portal: [["Home", "/portal"], ["Apply", "/portal/apply"]],
  };
  const home = SURFACE_HOME[surface];
  const nav = NAV[surface].map(([label, href]) => ({ label, href, current: href === home ? path === href : path === href || path.startsWith(href + "/") }));
  const surfaces = session.user ? surfacesFor(session.user.roles) : [];
  return (
    <>
      <ShellHeader org={session.funderName} app={SURFACE_LABEL[surface]} homeHref={home} nav={nav} link={Link}
        tools={surfaces.length > 1 ? (
          <nav className="app-surfaces" aria-label="Surfaces">
            {surfaces.map((s) => <Link key={s} href={SURFACE_HOME[s]} aria-current={s === surface ? "page" : undefined}>{SURFACE_LABEL[s]}</Link>)}
          </nav>) : undefined}
        user={session.user ? { name: session.user.name, extra: oidcOn() ? <a className="app-switch" href="/auth/signout">Sign out</a> : <Link className="app-switch" href="/signin">Switch</Link> } : undefined} />
      <ShellMain>{children}</ShellMain>
      <ShellFooter left="Open Grantmaking" right={session.funderName} />
    </>
  );
}
