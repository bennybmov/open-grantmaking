// Database access for every surface. Reads go straight to the funder's database and its derived views.
// Every write runs inside a transaction that names the signed-in User, so the database's own rules (stage transitions,
// payment gates, locked agreements) and the audit log apply to the app exactly as they do to everything else.
import pg from "pg";

pg.types.setTypeParser(1082, (v: string) => v); // dates stay YYYY-MM-DD
pg.types.setTypeParser(1700, (v: string) => Number(v)); // numeric
pg.types.setTypeParser(20, (v: string) => Number(v)); // counts

// The funders this instance serves. Set GRANTMAKING_FUNDERS to "key|Name|postgres-url" entries separated by semicolons,
// for example "acme|Acme Foundation|postgres:///grantmaking_acme". Without it, the two sample funders load.
const SAMPLES = "example|Example Foundation|" + (process.env.DATABASE_URL_EXAMPLE ?? "postgres:///grantmaking_example")
  + ";riverbend|Riverbend Family Foundation|" + (process.env.DATABASE_URL_RIVERBEND ?? "postgres:///grantmaking_riverbend");
export const FUNDERS: Record<string, { name: string; url: string }> = Object.fromEntries(
  (process.env.GRANTMAKING_FUNDERS || SAMPLES).split(";").map((e) => e.trim()).filter(Boolean).map((e) => {
    const [key, name, ...url] = e.split("|");
    return [key.trim(), { name: name.trim(), url: url.join("|").trim() }];
  }));
export type FunderKey = string;
export const DEFAULT_FUNDER: FunderKey = Object.keys(FUNDERS)[0];

const g = globalThis as unknown as { __pools?: Map<string, pg.Pool> };
g.__pools ??= new Map();

function pool(funder: FunderKey) {
  let p = g.__pools!.get(funder);
  if (!p) {
    p = new pg.Pool({ connectionString: FUNDERS[funder].url, max: 5, options: "-c search_path=crm,public" });
    g.__pools!.set(funder, p);
  }
  return p;
}

export async function rows<T = any>(funder: FunderKey, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await pool(funder).query(sql, params)).rows as T[];
}

export async function row<T = any>(funder: FunderKey, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await rows<T>(funder, sql, params))[0];
}

// Run writes as a User. Errors from the database's rules come back as plain sentences for the page to show.
export async function asUser<T>(funder: FunderKey, user: { id: string; name: string }, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool(funder).connect();
  try {
    await c.query("begin");
    await c.query("select set_config('app.user_id', $1, true), set_config('app.actor', $2, true)", [user.id, user.name]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback");
    throw new RuleError(e instanceof Error ? e.message : String(e));
  } finally {
    c.release();
  }
}

export class RuleError extends Error {}
