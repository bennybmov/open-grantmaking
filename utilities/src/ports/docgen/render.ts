// The template language, shared by every adapter:
//   {{key}} or {{key.path}}                a value from the merge data
//   {{#each list}} ... {{/each}}           repeats for each item; inside, item fields are plain {{name}}
//   {{#if key}} ... {{else}} ... {{/if}}   shows a section only when the value is present (empty lists count as absent)
// A placeholder with no value is reported, never filled with a guess.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DocgenAdapter } from "./types.ts";

export const TEMPLATE_DIR = join(import.meta.dirname, "../../../templates");

const get = (ctx: any, path: string) => path.split(".").reduce((v, k) => (v == null ? undefined : v[k]), ctx);
const present = (v: any) => !(v === undefined || v === null || v === "" || v === false || (Array.isArray(v) && v.length === 0));

export function render(tpl: string, ctx: Record<string, any>, missing: Set<string> = new Set()): string {
  let out = tpl.replace(/\{\{#each ([\w.]+)\}\}([\s\S]*?)\{\{\/each\}\}/g, (_, key, body) =>
    ((get(ctx, key) as any[]) ?? []).map((item) => render(body, { ...ctx, ...item }, missing)).join(""));
  out = out.replace(/\{\{#if ([\w.]+)\}\}([\s\S]*?)(?:\{\{else\}\}([\s\S]*?))?\{\{\/if\}\}/g, (_, key, yes, no) =>
    present(get(ctx, key)) ? render(yes, ctx, missing) : render(no ?? "", ctx, missing));
  return out.replace(/\{\{([\w.]+)\}\}/g, (_, key) => {
    const v = get(ctx, key);
    if (v === undefined || v === null || v === "") { missing.add(key); return ""; }
    return String(v);
  });
}

// Enough Markdown for letters and agreements: headings, paragraphs, bullet lists, bold, horizontal rules.
export function markdownToHtml(md: string, title: string): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const inline = (s: string) => esc(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  const html: string[] = [];
  let list = false, para: string[] = [];
  const flush = () => { if (para.length) { html.push(`<p>${inline(para.join(" "))}</p>`); para = []; } };
  for (const raw of md.split("\n")) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,3}) (.*)$/), li = line.match(/^[-*] (.*)$/);
    if (!li && list) { html.push("</ul>"); list = false; }
    if (h) { flush(); html.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); }
    else if (li) { flush(); if (!list) { html.push("<ul>"); list = true; } html.push(`<li>${inline(li[1])}</li>`); }
    else if (line === "---") { flush(); html.push("<hr>"); }
    else if (!line.trim()) flush();
    else para.push(line);
  }
  flush(); if (list) html.push("</ul>");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:Georgia,serif;max-width:42rem;margin:3rem auto;line-height:1.55;color:#1a1f24}h1{font-size:1.5rem}h2{font-size:1.15rem;margin-top:2rem}</style>
</head><body>\n${html.join("\n")}\n</body></html>\n`;
}

// Local renderer: writes Markdown and HTML files. The HTML is what gets linked and sent for signature.
export function localRenderer(outDir: string): DocgenAdapter {
  return {
    provider: "local",
    async generate(template, data, name) {
      const missing = new Set<string>();
      const md = render(readFileSync(join(TEMPLATE_DIR, `${template}.md`), "utf8"), data, missing);
      if (missing.size) throw new Error(`Template "${template}" needs values the record does not have: ${[...missing].join(", ")}`);
      mkdirSync(outDir, { recursive: true });
      const base = join(outDir, name.replace(/[^A-Za-z0-9 ._-]/g, "").replace(/\s+/g, "-"));
      writeFileSync(`${base}.md`, md);
      writeFileSync(`${base}.html`, markdownToHtml(md, name));
      return { link: `file://${base}.html`, name, path: `${base}.html` };
    },
  };
}
