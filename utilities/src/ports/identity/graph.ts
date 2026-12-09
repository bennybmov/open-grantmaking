// Microsoft Entra ID through Microsoft Graph: /users with accountEnabled, following @odata.nextLink.
// GET https://graph.microsoft.com/v1.0/users?$select=id,displayName,mail,userPrincipalName,accountEnabled&$top=999
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { Directory, DirectoryUser } from "./types.ts";

export function graph(conn: Connection): Directory {
  return {
    provider: "microsoft_entra_id",
    async list() {
      const out: DirectoryUser[] = [];
      const recorded = fixture<any>("graph-users.json");
      let url: string | undefined = "https://graph.microsoft.com/v1.0/users?$select=id,displayName,mail,userPrincipalName,accountEnabled&$top=999";
      while (url) {
        const page: any = recorded ?? await api<any>(url, secret(conn, "token"));
        for (const u of page.value ?? [])
          out.push({ subject: u.id, email: u.mail ?? u.userPrincipalName, name: u.displayName, active: u.accountEnabled !== false });
        url = recorded ? undefined : page["@odata.nextLink"];
      }
      return out;
    },
  };
}
