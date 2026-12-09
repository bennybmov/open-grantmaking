// The app runs the existing utilities (utilities) instead of reimplementing them, so each job has one implementation.
// Each call runs the utility's command line with the funder's database and, where it needs one, the person acting.
import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { FUNDERS, type FunderKey } from "./db";

const CLI = resolve(process.cwd(), "../utilities/src/cli.ts");

export function runUtility(funder: FunderKey, args: string[]): Promise<any> {
  return new Promise((ok, fail) => {
    execFile(process.execPath, [CLI, ...args], { env: { ...process.env, DATABASE_URL: FUNDERS[funder].url }, timeout: 300_000, maxBuffer: 1 << 24 },
      (err, stdout, stderr) => {
        if (err) return fail(new Error((stderr || err.message).trim().split("\n").pop()));
        try { ok(JSON.parse(stdout)); } catch { ok(stdout.trim()); }
      });
  });
}
