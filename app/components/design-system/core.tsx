// Copacetic design system 1.0.1 (a15532c6df46).
// Copacetic design system: shell, page head and shared building blocks.
// https://github.com/bennybmov/copacetic-design-system (MIT). If this file sits inside an app, it is a synced copy: change the source instead.
import type { ElementType, ReactNode } from "react";

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** Anything that renders an anchor: "a" or Next's Link. */
export type LinkLike = ElementType<{ href: string; className?: string; children?: ReactNode; "aria-current"?: "page" | "step" }>;

export type NavItem = { href: string; label: ReactNode; current?: boolean; count?: number };

/* Shell ------------------------------------------------------------------ */

export function ShellHeader({
  org,
  app,
  homeHref = "/",
  nav = [],
  user,
  tools,
  link: Link = "a",
}: {
  org: string;
  app: ReactNode;
  homeHref?: string;
  nav?: NavItem[];
  user?: { name: ReactNode; role?: ReactNode; extra?: ReactNode };
  tools?: ReactNode;
  link?: LinkLike;
}) {
  return (
    <header className="cds-shell-header">
      <div className="govuk-width-container cds-shell-header__inner">
        <Link className="cds-shell-header__app" href={homeHref}>
          <span className="cds-shell-header__org">{org}</span> {app}
        </Link>
        {nav.length > 0 && (
          <nav className="cds-shell-header__nav" aria-label="Main">
            {nav.map((item) => (
              <Link key={item.href} className="cds-shell-header__link" href={item.href} aria-current={item.current ? "page" : undefined}>
                {item.label}
              </Link>
            ))}
          </nav>
        )}
        {tools && <div className="cds-shell-header__tools">{tools}</div>}
        {user && (
          <div className="cds-shell-header__user">
            <span>{user.name}</span>
            {user.role && <span className="cds-shell-header__user-role">{user.role}</span>}
            {user.extra}
          </div>
        )}
      </div>
    </header>
  );
}

export function ShellMain({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="govuk-width-container cds-shell-main">
      {children}
    </main>
  );
}

export function ShellFooter({ left, right }: { left?: ReactNode; right?: ReactNode }) {
  return (
    <footer className="cds-shell-footer">
      <div className="govuk-width-container cds-shell-footer__inner">
        <span>{left}</span>
        <span>{right}</span>
      </div>
    </footer>
  );
}

/* Page head: every screen starts with one -------------------------------- */

export function PageHead({
  title,
  caption,
  back,
  tags,
  actions,
  where,
  hasTabs,
  link: Link = "a",
}: {
  title: ReactNode;
  caption?: ReactNode;
  back?: { href: string; label: ReactNode };
  tags?: ReactNode;
  /** Primary actions, right-aligned. One primary button at most. */
  actions?: ReactNode;
  /** Stage chevron or other "where am I" strip under the title. */
  where?: ReactNode;
  /** Set when RecordTabs follows, so the tabs draw the bottom line. */
  hasTabs?: boolean;
  link?: LinkLike;
}) {
  return (
    <div className={cx("cds-page-head", hasTabs && "cds-page-head--tabs")}>
      {back && (
        <Link className="govuk-back-link" href={back.href}>
          {back.label}
        </Link>
      )}
      <div className="cds-page-head__row">
        <div className="cds-page-head__titles">
          {caption && <span className="cds-page-head__caption">{caption}</span>}
          <h1 className="cds-page-head__title">{title}</h1>
          {tags && <div className="cds-page-head__tags">{tags}</div>}
        </div>
        {actions && <div className="cds-page-head__actions">{actions}</div>}
      </div>
      {where && <div className="cds-page-head__where">{where}</div>}
    </div>
  );
}

/* Status ----------------------------------------------------------------- */

export type Tone = "waiting" | "progress" | "done" | "blocked" | "expiring" | "ended";

