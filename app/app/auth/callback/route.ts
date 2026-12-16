// Finishes a sign-in: checks the state, trades the code for an ID token, finds the User and starts a session.
// The User is found by the provider's stable ID, or on first sign-in by a verified email on their Contact, the same way the
// Sign-In utility's resolveSignIn does. Access still comes only from the User's access roles.
import { NextResponse, type NextRequest } from "next/server";
import { appUrl, endpoints, oidcOn, readIdToken, seal, unseal, type ProviderKey } from "@/lib/auth";
import { asUser, FUNDERS, row } from "@/lib/db";

type Pending = { p: ProviderKey; funder: string; state: string; nonce: string; verifier: string; next: string };
const fail = (req: NextRequest, message: string) => {
  const res = NextResponse.redirect(new URL(`/signin?error=${encodeURIComponent(message)}`, req.url));
  res.cookies.delete({ name: "oidc", path: "/auth" });
  return res;
};

export async function GET(req: NextRequest) {
  if (!oidcOn()) return NextResponse.redirect(new URL("/signin", req.url));
  const sp = req.nextUrl.searchParams;
  const pending = await unseal<Pending>(req.cookies.get("oidc")?.value);
  if (sp.get("error")) return fail(req, "The sign-in was cancelled.");
  if (!pending || !sp.get("code") || sp.get("state") !== pending.state || !(pending.funder in FUNDERS)) return fail(req, "That sign-in link has expired. Please try again.");

  const e = endpoints(pending.p);
  const token = await fetch(e.token, {
    method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({ grant_type: "authorization_code", code: sp.get("code")!, redirect_uri: `${appUrl(req.nextUrl.origin)}/auth/callback`,
      client_id: e.clientId, client_secret: e.clientSecret, code_verifier: pending.verifier }),
  });
  const body = await token.json().catch(() => ({}));
  if (!token.ok || !body.id_token) { console.error("sign-in token exchange failed", token.status, body.error); return fail(req, "The provider did not complete the sign-in. Please try again."); }

  let who;
  try { who = readIdToken(pending.p, body.id_token, pending.nonce); } catch (err) { return fail(req, (err as Error).message); }

  const subject = `${who.provider}|${who.subject}`;
  const user = await row<{ id: string; name: string; sign_in_subject: string | null; status: string }>(pending.funder,
    `select u.id, u.name, u.sign_in_subject, u.status from users u left join contacts ct on ct.id = u.contact_id
     where u.status in ('active', 'invited') and u.kind = 'person'
       and (u.sign_in_subject = $1 or ($2::text is not null and lower(ct.email) = lower($2) and (u.identity_provider = $3 or u.identity_provider is null)))
     order by (u.sign_in_subject = $1) desc limit 1`, [subject, who.email, who.provider]);
  if (!user) {
    const as = who.email ? ` as ${who.email}` : "";
    return fail(req, `You signed in${as}, but ${FUNDERS[pending.funder].name} hasn't given that account access yet. Ask them to invite you.`);
  }

  await asUser(pending.funder, user, (c) => c.query(
    `update users set sign_in_subject = $2, identity_provider = $3, last_sign_in_date = current_date,
       status = case when status = 'invited' then 'active' else status end where id = $1`, [user.id, subject, who.provider]));

  const res = NextResponse.redirect(new URL(pending.next || "/", req.url));
  res.cookies.delete({ name: "oidc", path: "/auth" });
  res.cookies.set("session", await seal({ f: pending.funder, u: user.id }, 60 * 60 * 12),
    { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
  return res;
}
