// Any HR system's export, as a CSV with the columns:
// employee_id,first_name,last_name,email,title,department,manager_email,start_date,end_date
import { readFileSync } from "node:fs";
import { parseCsv } from "../csv.ts";
import type { Employee, HrSystem } from "./types.ts";

export function csvHr(file: string): HrSystem {
  return {
    provider: "CSV",
    async employees() {
      return parseCsv(readFileSync(file, "utf8")).filter((r) => r.email).map((r): Employee => ({
        employeeId: r.employee_id, firstName: r.first_name, lastName: r.last_name, email: r.email, title: r.title || null, department: r.department || null,
        managerEmail: r.manager_email || null, startDate: r.start_date || null, endDate: r.end_date || null }));
    },
  };
}
