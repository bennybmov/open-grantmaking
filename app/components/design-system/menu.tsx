"use client";
// Copacetic design system 1.0.1 (a15532c6df46).
// Copacetic design system: the "more actions" menu on a record's page head. The only component that needs client JavaScript.
// https://github.com/bennybmov/copacetic-design-system (MIT). If this file sits inside an app, it is a synced copy: change the source instead.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function Menu({ label = "More actions", items }: { label?: string; items: { href: string; label: ReactNode; warning?: boolean }[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <div className="cds-menu" ref={root}>
      <button className="govuk-button govuk-button--secondary cds-menu__toggle" type="button" aria-expanded={open} aria-controls={id} aria-label={label} onClick={() => setOpen(!open)}>
        <span className="cds-menu__icon" aria-hidden="true">
          <span></span>
          <span></span>
          <span></span>
        </span>
      </button>
      <ul className="cds-menu__list" id={id} hidden={!open}>
        {items.map((item) => (
          <li key={item.href}>
            <a className={`cds-menu__item${item.warning ? " cds-menu__item--warning" : ""}`} href={item.href}>
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
