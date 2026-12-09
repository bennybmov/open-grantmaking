// Document Generation: award letters, decline letters and grant agreements, built only from the grant's own records
// and the derived views. Amounts, dates, payments, reports and signers all come from the database; a template value
// the record does not have stops the run instead of being guessed. Acts as the person who asked for the document.
import { join } from "node:path";
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";
import { type Connection, connection } from "../ports/connection.ts";
import { docgenAdapter } from "../ports/docgen/index.ts";

export type Kind = "award" | "decline" | "agreement";
const TEMPLATE: Record<Kind, string> = { award: "award-letter", decline: "decline-letter", agreement: "grant-agreement" };
const DEFAULT_OUT = join(import.meta.dirname, "../../.cache/generated");

const longDate = (d: string | null) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null;
const place = (city: string | null, region: string | null) => [city, region].filter(Boolean).join(", ") || null;

export async function mergeData(c: Db, grantCode: string, kind: Kind, preparedBy: string) {
  const s = await one(c,
    `select s.*, e.purpose, e.compliance_basis, e.organization_id, e.recipient_contact_id, e.stage as stage_value
     from engagement_summary s join engagements e on e.id = s.id where s.grant_code = $1`, [grantCode]);
  if (!s) throw new Error(`No grant ${grantCode}`);
  const money = (n: number | string | null) => n === null || n === undefined ? null
    : new Intl.NumberFormat("en-US", { style: "currency", currency: s.currency ?? "USD", minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: Number(n) % 1 ? 2 : 0 }).format(Number(n));
  const approval = await one(c,
    `select v.recommended_amount, ct.name as reviewer from reviews v left join contacts ct on ct.id = v.reviewer_id
     where v.engagement_id = $1 and v.type = 'approval' and v.outcome in ('approved', 'approved_with_conditions') order by v.completed_date desc nulls last limit 1`, [s.id]);
  const amount = approval?.recommended_amount ?? (Number(s.committed_amount) > 0 ? s.committed_amount : null);
  if (kind !== "decline" && amount === null) throw new Error(`${grantCode} has no approved amount yet: record the approval first`);
  if (kind === "decline" && s.stage_anchor !== "declined") throw new Error(`${grantCode} is ${s.stage}, not declined`);

  const org = s.organization_id ? await one(c, "select o.name, o.legal_name, o.city, o.state_or_region, x.ein from organizations o join organization_summary x on x.id = o.id where o.id = $1", [s.organization_id]) : null;
  const person = s.recipient_contact_id ? await one(c, "select name, first_name from contacts where id = $1", [s.recipient_contact_id]) : null;
  const signatory = await one(c,
    `select ct.name, ct.first_name, coalesce(r.title, cs.title) as title, ct.email from roles r join contacts ct on ct.id = r.contact_id join contact_summary cs on cs.id = ct.id
     where r.engagement_id = $1 and r.role in ('signatory', 'primary_contact', 'principal_investigator') and (r.end_date is null or r.end_date >= current_date)
     order by array_position(array['signatory', 'primary_contact', 'principal_investigator'], r.role), r.is_primary desc limit 1`, [s.id])
    ?? (person ? { ...person, title: null } : null);
  const owner = await one(c, `select ct.name from roles r join contacts ct on ct.id = r.contact_id where r.engagement_id = $1 and r.role = 'relationship_owner'
                              and (r.end_date is null or r.end_date >= current_date) order by r.is_primary desc limit 1`, [s.id]);
  const funder = await one(c, "select name, city, state_or_region from organizations where is_own_entity order by created_at limit 1");
  const funderSigner = approval?.reviewer ? { name: approval.reviewer }
    : await one(c, `select ct.name from user_access_roles ar join users u on u.id = ar.user_id and u.status = 'active' join contacts ct on ct.id = u.contact_id
                    where ar.access_role = 'approver' order by ct.name limit 1`);
  const word = (await one(c, "select singular from word where key = 'engagement'"))?.singular ?? "Grant";
  const payments = (await all(c,
    `select d.name, d.amount, d.scheduled_date from disbursement_facts d where d.engagement_id = $1 and d.counts_as_committed order by d.scheduled_date`, [s.id]))
    .map((p) => ({ name: p.name, amount: money(p.amount), date: longDate(p.scheduled_date) }));
  const reports = (await all(c, `select label('reports.type', type) as type, period_end_date, due_date from reports where engagement_id = $1 and status <> 'waived' order by due_date`, [s.id]))
    .map((r) => ({ type: r.type, period_end: longDate(r.period_end_date), due: longDate(r.due_date) }));
  const milestones = (await all(c, `select name, target_date from milestones where engagement_id = $1 and status = 'active' order by sort_order, target_date`, [s.id]))
    .map((m) => ({ name: m.name, target: longDate(m.target_date) }));
  const gated = !!(await one(c,
    `select 1 from reports where engagement_id = $1 and releases_disbursement_id is not null union all select 1 from milestones where engagement_id = $1 and releases_disbursement_id is not null`, [s.id]));

  const data = {
    today: longDate(new Date().toISOString().slice(0, 10)), prepared_by: preparedBy,
    funder: { name: funder?.name, place: place(funder?.city, funder?.state_or_region) },
    funder_signer: funderSigner ?? {},
    recipient: { name: s.recipient, legal_name: org?.legal_name ?? s.recipient, ein: org?.ein ?? null, place: place(org?.city ?? null, org?.state_or_region ?? null) ?? "" },
    signatory: signatory ? { name: signatory.name, first_name: signatory.first_name ?? signatory.name, title: signatory.title } : {},
    owner: owner ?? {},
    grant: { code: s.grant_code, title: s.project_title, purpose: s.purpose, word: word.toLowerCase(), word_title: word, program: s.program,
             amount: money(amount), start_date: longDate(s.start_date), end_date: longDate(s.end_date) },
    conditions: s.conditions, decline_reason: s.close_reason ? String(s.close_reason).toLowerCase() : null,
    expenditure_responsibility: s.compliance_basis === "Expenditure Responsibility",
    payments, reports, milestones, gated,
    payments_text: payments.map((p) => `${p.amount} on ${p.date}`).join("\n"),
    reports_text: reports.map((r) => `${r.type} covering the period to ${r.period_end}, due ${r.due}`).join("\n"),
    milestones_text: milestones.map((m) => m.target ? `${m.name}, by ${m.target}` : m.name).join("\n"),
  };
  return { engagement: s, data };
}

