// The app's building blocks, drawn with the Copacetic design system (components/design-system, synced from its source).
// Screens call these; these call the design system, so a design system update reaches every screen. Server components only.
import Link from "next/link";
import type { ReactNode } from "react";
import * as DS from "@/components/design-system";
import { tone as toneOf } from "@/lib/format";

export { Link };
export type Tone = DS.Tone;

export function PageHead({ title, caption, actions, tags, back, where, hasTabs }: {
  title: ReactNode; caption?: ReactNode; actions?: ReactNode; tags?: ReactNode; back?: { href: string; label: ReactNode }; where?: ReactNode; hasTabs?: boolean;
}) {
  return <DS.PageHead title={title} caption={caption} actions={actions} tags={tags} back={back} where={where} hasTabs={hasTabs} link={Link} />;
}

// Older screens name a colour; the design system has six meanings. Colours map onto them here.
const COLOUR: Record<string, DS.Tone> = { green: "done", turquoise: "done", blue: "progress", purple: "waiting", yellow: "expiring", red: "blocked", grey: "ended" };
export function Tag({ value, label, tone }: { value?: string | null; label?: ReactNode; tone?: string }) {
  if (!label && !value) return null;
  const t = (tone ? COLOUR[tone] ?? (tone as DS.Tone) : toneOf(value)) as DS.Tone;
  return <DS.Tag tone={t}>{label ?? value}</DS.Tag>;
}

export function Summary({ items, columns }: { items: [ReactNode, ReactNode][]; columns?: 2 }) {
  return <DS.Facts columns={columns} items={items.filter(([, v]) => v !== null && v !== undefined && v !== "").map(([key, value]) => ({ key, value }))} />;
}

export function Table({ head, rows, empty = "Nothing here yet.", numeric = [] }: { head: ReactNode[]; rows: ReactNode[][]; empty?: string; numeric?: number[] }) {
  if (!rows.length) return <p className="govuk-body cds-muted">{empty}</p>;
  const columns: DS.Column<{ i: number; r: ReactNode[] }>[] = head.map((h, j) => ({ key: String(j), header: h, numeric: numeric.includes(j), cell: (x) => x.r[j] }));
  return <div className="cds-scroll-x"><DS.DataTable columns={columns} rows={rows.map((r, i) => ({ i, r }))} rowKey={(x) => String(x.i)} link={Link} /></div>;
}

export function Tiles({ items }: { items: { label: string; value: ReactNode; href?: string; tone?: "alert" | "watch" | "ok" }[] }) {
  return <DS.Stats link={Link} items={items.map((t) => ({ label: t.label, value: t.value, href: t.href }))} />;
}

export function Section({ title, id, actions, children }: { title: ReactNode; id?: string; actions?: ReactNode; children: ReactNode }) {
  return <div id={id}><DS.Block title={title} action={actions}>{children}</DS.Block></div>;
}

// What just happened, or why the database refused it, from the ?done= or ?error= the action redirected with.
export function Notice({ sp }: { sp: Record<string, string | string[] | undefined> }) {
  const done = typeof sp.done === "string" ? sp.done : null;
  const error = typeof sp.error === "string" ? sp.error : null;
  if (error) return <DS.Message kind="error"><p className="govuk-body">{error}</p></DS.Message>;
  if (done) return <DS.Message kind="success"><p className="govuk-body">{done}</p></DS.Message>;
  return null;
}

export function A({ href, children }: { href: string; children: ReactNode }) {
  return <Link className="govuk-link" href={href}>{children}</Link>;
}

export function Submit({ children, secondary, warning, name, value }: { children: ReactNode; secondary?: boolean; warning?: boolean; name?: string; value?: string }) {
  return <DS.Button variant={warning ? "warning" : secondary ? "secondary" : "primary"} name={name} value={value}>{children}</DS.Button>;
}

let fieldSeq = 0;
export function Field({ label, hint, id, children }: { label: string; hint?: string; id?: string; children: ReactNode }) {
  return <DS.Field id={id ?? `f-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${++fieldSeq}`} label={label} hint={hint}>{children}</DS.Field>;
}

export const { Chevron, RecordLayout, RecordTabs, Facts, NextStep, Timeline, Block, Empty, Message, Actions, SideLayout, SubNav, FilterChip, RecordList, SearchField,
  RowTitle, ListFoot, Steps, CheckAnswers, Confirmation, Consequences, UserCell, UserList, Avatar, ButtonLink, Stats } = DS;
