// Picks the storage adapter for a connection's provider.
import type { Connection } from "../connection.ts";
import type { StorageAdapter } from "./types.ts";
import { googleDrive } from "./google-drive.ts";
import { sharepoint } from "./sharepoint.ts";
import { box } from "./box.ts";

export function storageAdapter(conn: Connection): StorageAdapter {
  const p = conn.provider.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (p.includes("drive") && p.includes("google")) return googleDrive(conn);
  if (p.includes("sharepoint") || p.includes("onedrive")) return sharepoint(conn);
  if (p === "box") return box(conn);
  throw new Error(`No storage adapter for "${conn.provider}". Use Google Drive, SharePoint, OneDrive or Box.`);
}
