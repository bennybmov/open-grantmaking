// Which messages are relationship mail at all. Each rule is cheap and explainable, and every skip says why.
import { domainOf, normalizeEmail, type MessageEnvelope, type Party } from "./types.ts";

export type FilterConfig = { internalDomains: string[]; suppressDomains: string[]; suppressAddresses: string[] };
export type Verdict = { keep: true } | { keep: false; reason: string };

export const participants = (e: { from: Party; to: Party[]; cc: Party[] }) =>
  [e.from, ...e.to, ...e.cc].map((p) => normalizeEmail(p.address)).filter(Boolean);

export function isExternal(address: string, cfg: FilterConfig) {
  return !cfg.internalDomains.map((d) => d.toLowerCase()).includes(domainOf(address));
}

export function classify(e: MessageEnvelope, cfg: FilterConfig): Verdict {
  if (e.headers.listUnsubscribe) return { keep: false, reason: "bulk: List-Unsubscribe header" };
  if (e.headers.precedence && /bulk|list|junk/i.test(e.headers.precedence)) return { keep: false, reason: `bulk: Precedence ${e.headers.precedence}` };
  if (e.headers.autoSubmitted && e.headers.autoSubmitted.toLowerCase() !== "no") return { keep: false, reason: "automated: Auto-Submitted" };
  if (/^(no-?reply|do-?not-?reply|mailer-daemon|postmaster|notifications?)@/i.test(e.from.address)) return { keep: false, reason: "automated sender" };
  const external = participants(e).filter((a) => isExternal(a, cfg));
  if (!external.length) return { keep: false, reason: "internal only" };
  const live = external.filter((a) => !cfg.suppressDomains.map((d) => d.toLowerCase()).includes(domainOf(a))
                                      && !cfg.suppressAddresses.map(normalizeEmail).includes(a));
  if (!live.length) return { keep: false, reason: "every outside party is suppressed" };
  return { keep: true };
}
