// Ports: one contract per system family, with an adapter per provider. A funder switches a connection on in the
// Connections table (provider and settings); secrets come from the environment (the host's vault), never the database.
// Every adapter can also run from a fixture file, so each port is testable without anyone's accounts.
import { readFileSync } from "node:fs";
import { type Db, one } from "../lib/db.ts";

export type Connection = { key: string; kind: string; provider: string; settings: Record<string, any>; serviceUserId: string | null };

// The enabled connection of a kind (for example "email", "accounting"), or a named one.
export async function connection(c: Db, kind: string, key?: string): Promise<Connection> {
  const r = await one(c,
    `select key, kind, provider, settings, service_user_id from connection where is_enabled and ${key ? "key = $1" : "kind = $1"} order by key limit 1`, [key ?? kind]);
  if (!r) throw new Error(`No enabled ${key ?? kind} connection. Add one to the Connections table and switch it on.`);
  return { key: r.key, kind: r.kind, provider: r.provider, settings: r.settings ?? {}, serviceUserId: r.service_user_id };
}

// A secret from the environment, named for the connection: CONNECTION_<KEY>_<NAME>, for example CONNECTION_GMAIL_TOKEN.
export function secret(conn: Pick<Connection, "key">, name: string): string {
  const env = `CONNECTION_${conn.key.toUpperCase().replace(/[^A-Z0-9]/g, "_")}_${name.toUpperCase()}`;
  const v = process.env[env];
  if (!v) throw new Error(`Missing secret ${env}. Set it in the host's secret store.`);
  return v;
}

// Fixture mode: FIXTURES=<dir> makes adapters read recorded payloads instead of calling the provider.
export function fixture<T = any>(name: string): T | null {
  const dir = process.env.FIXTURES;
  if (!dir) return null;
  return JSON.parse(readFileSync(`${dir}/${name}`, "utf8")) as T;
}

// Bearer-token JSON request with retries, for provider APIs.
export async function api<T = any>(url: string, token: string, init: RequestInit = {}, tries = 4): Promise<T> {
  for (let i = 0; i < tries; i++) {
    const res = await fetch(url, { ...init, headers: { authorization: `Bearer ${token}`, accept: "application/json", "content-type": "application/json", ...(init.headers ?? {}) },
                                   signal: AbortSignal.timeout(60_000) });
    if (res.ok) return (res.status === 204 ? null : await res.json()) as T;
    if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 1000 * 2 ** i)); continue; }
    throw new Error(`${init.method ?? "GET"} ${url} answered ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  throw new Error(`${url} kept failing`);
}
