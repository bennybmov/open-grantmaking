// Google Drive v3: files.list on each folder, walking down into subfolders.
//   GET https://www.googleapis.com/drive/v3/files?q='<folder>' in parents and trashed=false
// Fixture mode reads drive-<folderId>.json.
import { type Connection, api, fixture, secret } from "../connection.ts";
import type { StorageAdapter, StoredFile } from "./types.ts";

const FOLDER = "application/vnd.google-apps.folder";

export function googleDrive(conn: Connection): StorageAdapter {
  async function children(folderId: string): Promise<any[]> {
    const fx = fixture(`drive-${folderId}.json`);
    if (fx) return fx.files ?? [];
    const token = secret(conn, "token");
    const out: any[] = [];
    let pageToken = "";
    do {
      const qs = new URLSearchParams({ q: `'${folderId}' in parents and trashed = false`, pageSize: "1000", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
        fields: "nextPageToken, files(id, name, mimeType, modifiedTime, md5Checksum, webViewLink)" });
      if (pageToken) qs.set("pageToken", pageToken);
      const page = await api<any>(`https://www.googleapis.com/drive/v3/files?${qs}`, token);
      out.push(...(page.files ?? []));
      pageToken = page.nextPageToken ?? "";
    } while (pageToken);
    return out;
  }
  async function walk(folderId: string, path: string, into: StoredFile[]) {
    for (const f of await children(folderId)) {
      if (f.mimeType === FOLDER) await walk(f.id, path ? `${path}/${f.name}` : f.name, into);
      else into.push({ id: f.id, name: f.name, link: f.webViewLink ?? `https://drive.google.com/file/d/${f.id}/view`, mimeType: f.mimeType,
                       modified: f.modifiedTime ?? null, hash: f.md5Checksum ? `md5:${f.md5Checksum}` : null, folderPath: path });
    }
  }
  return { provider: "google_drive", list: async (rootId) => { const out: StoredFile[] = []; await walk(rootId, "", out); return out; } };
}
