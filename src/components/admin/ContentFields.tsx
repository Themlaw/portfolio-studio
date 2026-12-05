"use client";

/** Lignes de réglage `tl-setting` partagées par Pages (infos) et Projets (fiche) : libellé + aide à gauche, champ à droite. */
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

export function Setting({ label, help, htmlFor, error, children }: { label: string; help?: string; htmlFor?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className={`tl-setting${error ? " pc-setting--error" : ""}`}>
      <div>
        {htmlFor ? (
          <label className="tl-setting__label" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <span className="tl-setting__label">{label}</span>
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

export function Switch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="tl-switch">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

type L = { fr: string; en: string };

/** Champ FR / EN : un seul champ visible, commutateur de langue avec le point « à traduire ». */
export function I18nSetting({ label, help, value, onChange, error, multiline, placeholder }: { label: string; help?: string; value: L; onChange: (v: L) => void; error?: string; multiline?: boolean; placeholder?: L }) {
  const t = useTranslations("pageEditor");
  const id = useId();
  const [lang, setLang] = useState<"fr" | "en">("fr");
  const inputId = `${id}-${lang}`;
  const common = {
    id: inputId,
    lang,
    value: value[lang],
    placeholder: placeholder?.[lang],
    "aria-invalid": error ? true : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => onChange({ ...value, [lang]: e.target.value }),
  };
  return (
    <Setting label={label} help={help} htmlFor={inputId} error={error}>
      <div className="tl-field__top">
        <span className="tl-meta">{lang === "fr" ? t("langFr") : t("langEn")}</span>
        <span className="tl-lang" role="group" aria-label={t("langOf", { label })}>
          {(["fr", "en"] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>
              {l.toUpperCase()}
              {!value[l].trim() && <span className="tl-lang__todo" role="img" aria-label={t("langMissing")} />}
            </button>
          ))}
        </span>
      </div>
      {multiline ? <textarea {...common} className="tl-textarea" rows={3} /> : <input {...common} className="tl-input" />}
    </Setting>
  );
}

