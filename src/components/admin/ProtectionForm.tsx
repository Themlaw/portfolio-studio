"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type KeyboardEvent } from "react";

import { saveProtectionAction } from "@/app/admin/(espace)/reglages/actions";
import { LEVELS, MAX_WIDTHS, PRESETS, levelOf, type Level, type Protection } from "@/lib/protection/settings";

import { clone, SaveBar, same, toast, useUnsavedGuard } from "./editing";

const SWITCHES = ["blockAiBots", "noImageSearch", "tdmReservation", "visitorPass", "noRightClick", "allowEmbedding", "rightsNotice"] as const;
const RATES = [0, 120, 240, 600, 1200];

/**
 * « Protection des images » (lot 140) : un niveau (Ouvert, Standard, Renforcé) puis le détail de chaque réglage, avec une phrase qui dit
 * ce qu'il fait et ce qu'il ne fait pas. Modifier un réglage fait passer le niveau à « Personnalisé ». L'enregistrement est immédiat sur le site.
 */
export default function ProtectionForm({ initial }: { initial: Protection }) {
  const router = useRouter();
  const t = useTranslations("protection");
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(() => clone(initial));
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const dirty = !same(value, saved);
  const level = levelOf(value);
  /** Flèches : on passe au niveau suivant ou précédent (un seul arrêt de tabulation sur le groupe, comme un groupe de boutons radio). */
  const onLevelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const presets = LEVELS as readonly Exclude<Level, "custom">[];
    const at = presets.indexOf(level as Exclude<Level, "custom">);
    const next = presets[at < 0 ? (dir > 0 ? 0 : presets.length - 1) : (at + dir + presets.length) % presets.length];
    setValue({ ...PRESETS[next] });
    e.currentTarget.querySelector<HTMLElement>(`[data-testid="protection-level-${next}"]`)?.focus();
  };
  const rates = RATES.includes(value.rateLimit) ? RATES : [...RATES, value.rateLimit].sort((a, b) => a - b);

  /** Enregistre et dit si c'est fait (aussi appelé par « Enregistrer et quitter »). */
  const persist = async (): Promise<boolean> => {
    const result = await saveProtectionAction(value);
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    setError(null);
    setSaved(clone(value));
    toast(t("saved"));
    setTimeout(() => router.refresh(), 0);
    return true;
  };
  const save = () =>
    start(async () => {
      await persist();
    });
  useUnsavedGuard(dirty, undefined, { object: t("title"), save: persist });

  const cards: Level[] = [...LEVELS, "custom"];

  return (
    <form
      className="a-form"
      data-testid="protection-form"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <section className="a-panel" aria-labelledby="s-protection">
        <h2 id="s-protection">{t("title")}</h2>
        <p className="a-help">{t("intro")}</p>
        <p className="a-notice" role="note" data-testid="protection-honest">
          {t("honest")}
        </p>
        <div className="a-levels" role="radiogroup" aria-label={t("levelLabel")} onKeyDown={onLevelKey}>
          {cards.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              className="a-level"
              tabIndex={level === l ? 0 : -1}
              aria-checked={level === l}
              aria-disabled={l === "custom" && level !== "custom" ? true : undefined}
              data-testid={`protection-level-${l}`}
              onClick={() => l !== "custom" && setValue({ ...PRESETS[l] })}
            >
              <strong>{t(`level.${l}.name`)}</strong>
              <span>{t(`level.${l}.help`)}</span>
            </button>
          ))}
        </div>

        <div className="a-protection-list">
          {SWITCHES.map((field) => (
            <div className="a-protection-row" key={field}>
              <button
                type="button"
                className="a-switch"
                role="switch"
                aria-checked={value[field]}
                aria-describedby={`prot-help-${field}`}
                data-testid={`protection-switch-${field}`}
                onClick={() => setValue((v) => ({ ...v, [field]: !v[field] }))}
              >
                <span className="a-switch-track" aria-hidden="true">
                  <span />
                </span>
                {t(`fields.${field}.label`)}
              </button>
              <p className="a-help" id={`prot-help-${field}`}>
                {t(`fields.${field}.help`)}
              </p>
            </div>
          ))}
          <div className="a-protection-row">
            <label className="a-field-label" htmlFor="prot-rate">
              {t("fields.rateLimit.label")}
            </label>
            <select id="prot-rate" className="a-input" aria-describedby="prot-help-rateLimit" data-testid="protection-rate" value={value.rateLimit} onChange={(e) => setValue((v) => ({ ...v, rateLimit: Number(e.target.value) }))}>
              {rates.map((r) => (
                <option key={r} value={r}>
                  {r === 0 ? t("rateNone") : t("ratePerMinute", { count: r })}
                </option>
              ))}
            </select>
            <p className="a-help" id="prot-help-rateLimit">
              {t("fields.rateLimit.help")}
            </p>
          </div>
          <div className="a-protection-row">
            <label className="a-field-label" htmlFor="prot-width">
              {t("fields.maxWidth.label")}
            </label>
            <select id="prot-width" className="a-input" aria-describedby="prot-help-maxWidth" data-testid="protection-maxwidth" value={value.maxWidth} onChange={(e) => setValue((v) => ({ ...v, maxWidth: Number(e.target.value) as Protection["maxWidth"] }))}>
              {MAX_WIDTHS.map((w) => (
                <option key={w} value={w}>
                  {t("widthPx", { px: w })}
                </option>
              ))}
            </select>
            <p className="a-help" id="prot-help-maxWidth">
              {t("fields.maxWidth.help")}
            </p>
          </div>
        </div>
      </section>
      <SaveBar dirty={dirty} saving={saving} onSave={save} error={error} testId="protection-save" />
    </form>
  );
}
