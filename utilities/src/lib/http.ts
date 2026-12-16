// HTTP for public data sources: a generic client name, retries with backoff, and a disk cache for bulk files.
import { mkdir, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

const UA = "crm-utilities/0.1 (open-source grantmaking CRM)";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function getJson<T = any>(url: string, tries = 4): Promise<T | null> {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(30_000) });
    if (res.status === 404) return null;
    if (res.ok) return (await res.json()) as T;
    if (res.status === 429 || res.status >= 500) { await sleep(1000 * 2 ** i); continue; }
    throw new Error(`${url} answered ${res.status}`);
  }
  throw new Error(`${url} kept failing`);
}

// Downloads a bulk file once and reuses it until it is older than maxAgeHours.
export async function cached(url: string, name: string, maxAgeHours = 24): Promise<string> {
  const dir = join(import.meta.dirname, "../../.cache");
  await mkdir(dir, { recursive: true });
  const path = join(dir, name);
  try {
    const s = await stat(path);
    if (Date.now() - s.mtimeMs < maxAgeHours * 3_600_000) return path;
  } catch {}
  // Large public files (the IRS charity list is about 30 MB) can take a while on a slow connection, so give up only when
  // nothing arrives for a minute, and keep the file only once it is complete.
  const ctl = new AbortController();
  let idle = setTimeout(() => ctl.abort(), 60_000);
  try {
    const res = await fetch(url, { headers: { "user-agent": UA }, signal: ctl.signal });
    if (!res.ok || !res.body) throw new Error(`${url} answered ${res.status}`);
    const parts: Uint8Array[] = [];
    for await (const chunk of res.body) { parts.push(chunk); clearTimeout(idle); idle = setTimeout(() => ctl.abort(), 60_000); }
    await writeFile(path + ".part", Buffer.concat(parts));
    await rename(path + ".part", path);
    return path;
  } catch (e: any) {
    if (ctl.signal.aborted) throw new Error(`${url} stopped sending for a minute. Check the connection and run it again.`);
    throw e;
  } finally { clearTimeout(idle); }
}

export const pause = sleep;
