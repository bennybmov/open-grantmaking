// Picks the generation adapter: the funder's Google Docs connection when one is on, otherwise local files.
import type { Connection } from "../connection.ts";
import type { DocgenAdapter } from "./types.ts";
import { googleDocs } from "./google-docs.ts";
import { localRenderer } from "./render.ts";

export function docgenAdapter(conn: Connection | null, outDir: string): DocgenAdapter {
  if (!conn) return localRenderer(outDir);
  const p = conn.provider.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (p.includes("googledocs")) return googleDocs(conn);
  if (p === "local") return localRenderer(conn.settings.output_dir ?? outDir);
  throw new Error(`No document generation adapter for "${conn.provider}". Use Google Docs or Local.`);
}
