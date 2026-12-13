// E-Signature: sends a drafted agreement to its signers and records the result.
//   send   A person sends the agreement's latest generated document to the grantee's signatory, then the funder's signer.
//          The agreement moves to Sent and its machine key becomes esign:<provider>:<envelope id>.
//   poll   The "E-Signature" service account checks every Sent agreement. Completed: the signed PDF is saved as a Document
//          and the agreement becomes Executed with its Executed Date. Declined or voided: back to Drafting with a note.
// Executed agreements are never edited afterwards; the database refuses it.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";
import { type Connection, connection, fixture, secret } from "../ports/connection.ts";
import { esignAdapter, providerKey } from "../ports/esign/index.ts";
import type { Signer } from "../ports/esign/types.ts";

const SIGNED_DIR = join(import.meta.dirname, "../../.cache/signed");

async function documentBytes(c: Db, link: string): Promise<{ base64: string; extension: string }> {
  if (link.startsWith("file://")) {
    const path = link.slice("file://".length);
    return { base64: readFileSync(path).toString("base64"), extension: path.split(".").pop() ?? "html" };
  }
  const gdoc = link.match(/docs\.google\.com\/document\/d\/([\w-]+)/);
  if (gdoc) {
    const fx = fixture("gdocs-export.json");
    if (fx) return { base64: fx.pdfBase64, extension: "pdf" };
    const conn: Connection = await connection(c, "document_generation");
    const r = await fetch(`https://www.googleapis.com/drive/v3/files/${gdoc[1]}/export?mimeType=application/pdf`, { headers: { authorization: `Bearer ${secret(conn, "token")}` } });
    if (!r.ok) throw new Error(`Google Docs export answered ${r.status}`);
    return { base64: Buffer.from(await r.arrayBuffer()).toString("base64"), extension: "pdf" };
  }
  throw new Error(`Cannot read the agreement document at ${link}`);
}

export async function send(c: Db, person: Actor, agreementId: string, connectionKey?: string) {
  const a = await one(c, "select * from agreements where id = $1", [agreementId]);
  if (!a) throw new Error("No such agreement");
  if (a.status !== "drafting") throw new Error(`Agreement "${a.name}" is ${a.status}; only a drafting agreement can be sent`);
  if (a.external_key && !String(a.external_key).startsWith("esign:"))
    throw new Error(`Agreement "${a.name}" already has machine key ${a.external_key}; not overwriting it. Clear or change it first.`);
  const doc = await one(c, `select d.name, d.link from documents d join document_links l on l.document_id = d.id where l.agreement_id = $1 order by d.created_at desc limit 1`, [agreementId]);
  if (!doc) throw new Error(`Agreement "${a.name}" has no document to send: generate it first`);
  const conn = await connection(c, "e_signature", connectionKey);
  const grantees = await all(c,
    `select ct.id, ct.name, ct.email from roles r join contacts ct on ct.id = r.contact_id
     where r.engagement_id = $1 and r.role = 'signatory' and ct.email is not null and (r.end_date is null or r.end_date >= current_date) order by r.is_primary desc`, [a.engagement_id]);
  if (!grantees.length) throw new Error(`No signatory with an email on this grant. Add a Signatory role first.`);
  if (!conn.settings.our_signer_email) throw new Error(`Connection ${conn.key} needs settings.our_signer_email and our_signer_name`);
  const signers: Signer[] = [...grantees.map((g) => ({ name: g.name, email: g.email, order: 1 })),
                             { name: conn.settings.our_signer_name ?? conn.settings.our_signer_email, email: conn.settings.our_signer_email, order: 2 }];
  const adapter = esignAdapter(conn);
  const bytes = await documentBytes(c, doc.link);
  const { id } = await adapter.send({ subject: `Please sign: ${a.name}`, message: `Your ${a.name.toLowerCase()} is ready to sign.`,
                                      document: { name: a.name, ...bytes }, signers });
  const key = `esign:${adapter.provider}:${id}`;
  return asActor(c, person, async () => {
    await c.query("update agreements set status = 'sent', source = 'e_signature', external_key = $2 where id = $1", [agreementId, key]);
    for (const g of grantees) {
      const act = await one<{ id: string }>(c,
        `insert into activities (name, type, activity_date, status, channel, summary, source, external_key)
         values ($1, 'message', current_date, 'sent', 'email', $2, 'automation', $3) returning id`,
        [`Please sign: ${a.name}`, `Sent for signature through ${conn.provider}.`, `esign-sent:${adapter.provider}:${id}:${g.id}`]);
      await c.query("insert into activity_links (activity_id, contact_id, party_role) values ($1, $2, 'recipient')", [act!.id, g.id]);
      await c.query("insert into activity_links (activity_id, agreement_id) values ($1, $2)", [act!.id, agreementId]);
    }
    return { agreement: a.name, provider: adapter.provider, envelope: id, signers: signers.map((s) => `${s.order}. ${s.name}`) };
  });
}