async function generationConnection(c: Db): Promise<Connection | null> {
  try { return await connection(c, "document_generation"); } catch { return null; }
}

export async function generate(c: Db, person: Actor, kind: Kind, grantCode: string, outDir?: string) {
  const { engagement: s, data } = await mergeData(c, grantCode, kind, person.name);
  const adapter = docgenAdapter(await generationConnection(c), outDir ?? DEFAULT_OUT);
  const title = kind === "award" ? "award letter" : kind === "decline" ? "decline letter" : "grant agreement draft";
  return asActor(c, person, async () => {
    const prev = await one(c,
      `select d.id, d.external_key from documents d join document_links l on l.document_id = d.id
       where l.engagement_id = $1 and d.external_key like $2 order by d.created_at desc limit 1`, [s.id, `docgen:${kind}:${s.id}:%`]);
    const version = prev ? Number(String(prev.external_key).split(":v").pop()) + 1 : 1;
    const out = await adapter.generate(TEMPLATE[kind], data, `${s.grant_code} ${title}${version > 1 ? ` v${version}` : ""}`);
    const doc = await one<{ id: string }>(c,
      `insert into documents (name, type, status, link, document_date, previous_version_id, source, external_key)
       values ($1, $2, 'received', $3, current_date, $4, 'generated', $5) returning id`,
      [`${s.recipient} ${title}${version > 1 ? ` v${version}` : ""}`, kind === "agreement" ? "agreement" : "other", out.link, prev?.id ?? null, `docgen:${kind}:${s.id}:v${version}`]);
    await c.query("insert into document_links (document_id, engagement_id) values ($1, $2)", [doc!.id, s.id]);
    let agreementId: string | null = null;
    if (kind === "agreement") {
      const existing = await one(c, `select id from agreements where engagement_id = $1 and type = 'grant_agreement' and status = 'drafting' order by created_at desc limit 1`, [s.id]);
      agreementId = existing?.id ?? (await one<{ id: string }>(c,
        `insert into agreements (name, type, status, engagement_id, our_entity_id, effective_date, expiration_date, key_terms, source)
         values ($1, 'grant_agreement', 'drafting', $2, (select id from organizations where is_own_entity order by created_at limit 1), $3, $4, $5, 'manual') returning id`,
        [`${s.recipient} grant agreement`, s.id, s.start_date, s.end_date, `${data.grant.amount}; ${data.payments.length} payments; ${data.reports.length} reports.`]))!.id;
      await c.query("insert into document_links (document_id, agreement_id) values ($1, $2)", [doc!.id, agreementId]);
    }
    return { grant: s.grant_code, kind, document: doc!.id, agreement: agreementId, link: out.link, provider: adapter.provider, version };
  });
}
