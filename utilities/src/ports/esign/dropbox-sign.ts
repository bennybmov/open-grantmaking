// Dropbox Sign (formerly HelloSign) API v3.
//   Send:    POST https://api.hellosign.com/v3/signature_request/send   (multipart form)
//   Status:  GET  https://api.hellosign.com/v3/signature_request/{id}
//   Signed:  GET  https://api.hellosign.com/v3/signature_request/files/{id}?file_type=pdf
// Secret: CONNECTION_<KEY>_API_KEY (HTTP basic auth). settings.test_mode = true sends test requests.
// Fixture mode reads dropboxsign-send.json and dropboxsign-<id>.json.
import { type Connection, fixture, secret } from "../connection.ts";
import type { EsignAdapter } from "./types.ts";

const API = "https://api.hellosign.com/v3";

export function dropboxSign(conn: Connection): EsignAdapter {
  const auth = () => ({ authorization: `Basic ${Buffer.from(`${secret(conn, "api_key")}:`).toString("base64")}` });
  return {
    provider: "dropboxsign",
    async send(e) {
      const fx = fixture("dropboxsign-send.json");
      if (fx) return { id: fx.signature_request.signature_request_id };
      const form = new FormData();
      form.set("title", e.subject); form.set("subject", e.subject); form.set("message", e.message);
      if (conn.settings.test_mode) form.set("test_mode", "1");
      e.signers.forEach((s, i) => { form.set(`signers[${i}][email_address]`, s.email); form.set(`signers[${i}][name]`, s.name); form.set(`signers[${i}][order]`, String(s.order - 1)); });
      form.set("files[0]", new Blob([Buffer.from(e.document.base64, "base64")]), `${e.document.name}.${e.document.extension}`);
      const r = await fetch(`${API}/signature_request/send`, { method: "POST", headers: auth(), body: form });
      if (!r.ok) throw new Error(`Dropbox Sign send answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
      return { id: (await r.json()).signature_request.signature_request_id };
    },
    async status(id) {
      const fx = fixture(`dropboxsign-${id}.json`);
      let sr = fx?.signature_request;
      if (!sr) {
        const r = await fetch(`${API}/signature_request/${id}`, { headers: auth() });
        if (!r.ok) throw new Error(`Dropbox Sign status answered ${r.status}`);
        sr = (await r.json()).signature_request;
      }
      const signed = (sr.signatures ?? []).map((s: any) => s.signed_at).filter(Boolean);
      const status = sr.is_complete ? "completed" : sr.is_declined ? "declined" : sr.is_canceled ? "voided" : "sent";
      let pdf: string | null = fx?.signedPdfBase64 ?? null;
      if (status === "completed" && !fx) {
        const r = await fetch(`${API}/signature_request/files/${id}?file_type=pdf`, { headers: auth() });
        if (!r.ok) throw new Error(`Dropbox Sign files answered ${r.status}`);
        pdf = Buffer.from(await r.arrayBuffer()).toString("base64");
      }
      const last = signed.length ? new Date(Math.max(...signed.map((t: number) => t * 1000))).toISOString() : null;
      return { status, completedAt: status === "completed" ? last : null, signedPdfBase64: pdf };
    },
  };
}
