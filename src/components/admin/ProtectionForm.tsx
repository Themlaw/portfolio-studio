"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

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
  useUnsavedGuard(dirty);
  const level = levelOf(value);
  const rates = RATES.includes(value.rateLimit) ? RATES : [...RATES, value.rateLimit].sort((a, b) => a - b);

  const save = () =>
    start(async () => {
      const result = await saveProtectionAction(value);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setError(null);
      setSaved(clone(value));
      toast(t("saved"));
      setTimeout(() => router.refresh(), 0);
    });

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
        <div className="a-levels" role="radiogroup" aria-label={t("levelLabel")}>
          {cards.map((l) => (
            <button
              key={l}
              type="button"
              role="radio"
              className="a-level"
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
