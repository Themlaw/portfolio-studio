"use client";

/**
 * Menu « … » d'une ligne ou d'une carte (Pages, Projets) : bouton à fond doux (`aria-expanded`), menu `tl-menu` ancré sous le bouton
 * en bureau, feuille du bas (`tl-sheet`) sous 56 rem. Échap ferme, les flèches naviguent, le focus revient sur le bouton.
 * Les entrées gardent leurs `data-testid` (e2e).
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";

const PATHS: Record<string, string[]> = {
  edit: ["M4 20h4l10-10-4-4L4 16z", "M13 7l4 4"],
  info: ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0", "M12 11v5M12 8h.01"],
  eye: ["M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z", "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0"],
  cloud: ["M7 18a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.3A3.5 3.5 0 0 1 17 18z"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  menu: ["M4 5h16v14H4z", "M4 9h16"],
  plus: ["M12 5v14M5 12h14"],
  up: ["M12 19V5", "M6 11l6-6 6 6"],
  down: ["M12 5v14", "M6 13l6 6 6-6"],
  trash: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13"],
  image: ["M4 5h16v14H4z", "M4 16l5-5 4 4 3-3 4 4"],
};

export function MenuIcon({ name }: { name: string }) {
  return (
    <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {(PATHS[name] ?? []).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export type MenuItem =
  | { kind?: "button"; key: string; label: string; icon?: string; onSelect: () => void; danger?: boolean; disabled?: boolean; testId?: string }
  | { kind: "link"; key: string; label: string; icon?: string; href: string; testId?: string }
  | { kind: "form"; key: string; label: string; icon?: string; action: string; fields: Record<string, string | number>; testId?: string }
  | { kind: "sep"; key: string };

export default function RowMenu({ label, title, items, disabled, testId, thumb }: { label: string; /** Titre de la feuille mobile. */ title: string; items: MenuItem[]; disabled?: boolean; testId?: string; /** Bouton posé en haut à droite d'une vignette ou d'une carte. */ thumb?: boolean }) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) trigger.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled), a[role="menuitem"]')?.focus();
  }, [open, sheet]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const els = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
    if (els.length === 0) return;
    e.preventDefault();
    const at = els.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "Home" ? 0 : e.key === "End" ? els.length - 1 : (at + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length;
    els[next].focus();
  };

  const run = (fn: () => void) => {
    setOpen(false);
    fn();
  };

  const list = items.map((it) => {
    if (it.kind === "sep") return <div key={it.key} className="tl-menu__sep" role="separator" />;
    const cls = (danger?: boolean) => `${sheet ? "tl-sheet__link" : "tl-menu__item"}${danger ? " tl-menu__item--danger" : ""}`;
    if (it.kind === "link")
      return (
        <Link key={it.key} href={it.href} className={cls()} role="menuitem" data-testid={it.testId} onClick={() => setOpen(false)}>
          {it.icon && <MenuIcon name={it.icon} />}
          {it.label}
        </Link>
      );
    if (it.kind === "form")
      return (
        <form key={it.key} method="post" action={it.action} target="_blank" onSubmit={() => setTimeout(() => setOpen(false), 0)}>
          {Object.entries(it.fields).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <button type="submit" className={cls()} role="menuitem" data-testid={it.testId}>
            {it.icon && <MenuIcon name={it.icon} />}
            {it.label}
          </button>
        </form>
      );
    return (
      <button key={it.key} type="button" className={cls(it.danger)} role="menuitem" disabled={it.disabled} data-testid={it.testId} onClick={() => run(it.onSelect)}>
        {it.icon && <MenuIcon name={it.icon} />}
        {it.label}
      </button>
    );
  });

  return (
    <span className={`pc-menu${thumb ? " pc-menu--thumb" : ""}`} ref={root} onKeyDown={onKeyDown}>
      <button
        ref={trigger}
        type="button"
        className="tl-iconbtn tl-iconbtn--sm"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={label}
        disabled={disabled}
        data-testid={testId}
        onClick={() => {
          setSheet(window.matchMedia("(max-width: 56rem)").matches);
          setOpen((o) => !o);
        }}
      >
        <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="5" cy="12" r="1.25" />
          <circle cx="12" cy="12" r="1.25" />
          <circle cx="19" cy="12" r="1.25" />
        </svg>
      </button>
      {open && !sheet && (
        <div className="tl-menu pc-menu__pop" id={id} role="menu" aria-label={title}>
          {list}
        </div>
      )}
      {open && sheet && (
        <div className="tl-veil tl-veil--sheet pc-veil" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className="tl-sheet" id={id} role="menu" aria-label={title}>
            <div className="tl-sheet__grip">
              <span className="tl-pegs tl-pegs--muted" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
            <div className="tl-sheet__head">
              <h2 className="tl-sheet__title">{title}</h2>
              <button type="button" className="tl-iconbtn" aria-label={t("close")} onClick={() => close()}>
                <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            {list}
          </div>
        </div>
      )}
    </span>
  );
}
