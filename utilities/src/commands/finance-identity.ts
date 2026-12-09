// Commands for identity, HR, accounting and payments. Each runs as that connection's service account, or as a person.
import { actor } from "../lib/db.ts";
import { connection } from "../ports/connection.ts";
import { ledger } from "../ports/accounting/index.ts";
import { csvLedger } from "../ports/accounting/csv.ts";
import { hrSystem } from "../ports/hr/index.ts";
import { paymentService } from "../ports/payments/index.ts";
import { bankFile } from "../ports/payments/bankfile.ts";
import * as signin from "../utilities/sign-in-sync.ts";
import * as hr from "../utilities/hr-sync.ts";
import * as accounting from "../utilities/accounting-sync.ts";
import * as payments from "../utilities/payment-processing.ts";
import type { Area } from "./types.ts";

export const areas: Area[] = [
  { name: "signin", help: ["signin sync [--connection <key>]", "signin resolve --provider google --subject <id> [--email <email>]", "signin create-user <findingId> --as <email>"],
    commands: {
      sync: async ({ c, opt }) => signin.sync(c, await actor(c, "Sign-In"), await connection(c, "sign_in", opt.connection)),
      resolve: async ({ c, opt, need }) => (await signin.resolveSignIn(c, need("provider") as any, opt.subject ?? null, opt.email ?? null)) ?? "No user",
      "create-user": async ({ c, pos, need }) => signin.createUser(c, await actor(c, need("as")), pos[0]) } },
  { name: "hr", help: ["hr sync [--connection <key>] [--file employees.csv]"],
    commands: {
      sync: async ({ c, opt }) => hr.sync(c, await actor(c, "HR Sync"), hrSystem(opt.file ? null : await connection(c, "hr", opt.connection), opt.file)) } },
  { name: "accounting", help: ["accounting push [--connection <key>]", "accounting pull [--connection <key>]", "accounting export --file ap-batch.csv", "accounting import --file paid.csv"],
    commands: {
      push: async ({ c, opt }) => accounting.push(c, await actor(c, "Accounting and ERP"), ledger(await connection(c, "accounting", opt.connection))),
      pull: async ({ c, opt }) => accounting.pull(c, await actor(c, "Accounting and ERP"), ledger(await connection(c, "accounting", opt.connection))),
      export: async ({ c, need }) => { const l = csvLedger(need("file")); const r = await accounting.push(c, await actor(c, "Accounting and ERP"), l); l.flush(); return r; },
      import: async ({ c, need }) => accounting.pull(c, await actor(c, "Accounting and ERP"), csvLedger(undefined, need("file"))) } },
  { name: "payments", help: ["payments submit [--connection <key>] [--file instructions.csv]", "payments status [--connection <key>]", "payments import --file returns.csv"],
    commands: {
      submit: async ({ c, opt }) => {
        const svc = paymentService(await connection(c, "payments", opt.connection), { outFile: opt.file });
        const r = await payments.submit(c, await actor(c, "Payment Processing"), svc);
        svc.flush?.();
        return r;
      },
      status: async ({ c, opt }) => payments.status(c, await actor(c, "Payment Processing"), paymentService(await connection(c, "payments", opt.connection))),
      import: async ({ c, need }) => payments.status(c, await actor(c, "Payment Processing"), bankFile(undefined, need("file"))) } },
];
