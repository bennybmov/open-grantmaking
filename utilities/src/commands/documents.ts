// Commands for Document Storage, Document Generation and E-Signature.
import { actor } from "../lib/db.ts";
import type { Area } from "./types.ts";
import * as storage from "../utilities/document-storage.ts";
import * as docgen from "../utilities/document-generation.ts";
import * as esign from "../utilities/e-signature.ts";

const make = (kind: docgen.Kind) => async ({ c, opt, need }: any) => docgen.generate(c, await actor(c, need("as")), kind, need("grant"), opt.out);

export const areas: Area[] = [
  { name: "storage", help: ["storage sync [--connection <key>]", "storage expiring [--days 60]"],
    commands: {
      sync: async ({ c, opt }) => storage.sync(c, await actor(c, "Document Storage"), opt.connection),
      expiring: async ({ c, opt }) => storage.expiring(c, await actor(c, "Document Storage"), Number(opt.days ?? 60)) } },
  { name: "docgen", help: ["docgen award|decline|agreement --grant <code> --as <email> [--out <dir>]"],
    commands: { award: make("award"), decline: make("decline"), agreement: make("agreement") } },
  { name: "esign", help: ["esign send --agreement <id> --as <email> [--connection <key>]", "esign poll"],
    commands: {
      send: async ({ c, opt, need }) => esign.send(c, await actor(c, need("as")), need("agreement"), opt.connection),
      poll: async ({ c }) => esign.poll(c, await actor(c, "E-Signature")) } },
];
