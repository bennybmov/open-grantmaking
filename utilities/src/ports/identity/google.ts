// Google Workspace Admin SDK Directory API: users.list for the whole customer, page by page.
// GET https://admin.googleapis.com/admin/directory/v1/users?customer=my_customer&maxResults=500&pageToken=...
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { Directory, DirectoryUser } from "./types.ts";

export function google(conn: Connection): Directory {
  return {
    provider: "google",
    async list() {
      const out: DirectoryUser[] = [];
      const recorded = fixture<any>("google-users.json");
      const pages = recorded ? [recorded] : null;
      let token: string | undefined, i = 0;
      do {
        const page = pages ? pages[i++] : await api<any>(
          `https://admin.googleapis.com/admin/directory/v1/users?customer=${encodeURIComponent(conn.settings.customer ?? "my_customer")}&maxResults=500${token ? `&pageToken=${token}` : ""}`,
          secret(conn, "token"));
        for (const u of page?.users ?? [])
          out.push({ subject: u.id, email: u.primaryEmail, name: u.name?.fullName ?? u.primaryEmail, active: !u.suspended && !u.archived });
        token = page?.nextPageToken;
      } while (token && (!pages || i < pages.length));
      return out;
    },
  };
}
