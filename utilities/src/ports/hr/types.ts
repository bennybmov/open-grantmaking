// HR: the funder's HR system is the authority on who works there. Every adapter returns the same Employee shape.
export type Employee = {
  employeeId: string;
  firstName: string;
  lastName: string;
  email: string;
  title: string | null;
  department: string | null;
  managerEmail: string | null;
  startDate: string | null;   // YYYY-MM-DD
  endDate: string | null;     // set for leavers
};

export interface HrSystem { provider: string; employees(): Promise<Employee[]> }