export async function poll(c: Db, svc: Actor) {
  const sent = await all(c, "select * from agreements where status = 'sent' and external_key like 'esign:%'");
  const conns = await all(c, "select key from connection where kind = 'e_signature' and is_enabled");
  const adapters = new Map<string, ReturnType<typeof esignAdapter>>();
  for (const k of conns) { const conn = await connection(c, "e_signature", k.key); adapters.set(providerKey(conn.provider) === "hellosign" ? "dropboxsign" : providerKey(conn.provider), esignAdapter(conn)); }
  const results = [];
  for (const a of sent) {
    const [, provider, id] = String(a.external_key).split(":");
    const adapter = adapters.get(provider);
    if (!adapter) { results.push({ agreement: a.name, status: `no enabled ${provider} connection` }); continue; }
    const st = await adapter.status(id);
    await asActor(c, svc, async () => {
      if (st.status === "completed") {
        if (!st.signedPdfBase64) throw new Error(`${provider} reported ${a.name} complete without the signed document`);
        mkdirSync(SIGNED_DIR, { recursive: true });
        const path = join(SIGNED_DIR, `${provider}-${id}.pdf`);
        writeFileSync(path, Buffer.from(st.signedPdfBase64, "base64"));
        const executed = (st.completedAt ?? new Date().toISOString()).slice(0, 10);
        const doc = await one<{ id: string }>(c,
          `insert into documents (name, type, status, link, document_date, source, external_key) values ($1, 'agreement', 'accepted', $2, $3, 'e_signature', $4)
           on conflict (external_key) where external_key is not null do update set link = excluded.link returning id`,
          [`${a.name} (signed)`, `file://${path}`, executed, `esign-doc:${provider}:${id}`]);
        for (const [col, val] of [["agreement_id", a.id], ["engagement_id", a.engagement_id], ["organization_id", a.engagement_id ? null : a.organization_id]] as const)
          if (val) await c.query(`insert into document_links (document_id, ${col}) select $1, $2 where not exists (select 1 from document_links where document_id = $1 and ${col} = $2)`, [doc!.id, val]);
        await c.query("update agreements set status = 'executed', executed_date = $2 where id = $1", [a.id, executed]);
      } else if (st.status === "declined" || st.status === "voided") {
        await c.query("update agreements set status = 'drafting', external_key = null where id = $1", [a.id]);
        const note = await one<{ id: string }>(c,
          `insert into activities (name, type, activity_date, summary, source) values ($1, 'note', current_date, $2, 'automation') returning id`,
          [`Signature ${st.status}: ${a.name}`, `${provider} reports the envelope was ${st.status}. The agreement is back in Drafting.`]);
        await c.query("insert into activity_links (activity_id, agreement_id) values ($1, $2)", [note!.id, a.id]);
        if (a.engagement_id) await c.query("insert into activity_links (activity_id, engagement_id) values ($1, $2)", [note!.id, a.engagement_id]);
      }
    });
    results.push({ agreement: a.name, provider, status: st.status });
  }
  return { checked: sent.length, results };
}

