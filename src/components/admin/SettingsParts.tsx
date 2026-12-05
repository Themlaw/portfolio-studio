"use client";

/**
 * Briques des écrans Réglages (Table lumineuse) : une ligne de réglage (`tl-setting`), un champ FR / EN, un choix d'image de la
 * médiathèque et la navigation de section. Aucune feuille de style importée ici (voir `tl-site.css`, importé par les pages).
 */
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import type { L } from "@/blocks/editor-types";
import type { AdminMediaRow } from "@/lib/admin";

import { MediaPickerDialog } from "./MediaLibrary";
import { SETTINGS_SECTIONS, type SettingsSection } from "./settings-sections";

/** Une ligne de réglage : libellé et aide à gauche, contrôle à droite. */
export function Setting({ label, help, labelId, htmlFor, error, children }: { label: string; help?: React.ReactNode; labelId?: string; htmlFor?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="tl-setting">
      <div>
        {htmlFor ? (
          <label className="tl-setting__label" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <span className="tl-setting__label" id={labelId}>
            {label}
          </span>
        )}
        {help && <p className="tl-setting__help">{help}</p>}
      </div>
      <div className="tl-setting__control">
        {children}
        {error && (
          <p className="tl-field__error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

const LANGS: { key: keyof L; label: string }[] = [
  { key: "fr", label: "FR" },
  { key: "en", label: "EN" },
];

/** Champ texte (ou zone de texte) en deux langues, avec la pastille « à traduire ». */
export function LangSetting({
  label,
  help,
  value,
  onChange,
  error,
  multiline = false,
  testId,
}: {
  label: string;
  help?: string;
  value: L | undefined;
  onChange: (next: L) => void;
  error?: string;
  multiline?: boolean;
  testId?: string;
}) {
  const t = useTranslations("fields");
  const id = useId();
  const [lang, setLang] = useState<keyof L>("fr");
  const v = value ?? { fr: "", en: "" };
  const inputId = `${id}-${lang}`;
  const shared = {
    id: inputId,
    lang,
    value: v[lang],
    "aria-invalid": error ? (true as const) : undefined,
    "data-testid": testId,
    onChange: (e: { target: { value: string } }) => onChange({ ...v, [lang]: e.target.value }),
  };
  return (
    <Setting label={label} help={help} htmlFor={inputId} error={error}>
      <div className="tl-field__top">
        <span className="tl-lang" role="group" aria-label={t("languageOf", { label })}>
          {LANGS.map((l) => (
            <button key={l.key} type="button" aria-pressed={lang === l.key} onClick={() => setLang(l.key)} title={v[l.key].trim() ? undefined : t("langMissing", { lang: l.label })}>
              {l.label}
              {!v[l.key].trim() && <span className="tl-lang__todo" aria-label={t("missing")} />}
            </button>
          ))}
        </span>
      </div>
      {multiline ? <textarea className="tl-textarea" rows={3} {...shared} /> : <input className="tl-input" type="text" {...shared} />}
    </Setting>
  );
}

/** Choix d'une image de la médiathèque (vignette, nom, Changer / Retirer). */
export function ImageSetting({ label, help, value, media, onChange, error }: { label: string; help?: string; value: number | null | undefined; media: AdminMediaRow[]; onChange: (v: number | null) => void; error?: string }) {
  const t = useTranslations("fields");
  const [open, setOpen] = useState(false);
  const current = media.find((m) => m.id === value);
  return (
    <Setting label={label} help={help} labelId="share-image-label" error={error}>
      <div className="tl-row tl-site-pick" data-testid="share-image-field">
        <span className="tl-site-pick__thumb">
          {current?.thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={current.thumb} alt="" />
          ) : (
            <span className="tl-meta">{value ? t("processing") : t("picker_image_none")}</span>
          )}
        </span>
        {value ? <span className="tl-meta tl-mono">{current?.name ?? t("picker_image_ref", { id: value })}</span> : null}
        <span className="tl-spacer" />
        <button type="button" className="tl-btn tl-btn--sm" onClick={() => setOpen(true)} aria-describedby="share-image-label">
          {value ? t("picker_image_change") : t("picker_image_choose")}
        </button>
        {value ? (
          <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" onClick={() => onChange(null)}>
            {t("remove")}
          </button>
        ) : null}
      </div>
      <MediaPickerDialog
        open={open}
        media={media.filter((m) => m.kind === "image" && m.status === "ready")}
        title={label}
        onClose={() => setOpen(false)}
        onPick={(m) => {
          onChange(m.id);
          setOpen(false);
        }}
      />
    </Setting>
  );
}

const SECTION_ICONS: Record<string, string[]> = {
  identite: ["M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0", "M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5"],
  reseaux: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
  partage: ["M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z", "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0"],
  protection: ["M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"],
  avance: ["M3 5.5A1.5 1.5 0 0 1 4.5 4h15A1.5 1.5 0 0 1 21 5.5v3A1.5 1.5 0 0 1 19.5 10h-15A1.5 1.5 0 0 1 3 8.5z", "M3 15.5A1.5 1.5 0 0 1 4.5 14h15a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z", "M7 7h.01M7 17h.01"],
};

/** Navigation de section des Réglages : une section par adresse (`?section=`). Mobile : défile à l'horizontale. */
export function SettingsNav({ current, labels, label }: { current: SettingsSection; labels: Record<SettingsSection, string>; label: string }) {
  return (
    <nav className="tl-subnav tl-site-subnav" aria-label={label} data-testid="settings-nav">
      {SETTINGS_SECTIONS.map((s) => (
        <Link key={s} href={s === "identite" ? "/admin/reglages" : `/admin/reglages?section=${s}`} aria-current={s === current ? "page" : undefined} data-testid={`settings-nav-${s}`}>
          <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {SECTION_ICONS[s].map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
          {labels[s]}
        </Link>
      ))}
    </nav>
  );
}
