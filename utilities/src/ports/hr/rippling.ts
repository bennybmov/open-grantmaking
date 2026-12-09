// Rippling: every employee including terminated ones, page by page, with a bearer API token.
// GET https://api.rippling.com/platform/api/employees/include_terminated?limit=100&offset=N
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { Employee, HrSystem } from "./types.ts";

export function rippling(conn: Connection): HrSystem {
  return {
    provider: "Rippling",
    async employees() {
      let rows: any[] | null = fixture<any[]>("rippling-employees.json");
      if (!rows) {
        rows = [];
        for (let offset = 0; ; offset += 100) {
          const page = await api<any[]>(`https://api.rippling.com/platform/api/employees/include_terminated?limit=100&offset=${offset}`, secret(conn, "token"));
          rows.push(...page);
          if (page.length < 100) break;
        }
      }
      const emailById = new Map(rows.map((r) => [r.id, r.workEmail]));
      return rows.filter((r) => r.workEmail).map((r): Employee => ({
        employeeId: String(r.employeeNumber ?? r.id), firstName: r.firstName, lastName: r.lastName, email: r.workEmail, title: r.title ?? null,
        department: r.department ?? null, managerEmail: r.manager ? emailById.get(r.manager) ?? null : null,
        startDate: r.startDate?.slice(0, 10) ?? null, endDate: r.endDate?.slice(0, 10) ?? (r.roleState === "TERMINATED" ? new Date().toISOString().slice(0, 10) : null) }));
    },
  };
}
