"use client";

/**
 * Menu des écrans Thèmes : déclencheur « … » (icône) ou bouton à libellé (« Kit Photoshop »), menu `tl-menu` ancré en bureau,
 * feuille du bas (`tl-sheet`) sous 56 rem. Échap ferme, flèches naviguent, le focus revient au déclencheur.
 * Les entrées sont des boutons ou de vrais liens (`download` possible : l'archive s'enregistre sans quitter la page).
 */
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";

const PATHS: Record<string, string[]> = {
  eye: [
    "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z",
    "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
  ],
  pencil: ["M4 20h4l10-10-4-4L4 16z", "M13 7l4 4"],
  download: ["M12 4v12", "M7 11l5 5 5-5", "M4 20h16"],
  upload: ["M12 16V4", "M7 9l5-5 5 5", "M4 16v4h16v-4"],
  trash: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13"],
  wait: ["M21 12a9 9 0 1 1-3-6.7", "M21 4v5h-5"],
};

export function ThemeIcon({ name }: { name: string }) {
  return (
    <svg
      className="tl-ico"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {(PATHS[name] ?? []).map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export type ThemeMenuItem = {
  key: string;
  label: string;
  icon?: string;
  /** Lien (sinon bouton). */
  href?: string;
  download?: string;
  onSelect?: () => void;
  danger?: boolean;
  disabled?: boolean;
  testId?: string;
  /** Phrase d'aide sous le libellé (lecteurs d'écran : `title`). */
  help?: string;
};

export default function ThemeMenu({
  label,
  title,
  items,
  testId,
  trigger,
  align = "start",
  disabled,
}: {
  label: string;
  title: string;
  items: ThemeMenuItem[];
  testId?: string;
  /** Absent : bouton « … ». Présent : bouton quiet avec ce libellé et un chevron. */
  trigger?: { text: string; icon?: string };
  align?: "start" | "end";
  disabled?: boolean;
}) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [sheet, setSheet] = useState(false);
  const root = useRef<HTMLSpanElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) btn.current?.focus();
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
    if (open)
      root.current
        ?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')
        ?.focus();
  }, [open, sheet]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) return;
    const els = [
      ...(root.current?.querySelectorAll<HTMLElement>(
        '[role="menuitem"]:not(:disabled)',
      ) ?? []),
    ];
    if (els.length === 0) return;
    e.preventDefault();
    const at = els.indexOf(document.activeElement as HTMLElement);
    els[
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? els.length - 1
          : (at + (e.key === "ArrowDown" ? 1 : -1) + els.length) % els.length
    ].focus();
  };

  const list = items.map((it) => {
    const cls = `${sheet ? "tl-sheet__link" : "tl-menu__item"}${it.danger ? " tl-menu__item--danger" : ""}`;
    const body = (
      <>
        {it.icon && <ThemeIcon name={it.icon} />}
        {it.label}
      </>
    );
    if (it.href)
      return (
        <a
          key={it.key}
          href={it.href}
          download={it.download}
          className={cls}
          role="menuitem"
          data-testid={it.testId}
          title={it.help}
          onClick={() => {
            setOpen(false);
            it.onSelect?.();
          }}
        >
          {body}
        </a>
      );
    return (
      <button
        key={it.key}
        type="button"
        className={cls}
        role="menuitem"
        disabled={it.disabled}
        data-testid={it.testId}
        title={it.help}
        onClick={() => {
          setOpen(false);
          it.onSelect?.();
        }}
      >
        {body}
      </button>
    );
  });

  return (
    <span className="th-menu" ref={root} onKeyDown={onKeyDown}>
      <button
        ref={btn}
        type="button"
        className={trigger ? "tl-btn tl-btn--quiet" : "tl-iconbtn"}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={trigger ? undefined : label}
        disabled={disabled}
        data-testid={testId}
        onClick={() => {
          setSheet(window.matchMedia("(max-width: 56rem)").matches);
          setOpen((o) => !o);
        }}
      >
        {trigger ? (
          <>
            {trigger.icon && (
              <svg
                className="tl-ico"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3l9 5-9 5-9-5z" />
                <path d="M3 13l9 5 9-5" />
              </svg>
            )}
            {trigger.text}
            <svg
              className="tl-ico"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M6 9l6 6 6-6" />
            </svg>
          </>
        ) : (
          <svg
            className="tl-ico"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="5" cy="12" r="1.25" />
            <circle cx="12" cy="12" r="1.25" />
            <circle cx="19" cy="12" r="1.25" />
          </svg>
        )}
      </button>
      {open && !sheet && (
        <div
          className={`tl-menu th-menu__pop th-menu__pop--${align}`}
          id={id}
          role="menu"
          aria-label={title}
        >
          {list}
        </div>
      )}
      {open && sheet && (
        <div
          className="tl-veil tl-veil--sheet th-veil"
          onMouseDown={(e) => e.target === e.currentTarget && close()}
        >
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
              <button
                type="button"
                className="tl-iconbtn"
                aria-label={t("close")}
                onClick={() => close()}
              >
                <svg
                  className="tl-ico"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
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
