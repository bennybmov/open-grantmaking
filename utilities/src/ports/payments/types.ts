// Payment Processing: the service that moves the money (ACH, wire, check). This CRM never holds bank account or
// routing numbers: a payment names the payee's vendor ID in the payment service, which holds the bank details.

export type PaymentOrder = { reference: string; vendorId: string; payeeName: string; amount: number; date: string; memo: string };
export type PaymentState = { paymentId: string; status: "processing" | "paid" | "returned" | "failed"; date?: string | null; reason?: string | null };

export interface PaymentService {
  provider: string;
  prefix: string;
  submitPayment(p: PaymentOrder): Promise<string>;
  status(paymentIds: string[]): Promise<PaymentState[]>;
}
