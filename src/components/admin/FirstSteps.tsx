"use client";

/**
 * « Premiers pas » du tableau de bord : cinq étapes qui se cochent d'après l'état réel du site (`getOnboarding`),
 * chacune avec une phrase d'explication et un lien direct. Masquable (réglage enregistré), réaffichable. Balisage Table lumineuse (`tl-panel`, `tl-list`).
 */
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useState, useTransition } from "react";

import { setOnboardingHiddenAction } from "@/app/admin/(espace)/premiers-pas-actions";
import type { Onboarding, OnboardingStep } from "@/lib/admin";

import { toast } from "./editing";

/** Textes (titre, phrase, lien) dans le catalogue `firstSteps` : `<étape>_title`, `<étape>_text`, `<étape>_cta`. */
const HREFS: Record<OnboardingStep["key"], string> = {
  theme: "/admin/themes",
  project: "/admin/pages#projets",
  page: "/admin/pages",
  publish: "/admin/pages",
  about: "/admin/reglages",
};

/** `emphasis` : premier usage, l'étape en cours porte le bouton primaire de la vue (sinon c'est « Modifier la page d'accueil »). */
export default function FirstSteps({ onboarding, emphasis = false }: { onboarding: Onboarding; emphasis?: boolean }) {
  const t = useTranslations("firstSteps");
  const [hidden, setHidden] = useState(onboarding.hidden);
  const [pending, start] = useTransition();
  const left = onboarding.steps.filter((s) => !s.done).length;
  const change = (next: boolean) => {
    setHidden(next);
    start(async () => {
      const r = await setOnboardingHiddenAction(next);
      if (!r.ok) {
        setHidden(!next);
        toast(r.message, "error");
      }
    });
  };
  if (hidden) {
    return (
      <div className="tl-panel tl-dash-show" data-testid="first-steps-show">
        <button type="button" className="tl-link tl-linkbtn" disabled={pending} onClick={() => change(false)}>
          {t("show")}
        </button>
      </div>
    );
  }
  const total = onboarding.steps.length;
  const done = total - left;
  // Étape en cours : la première qui reste à faire (bouton primaire) ; les suivantes sont numérotées en clair.
  const current = onboarding.steps.findIndex((s) => !s.done);
  return (
    <section className="tl-panel" aria-labelledby="premiers-pas" data-testid="first-steps">
      <div className="tl-panel__head">
        <h2 className="tl-panel__title" id="premiers-pas">
          {t("title")}
        </h2>
        {left === 0 && (
          <span className="tl-meta" data-testid="first-steps-count">
            {t("allDone")}
          </span>
        )}
        <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" disabled={pending} onClick={() => change(true)}>
          {t("hide")}
        </button>
      </div>
      <div className="tl-panel__body">
        <div className="tl-meter">
          <span data-testid={left === 0 ? undefined : "first-steps-count"}>{t("progress", { done, total })}</span>
          <span className={`tl-progress${left === 0 ? " tl-progress--ok" : ""}`} role="progressbar" aria-valuenow={done} aria-valuemin={0} aria-valuemax={total} aria-label={t("progressLabel")}>
            <i style={{ width: `${(done / total) * 100}%` }} />
          </span>
        </div>
      </div>
      <ol className="tl-list tl-list--steps" style={{ borderTop: "1px solid var(--border)" }}>
        {onboarding.steps.map((s, i) => (
          <li key={s.key} className="tl-item" data-step={s.key} data-done={s.done || undefined} aria-current={i === current ? "step" : undefined}>
            <span className={`tl-item__lead${s.done ? " tl-item__lead--done" : i === current ? "" : " tl-item__lead--plain"}`} aria-hidden="true">
              {s.done ? (
                <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M5 12.5l4.5 4.5L19 7.5" />
                </svg>
              ) : (
                i + 1
              )}
            </span>
            <div>
              <span className="tl-item__title tl-item__title--wrap">
                {s.done ? <Link href={HREFS[s.key]}>{t(`${s.key}_title`)}</Link> : t(`${s.key}_title`)}
                {s.done && <span className="tl-sr"> {t("doneSr")}</span>}
              </span>
              <p className="tl-item__meta tl-item__meta--wrap">{t(`${s.key}_text`)}</p>
            </div>
            {s.done ? (
              <span className="tl-status tl-status--ok tl-status--plain">{t("done")}</span>
            ) : (
              <Link className={`tl-btn tl-btn--sm${emphasis && i === current ? " tl-btn--primary" : ""}`} href={HREFS[s.key]}>
                {t(`${s.key}_cta`)}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
