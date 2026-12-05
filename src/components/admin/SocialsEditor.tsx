"use client";

/**
 * Liste des réseaux dans l'admin (écran Réglages, panneau En-tête / Pied de
 * l'éditeur visuel). Ajouter et modifier passent par le MÊME choix de réseau
 * que la toile (`SocialPicker` : réseaux classiques, « Autre lien », adresse
 * reconnue) ; liens « à compléter » signalés, jamais publiés.
 */
import { useTranslations } from "next-intl";
import { useState } from "react";

import SocialIcon from "@/components/SocialIcon";
import SocialPicker, { type SocialPickerClasses } from "@/components/SocialPicker";
import { editedKind, isPlaceholderHref, socialKind, type SocialItem } from "@/lib/site-schema";

const CLASSES: SocialPickerClasses = {
  title: "a-sp-title",
  grid: "a-sp-grid",
  form: "a-sp-form",
  field: "a-sp-field",
  hint: "a-sp-hint",
  error: "tl-field__error",
  button: "tl-btn tl-btn--primary tl-btn--sm",
  back: "tl-btn tl-btn--quiet tl-btn--sm a-sp-back",
};

const MAX = 12;

export default function SocialsEditor({
  items,
  onChange,
  errors = {},
  error,
  disabled = false,
}: {
  items: SocialItem[];
  onChange: (next: SocialItem[]) => void;
  /** Erreurs par chemin `<index>.href` / `<index>.label` (validation serveur). */
  errors?: Record<string, string | undefined>;
  error?: string;
  disabled?: boolean;
}) {
  const t = useTranslations("socials");
  /** « add » : nouveau réseau ; un nombre : modification de ce lien. */
  const [open, setOpen] = useState<"add" | number | null>(null);
  const moved = (from: number, to: number) => {
    const next = items.slice();
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    return next;
  };
  const ICON = {
    edit: ["M4 20h4l10-10-4-4L4 16z", "M13 7l4 4"],
    up: ["M12 19V5", "M6 11l6-6 6 6"],
    down: ["M12 5v14", "M6 13l6 6 6-6"],
    remove: ["M6 6l12 12M18 6L6 18"],
    plus: ["M12 5v14M5 12h14"],
  };
  const ico = (d: string[]) => (
    <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.map((x) => (
        <path key={x} d={x} />
      ))}
    </svg>
  );
  return (
    <div className="tl-stack tl-socials" style={{ gap: "var(--space-4)" }} data-testid="socials-editor">
      {items.length === 0 && (
        <div className="tl-noresult" data-testid="socials-empty">
          <p className="tl-noresult__title">{t("none")}</p>
        </div>
      )}
      {items.length > 0 && (
        <ol className="tl-panel tl-list" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {items.map((s, i) => {
            const placeholder = isPlaceholderHref(s.href);
            const err = errors[`${i}.href`] ?? errors[`${i}.label`];
            return (
              <li key={`${i}-${s.href}`} data-social-row={i} className="tl-socials__row">
                <div className="tl-item">
                  <span className="tl-item__lead tl-item__lead--plain" aria-hidden="true">
                    <SocialIcon kind={s.kind} label={s.label} href={s.href} />
                  </span>
                  <span style={{ minWidth: 0 }}>
                    <span className="tl-item__title">{s.label}</span>
                    <span className="tl-item__meta tl-mono">{placeholder ? t("missingHref") : s.href.replace(/^mailto:/, "")}</span>
                    {placeholder && (
                      <span className="tl-field__error" data-testid="social-placeholder">
                        {t("placeholder")}
                      </span>
                    )}
                    {err && <span className="tl-field__error">{err}</span>}
                  </span>
                  <span className="tl-item__side">
                    <button type="button" className="tl-iconbtn tl-iconbtn--sm" aria-label={t("editLabel", { label: s.label })} title={t("edit")} disabled={disabled} aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
                      {ico(ICON.edit)}
                    </button>
                    <button type="button" className="tl-iconbtn tl-iconbtn--sm" aria-label={t("moveUp", { label: s.label })} disabled={disabled || i === 0} onClick={() => onChange(moved(i, i - 1))}>
                      {ico(ICON.up)}
                    </button>
                    <button type="button" className="tl-iconbtn tl-iconbtn--sm" aria-label={t("moveDown", { label: s.label })} disabled={disabled || i === items.length - 1} onClick={() => onChange(moved(i, i + 1))}>
                      {ico(ICON.down)}
                    </button>
                    <button
                      type="button"
                      className="tl-iconbtn tl-iconbtn--sm"
                      aria-label={t("remove", { label: s.label })}
                      disabled={disabled}
                      onClick={() => {
                        setOpen(null);
                        onChange(items.filter((_, j) => j !== i));
                      }}
                    >
                      {ico(ICON.remove)}
                    </button>
                  </span>
                </div>
                {open === i && (
                  <div className="a-sp-panel">
                    <SocialPicker
                      mode="edit"
                      editLabel
                      initialHref={s.href}
                      initialLabel={s.label}
                      classes={CLASSES}
                      onDone={({ href, label }) => {
                        const kind = editedKind(s.kind, href);
                        onChange(items.map((x, j) => (j === i ? { label: label || x.label, href, ...(kind ? { kind } : {}) } : x)));
                        setOpen(null);
                      }}
                    />
                    <button type="button" className="tl-btn tl-btn--quiet tl-btn--sm" onClick={() => setOpen(null)}>
                      {t("cancel")}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {error && <p className="tl-field__error">{error}</p>}
      {open === "add" ? (
        <div className="a-sp-panel">
          <SocialPicker
            mode="add"
            classes={CLASSES}
            onDone={({ href, label, network }) => {
              onChange([...items, { label, href, kind: socialKind(network, href) }]);
              setOpen(null);
            }}
          />
          <button type="button" className="tl-btn tl-btn--quiet tl-btn--sm" onClick={() => setOpen(null)}>
            {t("cancel")}
          </button>
        </div>
      ) : (
        <div className="tl-row">
          <button type="button" className="tl-btn tl-btn--sm" data-testid="social-add" disabled={disabled || items.length >= MAX} onClick={() => setOpen("add")}>
            {ico(ICON.plus)}
            {t("addLabel")}
          </button>
          <span className="tl-meta">{t("count", { n: items.length, max: MAX })}</span>
        </div>
      )}
    </div>
  );
}
