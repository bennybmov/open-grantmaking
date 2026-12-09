// A small XML helper for IRS e-file returns: find repeated groups by tag name (ignoring namespace prefixes)
// and read child text by path. Enough for the 990 and 990-PF grant schedules; not a general parser.

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
export const decode = (s: string) => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) =>
  e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : entities[e] ?? m);

// Every <tag>…</tag> block (any namespace prefix), returning its inner XML.
export function groups(xml: string, tag: string): string[] {
  const re = new RegExp(`<(?:[\\w-]+:)?${tag}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${tag}>`, "g");
  return [...xml.matchAll(re)].map((m) => m[1]);
}

// Text at a path of tag names inside a block, such as text(block, "RecipientBusinessName", "BusinessNameLine1Txt").
export function text(xml: string, ...path: string[]): string | null {
  let cur: string | undefined = xml;
  for (const t of path) { cur = groups(cur, t)[0]; if (cur === undefined) return null; }
  return decode(cur.replace(/<[^>]+>/g, "").trim()) || null;
}

export function num(xml: string, ...path: string[]): number | null {
  const t = text(xml, ...path);
  return t === null ? null : Number(t);
}

export const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
