"use client";

/**
 * Petits contrôles de l'éditeur de thème guidé (lot 61) : réglette, « Affiner (avancé) » repliable avec son compteur de réglages
 * modifiés, choix à boutons.
 */
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";

export function Slider({
  label,
  help,
  min,
  max,
  step,
  value,
  unit,
  onChange,
}: {
  label: string;
  help?: string;
  min: number;
  max: number;
  step: number;
  value: number | null;
  unit: string;
  onChange: (v: number) => void;
}) {
  const t = useTranslations("guide");
  const id = useId();
  const v = value ?? min;
  return (
    <div className="tl-field a-slider">
      <label htmlFor={id}>
        {label}
        <output htmlFor={id} className="tl-mono">
          {value === null ? t("custom") : `${v}${unit}`}
        </output>
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={v} onChange={(e) => onChange(Number(e.target.value))} />
      {help && <p className="tl-help">{help}</p>}
    </div>
  );
}

export const clampMax = (v: string): number | null => {
  const m = /^clamp\(([\d.]+)rem,\s*(\d+)vw,\s*([\d.]+)rem\)$/.exec(v);
  return m ? parseFloat(m[3]) : null;
};

/** Réglages avancés d'une étape : replié par défaut, avec le compteur de ce qui s'écarte du standard. */
export function Advanced({ id, count, hint, children, title }: { id: string; count: number; hint?: ReactNode; children: ReactNode; title?: string }) {
  const t = useTranslations("guide");
  return (
    <details className="a-adv" data-testid={`adv-${id}`}>
      <summary>
        <span className="a-adv-title">{title ?? t("advanced")}</span>
        <span className="a-adv-count" data-count={count} data-testid={`adv-${id}-count`}>
          {/* « 3 réglages modifiés » : ce que l'artiste a écarté du réglage standard ou du calcul automatique. */}
          {t("changedCount", { count })}
        </span>
      </summary>
      <div className="a-adv-body">
        {hint && <p className="tl-help">{hint}</p>}
        {children}
      </div>
    </details>
  );
}

/** Choix parmi quelques crans (boutons exclusifs). `current` : le cran marqué (absent : aucun, réglage précis conservé). */
export function Levels({
  label,
  levels,
  current,
  onPick,
  testId,
}: {
  label: string;
  levels: readonly { id: string; label: string }[];
  current: number | null;
  onPick: (index: number) => void;
  testId: string;
}) {
  return (
    <div className="tl-seg a-levels" role="group" aria-label={label} data-testid={testId}>
      {levels.map((l, i) => (
        <button key={l.id} type="button" aria-pressed={current === i} data-level={l.id} onClick={() => onPick(i)}>
          {l.label}
        </button>
      ))}
    </div>
  );
}
