// A command area: each file in src/commands exports `area`, so new utilities add commands without touching the CLI.
import type { Db } from "../lib/db.ts";

export type Ctx = { c: Db; pos: string[]; opt: Record<string, string>; need: (k: string) => string };
export type Area = { name: string; help: string[]; commands: Record<string, (ctx: Ctx) => Promise<unknown>> };
