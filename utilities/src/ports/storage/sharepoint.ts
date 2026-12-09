// Microsoft Graph (SharePoint document libraries and OneDrive).
//   Children:  GET https://graph.microsoft.com/v1.0/drives/{drive_id}/items/{item_id}/children
//   Delta:     GET https://graph.microsoft.com/v1.0/drives/{drive_id}/items/{root_id}/delta   (settings.use_delta = true)
// Fixture mode reads graph-<itemId>.json, or graph-delta.json for delta.
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { StorageAdapter, StoredFile } from "./types.ts";

const SELECT = "$select=id,name,file,folder,webUrl,lastModifiedDateTime,parentReference";

function hashOf(item: any): string | null {
  const h = item.file?.hashes ?? {};
  if (h.sha256Hash) return `sha256:${String(h.sha256Hash).toLowerCase()}`;
  if (h.sha1Hash) return `sha1:${String(h.sha1Hash).toLowerCase()}`;
  if (h.quickXorHash) return `quickxor:${h.quickXorHash}`;
  return null;
}

export function sharepoint(conn: Connection): StorageAdapter {
  const drive = conn.settings.drive_id;
  async function pages(url: string, fx: string): Promise<any[]> {
    const f = fixture(fx);
    if (f) return f.value ?? [];
    if (!drive) throw new Error("SharePoint connection needs settings.drive_id");
    const token = secret(conn, "token");
    const out: any[] = [];
    let next: string | undefined = url;
    while (next) { const page: any = await api(next, token); out.push(...(page.value ?? [])); next = page["@odata.nextLink"]; }
    return out;
  }
  async function walk(itemId: string, path: string, into: StoredFile[]) {
    for (const it of await pages(`https://graph.microsoft.com/v1.0/drives/${drive}/items/${itemId}/children?${SELECT}&$top=200`, `graph-${itemId}.json`)) {
      if (it.folder) await walk(it.id, path ? `${path}/${it.name}` : it.name, into);
      else into.push({ id: it.id, name: it.name, link: it.webUrl, mimeType: it.file?.mimeType ?? "", modified: it.lastModifiedDateTime ?? null, hash: hashOf(it), folderPath: path });
    }
  }
  // Delta returns every item under the root in one pass; folder paths come from parentReference.path.
  async function delta(rootId: string): Promise<StoredFile[]> {
    const items = await pages(`https://graph.microsoft.com/v1.0/drives/${drive}/items/${rootId}/delta?${SELECT}`, "graph-delta.json");
    const rootPath = String(conn.settings.root_path ?? "").replace(/^\/+|\/+$/g, "");
    return items.filter((it) => it.file && !it.deleted).map((it) => {
      let p = decodeURIComponent(String(it.parentReference?.path ?? "").replace(/^.*?root:/, "")).replace(/^\/+/, "");
      if (rootPath && p.startsWith(rootPath)) p = p.slice(rootPath.length).replace(/^\/+/, "");
      return { id: it.id, name: it.name, link: it.webUrl, mimeType: it.file?.mimeType ?? "", modified: it.lastModifiedDateTime ?? null, hash: hashOf(it), folderPath: p };
    });
  }
  return { provider: "sharepoint",
    list: async (rootId) => { if (conn.settings.use_delta) return delta(rootId); const out: StoredFile[] = []; await walk(rootId, "", out); return out; } };
}
