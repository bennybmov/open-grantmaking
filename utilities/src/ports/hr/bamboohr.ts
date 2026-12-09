// BambooHR: a custom report of every employee, including leavers, with HTTP basic auth (API key as the user name).
// POST https://api.bamboohr.com/api/gateway.php/{subdomain}/v1/reports/custom?format=JSON&onlyCurrent=false
import { type Connection, fixture, secret } from "../connection.ts";
import type { Employee, HrSystem } from "./types.ts";

const FIELDS = ["id", "firstName", "lastName", "workEmail", "jobTitle", "department", "supervisorEId", "hireDate", "terminationDate", "status"];
const day = (s: string | undefined) => (s && s !== "0000-00-00" ? s.slice(0, 10) : null);

export function bamboohr(conn: Connection): HrSystem {
  return {
    provider: "BambooHR",
    async employees() {
      let data = fixture<any>("bamboohr-report.json");
      if (!data) {
        if (!conn.settings.subdomain) throw new Error("The BambooHR connection needs settings.subdomain");
        const res = await fetch(`https://api.bamboohr.com/api/gateway.php/${conn.settings.subdomain}/v1/reports/custom?format=JSON&onlyCurrent=false`, {
          method: "POST", signal: AbortSignal.timeout(60_000),
          headers: { authorization: `Basic ${Buffer.from(`${secret(conn, "api_key")}:x`).toString("base64")}`, accept: "application/json", "content-type": "application/json" },
          body: JSON.stringify({ title: "CRM staff sync", fields: FIELDS }) });
        if (!res.ok) throw new Error(`BambooHR answered ${res.status}`);
        data = await res.json();
      }
      const rows: any[] = data.employees ?? [];
      const emailById = new Map(rows.map((r) => [String(r.id), r.workEmail]));
      return rows.filter((r) => r.workEmail).map((r): Employee => ({
        employeeId: String(r.id), firstName: r.firstName, lastName: r.lastName, email: r.workEmail, title: r.jobTitle || null, department: r.department || null,
        managerEmail: r.supervisorEId ? emailById.get(String(r.supervisorEId)) ?? null : null,
        startDate: day(r.hireDate), endDate: r.status === "Inactive" ? day(r.terminationDate) ?? new Date().toISOString().slice(0, 10) : day(r.terminationDate) }));
    },
  };
}
