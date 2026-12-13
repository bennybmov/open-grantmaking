// Commands for the first six utilities.
import { actor } from "../lib/db.ts";
import * as findings from "../lib/findings.ts";
import * as profiles from "../utilities/organization-profiles.ts";
import type { Area } from "./types.ts";

export const areas: Area[] = [
  { name: "profiles", help: ["profiles search <name> [--state CO]", "profiles add --ein 12-3456789 --as <email>", "profiles pull --org <id> | --all"],
    commands: {
      search: async ({ pos, opt }) => profiles.search(pos.join(" "), opt.state),
      add: async ({ c, need }) => profiles.add(c, await actor(c, need("as")), await actor(c, "Organization Profiles"), need("ein")),
      pull: async ({ c, opt, need }) => opt.all ? profiles.pullAll(c, await actor(c, "Organization Profiles")) : profiles.pull(c, await actor(c, "Organization Profiles"), need("org")) } },
  { name: "findings", help: ["findings list [--status pending]", "findings accept <id> --as <email> [--fields a,b]", "findings dismiss <id> --as <email>"],
    commands: {
      list: async ({ c, opt }) => findings.list(c, opt.status),
      accept: async ({ c, pos, opt, need }) => findings.accept(c, await actor(c, need("as")), pos[0], opt.fields?.split(",")),
      dismiss: async ({ c, pos, need }) => { await findings.dismiss(c, await actor(c, need("as")), pos[0]); return "Dismissed"; } } },
  { name: "checks", help: ["checks run [--org <id>]"],
    commands: { run: async ({ c, opt }) => (await import("../utilities/charity-checks.ts")).run(c, await actor(c, "Charity and Sanctions Checks"), opt.org) } },
  { name: "duplicates", help: ["duplicates scan"],
    commands: { scan: async ({ c }) => (await import("../utilities/duplicate-finder.ts")).scan(c, await actor(c, "Organization Profiles")) } },
  { name: "schedules", help: ["schedules build --grant <code> --as <email>"],
    commands: { build: async ({ c, need }) => (await import("../utilities/grant-schedules.ts")).build(c, await actor(c, need("as")), need("grant")) } },
  { name: "messages", help: ["messages run [--date 2026-11-29]"],
    commands: { run: async ({ c, opt }) => (await import("../utilities/automated-messages.ts")).run(c, await actor(c, "Automated Messages"), opt.date) } },
];
