// Okta Users API: /api/v1/users, paginated through the Link header. Okta uses an SSWS API token, not a bearer token.
// GET https://{domain}/api/v1/users?limit=200
import { type Connection, fixture, secret } from "../connection.ts";
import type { Directory, DirectoryUser } from "./types.ts";

const ACTIVE = new Set(["ACTIVE", "PROVISIONED", "STAGED", "RECOVERY", "PASSWORD_EXPIRED", "LOCKED_OUT"]);

export function okta(conn: Connection): Directory {
  return {
    provider: "okta",
    async list() {
      const recorded = fixture<any[]>("okta-users.json");
      const users: any[] = recorded ? [...recorded] : [];
      if (!recorded) {
        if (!conn.settings.domain) throw new Error("The Okta connection needs settings.domain, such as example.okta.com");
        let url: string | null = `https://${conn.settings.domain}/api/v1/users?limit=200`;
        while (url) {
          const res: Response = await fetch(url, { headers: { authorization: `SSWS ${secret(conn, "token")}`, accept: "application/json" }, signal: AbortSignal.timeout(60_000) });
          if (!res.ok) throw new Error(`Okta answered ${res.status}`);
          users.push(...(await res.json() as any[]));
          url = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get("link") ?? "")?.[1] ?? null;
        }
      }
      return users.map((u): DirectoryUser => ({
        subject: u.id, email: u.profile?.email ?? u.profile?.login,
        name: [u.profile?.firstName, u.profile?.lastName].filter(Boolean).join(" ") || u.profile?.login, active: ACTIVE.has(u.status) }));
    },
  };
}
