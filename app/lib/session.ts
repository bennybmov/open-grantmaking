// Who is signed in, for which funder, and which surfaces they may use. Run locally, people pick a User (the "act as" page).
// With AUTH_MODE=oidc, people sign in with Google, Microsoft or Okta (lib/auth.ts, app/auth/*) and a signed session
// cookie names their funder and User; the act-as cookies are ignored. Either way, access comes only from the User's access roles.
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { DEFAULT_FUNDER, FUNDERS, type FunderKey, row, rows } from "./db";
import { oidcOn, unseal } from "./auth";

export type Scope = { access_role: string; strategic_area_id: string | null; application_program_id: string | null; engagement_id: string | null };
export type User = { id: string; name: string; contactId: string | null; email: string | null; roles: string[]; scopes: Scope[] };
export type Session = { funder: FunderKey; funderName: string; user: User | null };
export type Surface = "staff" | "portal" | "review" | "decide" | "advise";

const STAFF = ["admin", "program_staff", "grants_operations", "finance"];

export function surfacesFor(roles: string[]): Surface[] {
  const s: Surface[] = [];
  if (roles.some((r) => STAFF.includes(r))) s.push("staff");
  if (roles.includes("approver")) s.push("decide");
  if (roles.includes("reviewer")) s.push("review");
  if (roles.includes("advisor")) s.push("advise");
  if (roles.includes("grantee")) s.push("portal");
  return s;
}

export const SURFACE_HOME: Record<Surface, string> = { staff: "/staff", decide: "/decide", review: "/review", advise: "/advise", portal: "/portal" };
export const SURFACE_LABEL: Record<Surface, string> = { staff: "Workspace", decide: "Decisions", review: "Reviews", advise: "Advisor", portal: "Portal" };

export async function getSession(): Promise<Session> {
  const jar = await cookies();
  let f = jar.get("funder")?.value, uid = jar.get("user")?.value;
  if (oidcOn()) {
    const s = await unseal<{ f: string; u: string }>(jar.get("session")?.value);
    f = s?.f; uid = s?.u;
  }
  const funder: FunderKey = f && f in FUNDERS ? (f as FunderKey) : DEFAULT_FUNDER;
  let user: User | null = null;
  if (uid && /^[0-9a-f-]{36}$/.test(uid)) {
    const u = await row(funder,
      `select u.id, u.name, u.contact_id, c.email from users u left join contacts c on c.id = u.contact_id
       where u.id = $1 and u.status in ('active', 'invited') and u.kind = 'person'`, [uid]);
    if (u) {
      const scopes = await rows<Scope>(funder,
        `select access_role, strategic_area_id, application_program_id, engagement_id from user_access_roles
         where user_id = $1 and (end_date is null or end_date >= current_date)`, [uid]);
      user = { id: u.id, name: u.name, contactId: u.contact_id, email: u.email, roles: [...new Set(scopes.map((s) => s.access_role))], scopes };
    }
  }
  return { funder, funderName: FUNDERS[funder].name, user };
}

// Every page calls this with its surface. No User, or no access to the surface, sends the person to sign in.
export async function requireSurface(surface: Surface): Promise<Session & { user: User }> {
  const s = await getSession();
  if (!s.user) redirect("/signin");
  if (!surfacesFor(s.user.roles).includes(surface)) redirect("/");
  return s as Session & { user: User };
}

// Engagements a portal, reviewer or advisor user may see: their scoped grants, and for applicants and grantees the grants
// where they hold a grantee-side role.
export function scopedEngagementIds(user: User, role: string): string[] {
  return user.scopes.filter((s) => s.access_role === role && s.engagement_id).map((s) => s.engagement_id!) as string[];
}
