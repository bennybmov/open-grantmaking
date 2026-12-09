// Command line for the utilities. Every command acts as a named User: a person (--as their email) or the utility's
// service account. Each file in src/commands exports `areas`, so utilities add commands without editing this file.
//   node src/cli.ts <area> <command> [--options]     DATABASE_URL picks the funder (default postgres:///grantmaking_example)
import { readdirSync } from "node:fs";
import { connect } from "./lib/db.ts";
import type { Area } from "./commands/types.ts";

const [name, command, ...rest] = process.argv.slice(2);
const opt: Record<string, string> = {};
const pos: string[] = [];
for (let i = 0; i < rest.length; i++) {
  if (rest[i].startsWith("--")) { const k = rest[i].slice(2); opt[k] = rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : "true"; }
  else pos.push(rest[i]);
}
const need = (k: string) => { if (!opt[k]) throw new Error(`--${k} is required`); return opt[k]; };

async function main() {
  const areas: Area[] = [];
  for (const f of readdirSync(new URL("./commands", import.meta.url)).filter((f) => f.endsWith(".ts") && f !== "types.ts").sort())
    areas.push(...((await import(`./commands/${f}`)).areas as Area[]));
  const area = areas.find((a) => a.name === name);
  if (!area || !command || !area.commands[command]) {
    console.log("Utilities\n" + areas.flatMap((a) => a.help).map((h) => "  " + h).join("\n"));
    if (name && name !== "help") process.exitCode = 1;
    return;
  }
  const c = await connect();
  try {
    const out = await area.commands[command]({ c, pos, opt, need });
    console.log(typeof out === "string" ? out : JSON.stringify(out, null, 2));
  } finally { await c.end(); }
}
main().catch((e) => { console.error(e.message); process.exitCode = 1; });
