// Accounting and ERP: the funder's ledger. Grants are posted as bills to the payee as a vendor; the ledger says when they are paid.

export type Payee = { name: string; email: string | null };

export type Bill = {
  reference: string;      // the CRM payment's name, as the bill number
  vendorId: string;
  amount: number;
  date: string;           // scheduled date, YYYY-MM-DD
  memo: string;
  glAccount: string;
  fund: string | null;
  department: string | null;
  className: string | null;
};

export type BillStatus = { billId: string; status: "open" | "paid" | "voided"; paidDate?: string | null };

export interface Ledger {
  provider: string;
  prefix: string;         // stored before the bill ID in Disbursements.External Reference, such as "qbo"
  findOrCreateVendor(p: Payee): Promise<string>;
  postBill(b: Bill): Promise<string>;
  paidStatus(billIds: string[]): Promise<BillStatus[]>;
}
