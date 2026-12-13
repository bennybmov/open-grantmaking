// Box: folder items, walking down into subfolders.
//   GET https://api.box.com/2.0/folders/{id}/items?fields=id,type,name,sha1,modified_at
// Fixture mode reads box-<folderId>.json.
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { StorageAdapter, StoredFile } from "./types.ts";

export function box(conn: Connection): StorageAdapter {
  async function items(folderId: string): Promise<any[]> {
    const fx = fixture(`box-${folderId}.json`);
    if (fx) return fx.entries ?? [];
    const token = secret(conn, "token");
    const out: any[] = [];
    for (let offset = 0; ; offset += 1000) {
      const page = await api<any>(`https://api.box.com/2.0/folders/${folderId}/items?fields=id,type,name,sha1,modified_at&limit=1000&offset=${offset}`, token);
      out.push(...(page.entries ?? []));
      if (out.length >= (page.total_count ?? 0) || !(page.entries ?? []).length) break;
    }
    return out;
  }
  async function walk(folderId: string, path: string, into: StoredFile[]) {
    for (const it of await items(folderId)) {
      if (it.type === "folder") await walk(it.id, path ? `${path}/${it.name}` : it.name, into);
      else if (it.type === "file") into.push({ id: it.id, name: it.name, link: `https://app.box.com/file/${it.id}`, mimeType: "",
        modified: it.modified_at ?? null, hash: it.sha1 ? `sha1:${String(it.sha1).toLowerCase()}` : null, folderPath: path });
    }
  }
  return { provider: "box", list: async (rootId) => { const out: StoredFile[] = []; await walk(rootId, "", out); return out; } };
}