/** Six meanings only. Map every workflow status to one of them in the app. */
export function Tag({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <strong className={`cds-tag cds-tag--${tone}`}>{children}</strong>;
}

export function Message({ kind = "success", children }: { kind?: "success" | "information" | "warning" | "error"; children: ReactNode }) {
  return (
    <div className={`moj-alert moj-alert--${kind}`} role={kind === "error" ? "alert" : "region"} aria-label={kind}>
      <div className="moj-alert__content">{children}</div>
    </div>
  );
}

export function ErrorSummary({ errors }: { errors: { href: string; text: ReactNode }[] }) {
  if (!errors.length) return null;
  return (
    <div className="govuk-error-summary">
      <div role="alert">
        <h2 className="govuk-error-summary__title">There is a problem</h2>
        <div className="govuk-error-summary__body">
          <ul className="govuk-list govuk-error-summary__list">
            {errors.map((e) => (
              <li key={e.href}>
                <a href={e.href}>{e.text}</a>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export function Empty({ title, text, action }: { title: ReactNode; text?: ReactNode; action?: ReactNode }) {
  return (
    <div className="cds-empty">
      <h3 className="cds-empty__title">{title}</h3>
      {text && <p className="cds-empty__text">{text}</p>}
      {action}
    </div>
  );
}

/* Buttons and actions ---------------------------------------------------- */

type ButtonVariant = "primary" | "secondary" | "warning" | "go";
const buttonClass = (variant: ButtonVariant = "primary") =>
  cx("govuk-button", variant === "secondary" && "govuk-button--secondary", variant === "warning" && "govuk-button--warning", variant === "go" && "cds-button--go");

export function Button({
  variant,
  type = "submit",
  name,
  value,
  disabled,
  children,
}: {
  variant?: ButtonVariant;
  type?: "submit" | "button";
  name?: string;
  value?: string;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button className={buttonClass(variant)} type={type} name={name} value={value} disabled={disabled} aria-disabled={disabled || undefined}>
      {children}
    </button>
  );
}

export function ButtonLink({ href, variant, link: Link = "a", children }: { href: string; variant?: ButtonVariant; link?: LinkLike; children: ReactNode }) {
  return (
    <Link className={buttonClass(variant)} href={href}>
      {children}
    </Link>
  );
}

/** Form actions: primary button first, then secondary actions and links. Always bottom left. */
export function Actions({ note, children }: { note?: ReactNode; children: ReactNode }) {
  return (
    <div className="cds-actions">
      {children}
      {note && <p className="cds-actions__note">{note}</p>}
    </div>
  );
}

/* Form sections: label column on the left, fields on the right ----------- */

export function Section({
  title,
  help,
  first,
  wide,
  sticky,
  children,
}: {
  title?: ReactNode;
  help?: ReactNode;
  first?: boolean;
  wide?: boolean;
  /** The bar holding a long form's actions; sticks to the bottom of the screen. */
  sticky?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={cx("cds-section", first && "cds-section--first", wide && "cds-section--wide", sticky && "cds-section--actions")}>
      <div className="cds-section__label">
        {title && <h2 className="cds-section__title">{title}</h2>}
        {help && <p className="cds-section__help">{help}</p>}
      </div>
      <div className="cds-section__body">{children}</div>
    </section>
  );
}

/** A 12-column field grid. Give children a span class: cds-span-3, -4, -6, -8. */
export function Fields({ children }: { children: ReactNode }) {
  return <div className="cds-fields">{children}</div>;
}

export function Field({
  id,
  label,
  hint,
  error,
  span,
  children,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  span?: 2 | 3 | 4 | 5 | 6 | 8;
  children: ReactNode;
}) {
  return (
    <div className={cx("govuk-form-group", Boolean(error) && "govuk-form-group--error", span && `cds-span-${span}`)}>
      <label className="govuk-label" htmlFor={id}>
        {label}
      </label>
      {hint && (
        <div className="govuk-hint" id={`${id}-hint`}>
          {hint}
        </div>
      )}
      {error && (
        <p className="govuk-error-message" id={`${id}-error`}>
          <span className="govuk-visually-hidden">Error:</span> {error}
        </p>
      )}
      {children}
    </div>
  );
}

/* Side layout: narrow nav column plus main column ------------------------ */

export function SideLayout({ nav, navLabel, narrow, children }: { nav: ReactNode; navLabel: string; narrow?: boolean; children: ReactNode }) {
  return (
    <div className="cds-layout">
      <nav className="cds-layout__nav" aria-label={navLabel}>
        {nav}
      </nav>
      <div className={cx("cds-layout__main", narrow && "cds-layout__main--narrow")}>{children}</div>
    </div>
  );
}

export function SubNav({ items, link: Link = "a" }: { items: NavItem[]; link?: LinkLike }) {
  return (
    <ul className="cds-subnav">
      {items.map((item) => (
        <li key={item.href}>
          <Link className="cds-subnav__link" href={item.href} aria-current={item.current ? "page" : undefined}>
            {item.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/* People ----------------------------------------------------------------- */

export function Avatar({ name, size }: { name: string; size?: "s" | "l" | "xl" }) {
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
  return (
    <span className={cx("cds-avatar", size && `cds-avatar--${size}`)} aria-hidden="true">
      {initials}
    </span>
  );
}

export function UserCell({ name, sub }: { name: string; sub?: ReactNode }) {
  return (
    <div className="cds-user-cell">
      <Avatar name={name} size="s" />
      <div>
        <span className="cds-user-cell__name">{name}</span>
        {sub && <span className="cds-user-cell__email">{sub}</span>}
      </div>
    </div>
  );
}

export function UserList({ people }: { people: { name: string; sub?: ReactNode }[] }) {
  return (
    <ul className="cds-user-list">
      {people.map((p) => (
        <li className="cds-user-list__item" key={p.name}>
          <UserCell name={p.name} sub={p.sub} />
        </li>
      ))}
    </ul>
  );
}
