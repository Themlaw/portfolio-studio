"use client";

/**
 * Réglage « Cadre du thème sur toutes les photos » (lot 62, Admin → Thèmes, quand le thème en ligne dessine un cadre). Non par défaut :
 * le cadre du kit n'est posé que sur les photos qui le choisissent (menu « Cadre » de la barre d'une image) ; en le mettant sur Oui,
 * toutes les photos SANS choix l'ont aussi. Un choix explicite (Aucun, Bordure) passe toujours avant.
 */
import { useTranslations } from "next-intl";
import { useState } from "react";

import { saveThemeFrameAllAction } from "@/app/admin/(espace)/themes/frame-actions";

import { toast } from "./editing";

export default function PhotoFrameSetting({ initial }: { initial: boolean }) {
  const t = useTranslations("photoFrame");
  const [on, setOn] = useState(initial);
  const [busy, setBusy] = useState(false);
  const choose = async (next: boolean) => {
    if (next === on || busy) return;
    setBusy(true);
    const before = on;
    setOn(next);
    const r = await saveThemeFrameAllAction(next);
    setBusy(false);
    if (!r.ok) {
      setOn(before);
      toast(r.message, "error");
    }
  };
  return (
    <section className="tl-panel tl-form" data-testid="frame-all-setting">
      <div className="tl-setting">
        <div>
          <span className="tl-setting__label" id="frame-all">
            {t("title")}
          </span>
          <p className="tl-setting__help">{t("help")}</p>
        </div>
        <div className="tl-setting__control">
          <div className="tl-seg" role="radiogroup" aria-labelledby="frame-all">
            <button
              type="button"
              role="radio"
              aria-checked={!on}
              data-testid="frame-all-off"
              disabled={busy}
              onClick={() => choose(false)}
            >
              {t("no")}
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={on}
              data-testid="frame-all-on"
              disabled={busy}
              onClick={() => choose(true)}
            >
              {t("yes")}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
