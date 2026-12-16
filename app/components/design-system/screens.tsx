// Copacetic design system 1.0.1 (a15532c6df46).
// Copacetic design system: the pieces of the list, record, process, action and user management templates.
// https://github.com/bennybmov/copacetic-design-system (MIT). If this file sits inside an app, it is a synced copy: change the source instead.
import type { ReactNode } from "react";
import { cx, type LinkLike, type NavItem } from "./core";

/* List view -------------------------------------------------------------- */

export function Stats({ items, link: Link = "a" }: { items: { label: ReactNode; value: ReactNode; href?: string }[]; link?: LinkLike }) {
  return (
    <ul className="cds-stats">
      {items.map((s, i) => {
        const body = (
          <>
            <span className="cds-stats__value">{s.value}</span>
            <span className="cds-stats__label">{s.label}</span>
          </>
        );
        return (
          <li key={i}>
            {s.href ? (
              <Link className="cds-stats__item" href={s.href}>
                {body}
              </Link>
            ) : (
              <div className="cds-stats__item">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Wraps a list screen: tools (search, filters), optional bulk bar, the table, then the footer. */
export function RecordList({ tools, filters, bulk, footer, children }: { tools?: ReactNode; filters?: ReactNode; bulk?: ReactNode; footer?: ReactNode; children: ReactNode }) {
  return (
    <div className="cds-record-list">
      {tools && (
        <form className="cds-record-list__tools" role="search">
          {tools}
        </form>
      )}
      {filters && (
        <fieldset className="cds-record-list__filters" style={{ marginBottom: "var(--cds-space-3)" }}>
          <legend className="govuk-visually-hidden">Filter</legend>
          {filters}
        </fieldset>
      )}
      {bulk}
      <div className="cds-scroll-x">{children}</div>
      {footer}
    </div>
  );
}

export function SearchField({ id = "q", label, placeholder, defaultValue }: { id?: string; label: ReactNode; placeholder?: string; defaultValue?: string }) {
  return (
    <div className="govuk-form-group cds-record-list__search">
      <label className="govuk-label govuk-label--s" htmlFor={id}>
        {label}
      </label>
      <input className="govuk-input" id={id} name={id} type="search" placeholder={placeholder} defaultValue={defaultValue} />
    </div>
  );
}

/** A filter chip. As a link it filters by URL; pressed marks the active one. */
export function FilterChip({ href, pressed, count, link: Link = "a", children }: { href: string; pressed?: boolean; count?: number; link?: LinkLike; children: ReactNode }) {
  return (
    <Link className="cds-filter-chip" href={href} aria-current={pressed ? "page" : undefined}>
      {children}
      {count !== undefined && <span className="cds-filter-chip__count">{count}</span>}
    </Link>
  );
}

export function BulkBar({ count, children }: { count: number; children: ReactNode }) {
  if (count === 0) return null;
  return (
    <div className="cds-bulkbar">
      <span className="cds-bulkbar__count">{count} selected</span>
      {children}
    </div>
  );
}

export type Column<Row> = {
  key: string;
  header: ReactNode;
  cell: (row: Row) => ReactNode;
  numeric?: boolean;
  /** "ascending" | "descending" | "none" to show a sort control; omit for unsortable. */
  sort?: "ascending" | "descending" | "none";
  sortHref?: string;
};

export function DataTable<Row>({
  columns,
  rows,
  rowKey,
  compact,
  caption,
  link: Link = "a",
}: {
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string;
  compact?: boolean;
  caption?: ReactNode;
  link?: LinkLike;
}) {
  return (
    <table className={cx("govuk-table", compact && "cds-table--compact")}>
      {caption && <caption className="govuk-table__caption govuk-table__caption--s">{caption}</caption>}
      <thead className="govuk-table__head">
        <tr className="govuk-table__row">
          {columns.map((c) => (
            <th key={c.key} scope="col" aria-sort={c.sort} className={cx("govuk-table__header", c.numeric && "govuk-table__header--numeric")}>
              {c.sort && c.sortHref ? (
                <Link className="cds-sort" href={c.sortHref}>
                  {c.header}
                </Link>
              ) : (
                c.header
              )}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="govuk-table__body">
        {rows.map((row) => (
          <tr className="govuk-table__row" key={rowKey(row)}>
            {columns.map((c) => (
              <td key={c.key} className={cx("govuk-table__cell", c.numeric && "govuk-table__cell--numeric")}>
                {c.cell(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Title cell for a list row: linked name with a quiet subtitle. */
export function RowTitle({ href, title, subtitle, link: Link = "a" }: { href: string; title: ReactNode; subtitle?: ReactNode; link?: LinkLike }) {
  return (
    <>
      <Link className="govuk-link cds-record-list__title" href={href}>
        {title}
      </Link>
      {subtitle && <span className="cds-record-list__subtitle">{subtitle}</span>}
    </>
  );
}

export function ListFoot({
  from,
  to,
  total,
  noun,
  pages,
  link: Link = "a",
}: {
  from: number;
  to: number;
  total: number;
  noun: string;
  pages?: { current: number; hrefFor: (page: number) => string; count: number };
  link?: LinkLike;
}) {
  return (
    <div className="cds-list-foot">
      <p className="cds-record-list__count">
        Showing {from} to {to} of {total} {noun}
      </p>
      {pages && pages.count > 1 && (
        <nav className="govuk-pagination" aria-label="Pages">
          {pages.current > 1 && (
            <div className="govuk-pagination__prev">
              <Link className="govuk-link govuk-pagination__link" href={pages.hrefFor(pages.current - 1)}>
                <span className="govuk-pagination__link-title">Previous</span>
              </Link>
            </div>
          )}
          <ul className="govuk-pagination__list">
            {Array.from({ length: pages.count }, (_, i) => i + 1).map((n) => (
              <li key={n} className={cx("govuk-pagination__item", n === pages.current && "govuk-pagination__item--current")}>
                <Link className="govuk-link govuk-pagination__link" href={pages.hrefFor(n)} aria-current={n === pages.current ? "page" : undefined}>
                  {n}
                </Link>
              </li>
            ))}
          </ul>
          {pages.current < pages.count && (
            <div className="govuk-pagination__next">
              <Link className="govuk-link govuk-pagination__link" href={pages.hrefFor(pages.current + 1)}>
                <span className="govuk-pagination__link-title">Next</span>
              </Link>
            </div>
          )}
        </nav>
      )}
    </div>
  );
}

/* Record ----------------------------------------------------------------- */

export function Chevron({ stages }: { stages: { name: ReactNode; state: "done" | "current" | "blocked" | "todo" }[] }) {
  const currentIndex = stages.findIndex((s) => s.state === "current" || s.state === "blocked");
  return (
    <div className="cds-chevron">
      <ol className="cds-chevron__stages">
        {stages.map((s, i) => (
          <li key={i} className={`cds-chevron__stage cds-chevron__stage--${s.state}`} aria-current={i === currentIndex ? "step" : undefined}>
            <span className="cds-chevron__name">{s.name}</span>
            {i === currentIndex && (
              <span className="cds-chevron__step">
                &nbsp;· step {i + 1} of {stages.length}
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function RecordTabs({ items, link: Link = "a" }: { items: NavItem[]; link?: LinkLike }) {
  return (
    <ul className="cds-tabs">
      {items.map((t) => (
        <li key={t.href}>
          <Link className="cds-tabs__link" href={t.href} aria-current={t.current ? "page" : undefined}>
            {t.label}
            {t.count !== undefined && <span className="cds-tabs__count">{t.count}</span>}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Main column (8 of 12) and rail (4 of 12). */
export function RecordLayout({ rail, children }: { rail?: ReactNode; children: ReactNode }) {
  return (
    <div className="cds-grid">
      <div className="cds-record__main">{children}</div>
      {rail && <aside className="cds-record__rail">{rail}</aside>}
    </div>
  );
}

export function Block({ title, action, children }: { title: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="cds-block">
      <div className="cds-block__head">
        <h2 className="cds-block__title">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** The one thing that should happen next on this record. */
export function NextStep({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="cds-next">
      <h2 className="cds-block__title">{title}</h2>
      {children}
    </div>
  );
}

export function Facts({ items, columns }: { items: { key: ReactNode; value: ReactNode; full?: boolean }[]; columns?: 2 }) {
  return (
    <dl className={cx("cds-facts", columns === 2 && "cds-facts--cols")}>
      {items.map((f, i) => {
        const none = f.value === null || f.value === undefined || f.value === "";
        return (
          <div key={i} className={cx("cds-facts__row", f.full && "cds-facts__row--full")}>
            <dt className="cds-facts__key">{f.key}</dt>
            <dd className={cx("cds-facts__value", none && "cds-facts__value--none")}>{none ? "Not set" : f.value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

export function Timeline({ items, empty = "Nothing yet." }: { items: { what: ReactNode; meta?: ReactNode }[]; empty?: ReactNode }) {
  if (!items.length) return <p className="cds-timeline__none">{empty}</p>;
  return (
    <ol className="cds-timeline">
      {items.map((t, i) => (
        <li key={i} className="cds-timeline__item">
          <p className="cds-timeline__what">{t.what}</p>
          {t.meta && <p className="cds-timeline__meta">{t.meta}</p>}
        </li>
      ))}
    </ol>
  );
}

/* Process ---------------------------------------------------------------- */

export function Steps({ steps, link: Link = "a" }: { steps: { label: ReactNode; href?: string; state: "done" | "current" | "todo" }[]; link?: LinkLike }) {
  return (
    <ol className="cds-steps">
      {steps.map((s, i) => (
        <li key={i} className={cx("cds-steps__item", s.state !== "todo" && `cds-steps__item--${s.state}`)} aria-current={s.state === "current" ? "step" : undefined}>
          {s.state === "done" && s.href ? (
            <Link className="cds-steps__link" href={s.href}>
              {s.label}
            </Link>
          ) : (
            s.label
          )}
        </li>
      ))}
    </ol>
  );
}

export function CheckAnswers({ title, rows, link: Link = "a" }: { title?: ReactNode; rows: { key: string; value: ReactNode; changeHref?: string }[]; link?: LinkLike }) {
  return (
    <>
      {title && <h2 className="govuk-heading-s">{title}</h2>}
      <dl className="govuk-summary-list cds-summary">
        {rows.map((r) => (
          <div className="govuk-summary-list__row" key={r.key}>
            <dt className="govuk-summary-list__key">{r.key}</dt>
            <dd className="govuk-summary-list__value">{r.value}</dd>
            {r.changeHref && (
              <dd className="govuk-summary-list__actions">
                <Link className="govuk-link" href={r.changeHref}>
                  Change<span className="govuk-visually-hidden"> {r.key.toLowerCase()}</span>
                </Link>
              </dd>
            )}
          </div>
        ))}
      </dl>
    </>
  );
}

export function Confirmation({ title, reference, next, actions }: { title: ReactNode; reference?: ReactNode; next?: ReactNode; actions?: ReactNode }) {
  return (
    <>
      <div className="govuk-panel govuk-panel--confirmation">
        <h1 className="govuk-panel__title">{title}</h1>
        {reference && (
          <div className="govuk-panel__body">
            Reference
            <br />
            <strong className="cds-confirmation__reference">{reference}</strong>
          </div>
        )}
      </div>
      {next && (
        <>
          <h2 className="govuk-heading-m">What happens next</h2>
          <div className="govuk-body">{next}</div>
        </>
      )}
      {actions && <div className="cds-confirmation__actions">{actions}</div>}
    </>
  );
}

/* Actions ---------------------------------------------------------------- */

/** What will happen if they go ahead. Put it above the confirm button on any hard-to-undo action. */
export function Consequences({ title, items, danger }: { title: ReactNode; items: ReactNode[]; danger?: boolean }) {
  return (
    <div className={cx("cds-consequences", danger && "cds-consequences--danger")}>
      <p className="cds-consequences__title">{title}</p>
      <ul>
        {items.map((item, i) => (
          <li key={i}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

export function DangerZone({ items }: { items: { title: ReactNode; text?: ReactNode; action: ReactNode }[] }) {
  return (
    <div className="cds-danger">
      {items.map((d, i) => (
        <div className="cds-danger__item" key={i}>
          <div>
            <h2 className="cds-danger__title">{d.title}</h2>
            {d.text && <p className="cds-danger__text">{d.text}</p>}
          </div>
          {d.action}
        </div>
      ))}
    </div>
  );
}

/* User management -------------------------------------------------------- */

export function PermissionMatrix({
  roles,
  groups,
}: {
  roles: string[];
  groups: { name: string; permissions: { label: string; granted: boolean[] }[] }[];
}) {
  return (
    <div className="cds-scroll-x">
      <table className="cds-matrix">
        <thead>
          <tr>
            <th scope="col" style={{ textAlign: "left" }}>
              Permission
            </th>
            {roles.map((r) => (
              <th scope="col" key={r}>
                {r}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.flatMap((g) => [
            <tr className="cds-matrix__group" key={`g-${g.name}`}>
              <th colSpan={roles.length + 1} scope="colgroup">
                {g.name}
              </th>
            </tr>,
            ...g.permissions.map((p) => (
              <tr key={`${g.name}-${p.label}`}>
                <th scope="row">{p.label}</th>
                {p.granted.map((yes, i) => (
                  <td key={i} className={yes ? "cds-matrix__yes" : "cds-matrix__no"}>
                    {yes ? "Yes" : "No"}
                  </td>
                ))}
              </tr>
            )),
          ])}
        </tbody>
      </table>
    </div>
  );
}
