// The app runs the existing utilities (utilities) instead of reimplementing them, so each job has one implementation.
// Each call runs the utility's command line with the funder's database and, where it needs one, the person acting.
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { FUNDERS, type FunderKey } from "./db";

const ROOT = resolve(process.cwd(), "../utilities");
const CLI = resolve(ROOT, "src/cli.ts");

// The two ways this breaks on a new computer, said plainly instead of as a stack trace.
function notReady(): string | null {
  if (Number(process.versions.node.split(".")[0]) < 24) return `The utilities need Node 24 or newer; this app is running on Node ${process.version}.`;
  if (!existsSync(CLI)) return `The utilities folder is missing: expected ${CLI}.`;
  if (!existsSync(resolve(ROOT, "node_modules/pg"))) return "The utilities are not installed yet: run 'cd utilities && npm install', then try again.";
  return null;
}

export function runUtility(funder: FunderKey, args: string[]): Promise<any> {
  const problem = notReady();
  if (problem) return Promise.reject(new Error(problem));
  return new Promise((ok, fail) => {
    execFile(process.execPath, [CLI, ...args], { env: { ...process.env, DATABASE_URL: FUNDERS[funder].url }, timeout: 300_000, maxBuffer: 1 << 24 },
      (err, stdout, stderr) => {
        if (err) return fail(new Error((stderr || err.message).trim().split("\n").pop()));
        try { ok(JSON.parse(stdout)); } catch { ok(stdout.trim()); }
      });
  });
}
