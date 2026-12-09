// Document Storage: links files in the funder's own storage to the records they belong to. Files never move.
// A folder under the grants root whose name carries a Grant Code (for example "EXF-00100 Riverbend Health Clinic")
// links every file inside it, at any depth, to that grant and its recipient. Other folders are left alone.
// The same file stored twice (same hash) is linked, never created again. Acts as the "Document Storage" service account.
import { type Actor, type Db, all, asActor, one } from "../lib/db.ts";
import { connection } from "../ports/connection.ts";
import { storageAdapter } from "../ports/storage/index.ts";

const GRANT_CODE = /\b([A-Z][A-Z0-9]{1,9}-\d{3,})\b/;
const TYPES: [RegExp, string][] = [
  [/determination/i, "determination_letter"], [/\b990\b/i, "form_990"], [/audit/i, "audit"], [/insurance|\bcoi\b/i, "insurance_certificate"],
  [/board (list|roster|of directors)/i, "board_list"], [/financial statement|financials/i, "financial_statement"], [/budget/i, "budget"],
  [/agreement|contract|signed/i, "agreement"], [/report/i, "report"], [/proposal|application/i, "proposal"], [/policy/i, "policy"]];

export function inferType(name: string): string {
  return TYPES.find(([re]) => re.test(name))?.[1] ?? "other";
}

async function link(c: Db, docId: string, col: "engagement_id" | "organization_id", id: string | null) {
  if (!id) return;
  await c.query(`insert into document_links (document_id, ${col}) select $1, $2 where not exists (select 1 from document_links where document_id = $1 and ${col} = $2)`, [docId, id]);
}

export async function sync(c: Db, svc: Actor, connectionKey?: string) {
  const conn = await connection(c, "document_storage", connectionKey);
  const root = conn.settings.root_folder_id;
  if (!root) throw new Error(`Connection ${conn.key} needs settings.root_folder_id: the folder that holds one folder per grant`);
  const adapter = storageAdapter(conn);
  const files = await adapter.list(root);
  const grants = new Map((await all(c, "select grant_code, id, organization_id from engagements")).map((g) => [g.grant_code, g]));
  const result = { provider: adapter.provider, files: files.length, created: 0, updated: 0, linked_existing: 0, skipped: 0 };
  await asActor(c, svc, async () => {
    for (const f of files) {
      const code = f.folderPath.split("/")[0].match(GRANT_CODE)?.[1];
      const grant = code ? grants.get(code) : undefined;
      if (!grant) { result.skipped++; continue; }
      const key = `storage:${adapter.provider}:${f.id}`;
      let docId = (await one(c, "select id from documents where external_key = $1", [key]))?.id as string | undefined;
      if (docId) {
        await c.query("update documents set name = $2, link = $3, file_hash = $4, document_date = coalesce($5::date, document_date) where id = $1",
          [docId, f.name, f.link, f.hash, f.modified?.slice(0, 10) ?? null]);
        result.updated++;
      } else if (f.hash && (docId = (await one(c, "select id from documents where file_hash = $1 order by created_at limit 1", [f.hash]))?.id)) {
        result.linked_existing++;
      } else {
        docId = (await one(c,
          `insert into documents (name, type, status, link, file_hash, document_date, source, external_key) values ($1, $2, 'received', $3, $4, $5, 'storage', $6) returning id`,
          [f.name, inferType(f.name), f.link, f.hash, f.modified?.slice(0, 10) ?? null, key]))!.id;
        result.created++;
      }
      await link(c, docId!, "engagement_id", grant.id);
      await link(c, docId!, "organization_id", grant.organization_id);
    }
  });
  return result;
}

// Documents expiring within the window get one task for the relationship owner; documents already past their date are marked Expired.
export async function expiring(c: Db, svc: Actor, days = 60) {
  return asActor(c, svc, async () => {
    const expired = await c.query("update documents set status = 'expired' where expiration_date < current_date and status <> 'expired'");
    const docs = await all(c,
      `select d.id, d.name, label('documents.type', d.type) as type, d.expiration_date,
              coalesce((select l.organization_id from document_links l where l.document_id = d.id and l.organization_id is not null limit 1),
                       (select e.organization_id from document_links l join engagements e on e.id = l.engagement_id where l.document_id = d.id limit 1)) as org_id,
              (select l.engagement_id from document_links l where l.document_id = d.id and l.engagement_id is not null limit 1) as engagement_id
       from documents d where d.expiration_date between current_date and current_date + $1::int and d.status <> 'expired' order by d.expiration_date`, [days]);
    const tasks = [];
    for (const d of docs) {
      const owner = await one(c,
        `select r.contact_id from roles r join engagements e on e.id = r.engagement_id
         where r.role = 'relationship_owner' and (r.end_date is null or r.end_date >= current_date) and (e.id = $1 or e.organization_id = $2)
         order by (e.id = $1) desc nulls last, r.is_primary desc, e.start_date desc nulls last limit 1`, [d.engagement_id, d.org_id]);
      const key = `task:expiring:${d.id}`;
      if (await one(c, "select 1 from activities where external_key = $1", [key])) continue;
      const org = d.org_id ? (await one(c, "select name from organizations where id = $1", [d.org_id]))?.name : null;
      const a = await one<{ id: string }>(c,
        `insert into activities (name, type, due_date, status, assigned_to_id, summary, source, external_key)
         values ($1, 'task', greatest(current_date, $2::date - 14), 'to_do', $3, $4, 'automation', $5) returning id`,
        [`Ask ${org ?? "the grantee"} for a current ${String(d.type).toLowerCase()}`, d.expiration_date, owner?.contact_id ?? null,
         `"${d.name}" expires on ${d.expiration_date}.`, key]);
      if (d.org_id) await c.query("insert into activity_links (activity_id, organization_id) values ($1, $2)", [a!.id, d.org_id]);
      if (d.engagement_id) await c.query("insert into activity_links (activity_id, engagement_id) values ($1, $2)", [a!.id, d.engagement_id]);
      tasks.push({ document: d.name, expires: d.expiration_date, assigned: !!owner });
    }
    return { window_days: days, marked_expired: expired.rowCount ?? 0, expiring: docs.length, tasks_created: tasks };
  });
}
