// Database access. Every write happens inside a transaction that names its actor, so the audit log records
// which User made each change: a person accepting a finding, or the utility's own service account.
import pg from "pg";

// Dates stay plain ISO strings (YYYY-MM-DD), never shifted by the server's time zone.
pg.types.setTypeParser(1082, (v: string) => v);

export type Db = pg.Client;
export type Actor = { userId: string; name: string };

export async function connect(url = process.env.DATABASE_URL ?? "postgres:///grantmaking_example"): Promise<Db> {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query("set search_path = crm, public");
  return c;
}

// A person by sign-in email or contact email, or a service account by its name.
export async function actor(c: Db, who: string): Promise<Actor> {
  const r = await c.query(
    `select u.id, u.name from users u left join contacts ct on ct.id = u.contact_id
     where (u.status = 'active' or (u.status = 'invited' and u.kind = 'person')) and (lower(ct.email) = lower($1) or (u.kind = 'service_account' and lower(u.name) = lower($1)))
     limit 1`, [who]);
  if (!r.rowCount) throw new Error(`No active or invited user "${who}". Use a person's email or a service account's name.`);
  return { userId: r.rows[0].id, name: r.rows[0].name };
}

export async function asActor<T>(c: Db, a: Actor, fn: () => Promise<T>): Promise<T> {
  await c.query("begin");
  try {
    await c.query("select set_config('app.user_id', $1, true), set_config('app.actor', $2, true)", [a.userId, a.name]);
    const out = await fn();
    await c.query("commit");
    return out;
  } catch (e) {
    await c.query("rollback");
    throw e;
  }
}

export async function one<T = any>(c: Db, sql: string, params: unknown[] = []): Promise<T | undefined> {
  return (await c.query(sql, params)).rows[0];
}

export async function all<T = any>(c: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await c.query(sql, params)).rows;
}

// Columns a finding may propose on an organization or contact: real columns, never ids, keys or timestamps.
const LOCKED = new Set(["id", "external_key", "created_at", "updated_at", "custom"]);
export async function editableColumns(c: Db, table: string): Promise<Set<string>> {
  const rows = await all<{ column_name: string }>(c,
    "select column_name from information_schema.columns where table_schema = 'crm' and table_name = $1", [table]);
  return new Set(rows.map((r) => r.column_name).filter((n) => !LOCKED.has(n)));
}
