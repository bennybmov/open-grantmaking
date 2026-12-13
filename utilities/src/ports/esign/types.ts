// E-Signature contract: send one document to its signers in order, then read where it stands.
export type Signer = { name: string; email: string; order: number };
export type Envelope = { subject: string; message: string; document: { name: string; base64: string; extension: string }; signers: Signer[] };
export type EnvelopeStatus = { status: "sent" | "delivered" | "completed" | "declined" | "voided"; completedAt: string | null; signedPdfBase64: string | null };
export type EsignAdapter = { provider: string; send(e: Envelope): Promise<{ id: string }>; status(id: string): Promise<EnvelopeStatus> };
