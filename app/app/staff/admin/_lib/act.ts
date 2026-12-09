// Shared by the staff pages: run a change as the signed-in User and come back to the page with what happened,
// or with the database's own reason for refusing it.
import { redirect } from "next/navigation";
import type pg from "pg";
import { asUser } from "@/lib/db";
import { requireSurface } from "@/lib/session";
import { runUtility } from "@/lib/utilities";

function back(path: string, key: "done" | "error", msg: string) {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}${key}=${encodeURIComponent(msg.slice(0, 300))}`);
}

// A write through the database, audited to the person doing it.
export async function write(path: string, done: string, fn: (c: pg.PoolClient) => Promise<unknown>) {
  const s = await requireSurface("staff");
  let error: string | null = null;
  try { await asUser(s.funder, s.user, fn); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  if (error) back(path, "error", error);
  back(path, "done", done);
}

// A job run by one of the utilities. Returns its result so the caller can describe it.
export async function utility(path: string, args: string[], describe: (out: any) => string) {
  const s = await requireSurface("staff");
  let msg = "", error: string | null = null;
  try { msg = describe(await runUtility(s.funder, args)); } catch (e) { error = e instanceof Error ? e.message : String(e); }
  if (error) back(path, "error", error);
  back(path, "done", msg);
}

export const text = (f: FormData, k: string) => { const v = String(f.get(k) ?? "").trim(); return v === "" ? null : v; };
