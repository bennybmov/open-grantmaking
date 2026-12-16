// Sign-in for a deployed instance: Google and Microsoft through OpenID Connect, and a signed session cookie.
// Turn it on with AUTH_MODE=oidc and SESSION_SECRET, plus each provider's secrets:
//   Google:    CONNECTION_GOOGLE_CLIENT_ID, CONNECTION_GOOGLE_CLIENT_SECRET
//   Microsoft: CONNECTION_MICROSOFT_CLIENT_ID, CONNECTION_MICROSOFT_CLIENT_SECRET, CONNECTION_MICROSOFT_TENANT_ID (the funder's own tenant)
//   Okta:      CONNECTION_OKTA_CLIENT_ID, CONNECTION_OKTA_CLIENT_SECRET, CONNECTION_OKTA_DOMAIN (such as example.okta.com)
// These are the same providers the Sign-In sync utility reads directories from (utilities/src/ports/identity).
// APP_URL is the instance's public address, for the redirect back from the provider.
// Without AUTH_MODE=oidc the instance runs locally and people pick who to act as.
//
// The ID token comes straight from the provider's token endpoint over TLS with our client secret, so, as OpenID Connect
// allows, we check its issuer, audience, expiry and nonce rather than its signature.

export type ProviderKey = "google" | "microsoft_entra_id" | "okta";
const CONSUMER_TENANT = "9188040d-6c67-4c5b-b112-36a304b66dad"; // personal Microsoft accounts, whose email Microsoft verifies

export const oidcOn = () => process.env.AUTH_MODE === "oidc";

export function providers(): { key: ProviderKey; label: string }[] {
  const out: { key: ProviderKey; label: string }[] = [];
  if (process.env.CONNECTION_GOOGLE_CLIENT_ID && process.env.CONNECTION_GOOGLE_CLIENT_SECRET) out.push({ key: "google", label: "Google" });
  if (process.env.CONNECTION_MICROSOFT_CLIENT_ID && process.env.CONNECTION_MICROSOFT_CLIENT_SECRET) out.push({ key: "microsoft_entra_id", label: "Microsoft" });
  if (process.env.CONNECTION_OKTA_CLIENT_ID && process.env.CONNECTION_OKTA_CLIENT_SECRET && process.env.CONNECTION_OKTA_DOMAIN) out.push({ key: "okta", label: "Okta" });
  return out;
}

type Endpoints = { authorize: string; token: string; clientId: string; clientSecret: string; scope: string };
export function endpoints(p: ProviderKey): Endpoints {
  if (p === "google") return {
    authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token",
    clientId: process.env.CONNECTION_GOOGLE_CLIENT_ID!, clientSecret: process.env.CONNECTION_GOOGLE_CLIENT_SECRET!, scope: "openid email profile",
  };
  if (p === "okta") {
    const domain = oktaDomain();
    return { authorize: `https://${domain}/oauth2/v1/authorize`, token: `https://${domain}/oauth2/v1/token`,
      clientId: process.env.CONNECTION_OKTA_CLIENT_ID!, clientSecret: process.env.CONNECTION_OKTA_CLIENT_SECRET!, scope: "openid email profile" };
  }
  // "common" lets the funder's staff and outside people (reviewers, grantees with Microsoft accounts) use the same button.
  return {
    authorize: "https://login.microsoftonline.com/common/oauth2/v2.0/authorize", token: "https://login.microsoftonline.com/common/oauth2/v2.0/token",
    clientId: process.env.CONNECTION_MICROSOFT_CLIENT_ID!, clientSecret: process.env.CONNECTION_MICROSOFT_CLIENT_SECRET!, scope: "openid email profile",
  };
}

const oktaDomain = () => (process.env.CONNECTION_OKTA_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");

export function appUrl(fallback: string) {
  return (process.env.APP_URL || fallback).replace(/\/$/, "");
}

// ---- signing ----
const enc = new TextEncoder();
const b64url = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");

async function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) throw new Error("SESSION_SECRET must be set to at least 32 characters when AUTH_MODE=oidc");
  return crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function seal(data: object, maxAgeSeconds: number): Promise<string> {
  const body = b64url(enc.encode(JSON.stringify({ ...data, exp: Math.floor(Date.now() / 1000) + maxAgeSeconds })));
  const sig = b64url(await crypto.subtle.sign("HMAC", await key(), enc.encode(body)));
  return `${body}.${sig}`;
}

export async function unseal<T>(value: string | undefined): Promise<T | null> {
  if (!value) return null;
  const [body, sig] = value.split(".");
  if (!body || !sig) return null;
  const ok = await crypto.subtle.verify("HMAC", await key(), Buffer.from(sig, "base64url"), enc.encode(body));
  if (!ok) return null;
  try {
    const data = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    return data.exp > Date.now() / 1000 ? (data as T) : null;
  } catch { return null; }
}

export const randomToken = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
export async function pkceChallenge(verifier: string) {
  return b64url(await crypto.subtle.digest("SHA-256", enc.encode(verifier)));
}

// ---- the ID token ----
export type Identity = { provider: ProviderKey; subject: string; email: string | null; name: string | null };

export function readIdToken(p: ProviderKey, idToken: string, nonce: string): Identity {
  const parts = idToken.split(".");
  if (parts.length !== 3) throw new Error("The sign-in reply was not an ID token.");
  const c = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  const e = endpoints(p);
  if (c.aud !== e.clientId) throw new Error("The sign-in was meant for a different application.");
  if (!c.exp || c.exp < Date.now() / 1000 - 60) throw new Error("The sign-in has expired. Please try again.");
  if (c.nonce !== nonce) throw new Error("The sign-in could not be matched to this browser. Please try again.");
  if (p === "google") {
    if (c.iss !== "https://accounts.google.com" && c.iss !== "accounts.google.com") throw new Error("The sign-in came from the wrong issuer.");
    return { provider: p, subject: c.sub, email: c.email_verified ? String(c.email).toLowerCase() : null, name: c.name ?? null };
  }
  if (p === "okta") {
    if (c.iss !== `https://${oktaDomain()}`) throw new Error("The sign-in came from the wrong issuer.");
    return { provider: p, subject: c.sub, email: c.email_verified ? String(c.email).toLowerCase() : null, name: c.name ?? null };
  }
  if (!c.tid || c.iss !== `https://login.microsoftonline.com/${c.tid}/v2.0`) throw new Error("The sign-in came from the wrong issuer.");
  // Microsoft's stable ID is the object ID within its tenant. Its email claim is only trusted where it is verified:
  // personal accounts, and the funder's own tenant. Anyone else is matched by their stable ID, which a staff member links.
  const own = process.env.CONNECTION_MICROSOFT_TENANT_ID;
  const trusted = c.tid === CONSUMER_TENANT || (own && c.tid === own);
  const email = c.email || (c.tid === own ? c.preferred_username : null);
  return { provider: p, subject: `${c.tid}:${c.oid}`, email: trusted && email ? String(email).toLowerCase() : null, name: c.name ?? null };
}
