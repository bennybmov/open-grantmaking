// Commands for grant communications capture: email and calendar, signatures, website inquiries.
import { readFileSync } from "node:fs";
import type { Area } from "./types.ts";

export const areas: Area[] = [
  { name: "email", help: ["email capture [--limit 100]", "email calendar [--limit 250]"],
    commands: {
      capture: async ({ c, opt }) => (await import("../utilities/email-capture.ts")).captureMail(c, Number(opt.limit ?? 100)),
      calendar: async ({ c, opt }) => (await import("../utilities/email-capture.ts")).captureCalendar(c, Number(opt.limit ?? 250)) } },
  { name: "people", help: ["people signatures"],
    commands: { signatures: async ({ c }) => (await import("../utilities/people-profiles.ts")).signatures(c) } },
  { name: "web", help: ["web inquiry --file payload.json", "web serve [--port 8787]"],
    commands: {
      inquiry: async ({ c, need }) => {
        const r = await (await import("../ports/web/inquiry.ts")).handle(c, JSON.parse(readFileSync(need("file"), "utf8")));
        if (!r.ok) process.exitCode = 2;
        return r;
      },
      serve: async ({ c, opt }) => (await import("../ports/web/inquiry.ts")).serve(c, Number(opt.port ?? 8787)) } },
];
