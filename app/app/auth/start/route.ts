// Starts a sign-in: remembers the funder, a state and nonce, and a PKCE verifier in a short signed cookie, then sends the
// person to their provider.
import { NextResponse, type NextRequest } from "next/server";
import { appUrl, endpoints, oidcOn, pkceChallenge, providers, randomToken, seal, type ProviderKey } from "@/lib/auth";
import { DEFAULT_FUNDER, FUNDERS } from "@/lib/db";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const p = sp.get("provider") as ProviderKey;
  if (!oidcOn() || !providers().some((x) => x.key === p)) return NextResponse.redirect(new URL("/signin", req.url));
  const f = sp.get("funder");
  const funder = f && f in FUNDERS ? f : DEFAULT_FUNDER;
  const next = sp.get("next")?.startsWith("/") && !sp.get("next")!.startsWith("//") ? sp.get("next")! : "/";
  const state = randomToken(), nonce = randomToken(), verifier = randomToken();
  const e = endpoints(p);
  const url = new URL(e.authorize);
  url.search = new URLSearchParams({
    client_id: e.clientId, redirect_uri: `${appUrl(req.nextUrl.origin)}/auth/callback`, response_type: "code", scope: e.scope,
    state, nonce, code_challenge: await pkceChallenge(verifier), code_challenge_method: "S256", prompt: "select_account",
  }).toString();
  const res = NextResponse.redirect(url);
  res.cookies.set("oidc", await seal({ p, funder, state, nonce, verifier, next }, 600),
    { httpOnly: true, secure: true, sameSite: "lax", path: "/auth", maxAge: 600 });
  return res;
}
