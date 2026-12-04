"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useTransition } from "react";

/** « Réessayer » d'un bloc en échec du tableau de bord : relit la page (les autres blocs restent tels quels) ; `aria-busy` sur le bloc le temps de la relance. */
export default function DashboardRetry({ panelId }: { panelId: string }) {
  const t = useTranslations("dashboard");
  const router = useRouter();
  const [pending, start] = useTransition();
  useEffect(() => {
    if (!pending) document.getElementById(panelId)?.removeAttribute("aria-busy");
  }, [pending, panelId]);
  const retry = () => {
    document.getElementById(panelId)?.setAttribute("aria-busy", "true");
    start(() => {
      router.refresh();
    });
  };
  return (
    <button type="button" className="tl-btn tl-btn--sm" disabled={pending} data-testid="dash-retry" onClick={retry}>
      {t("retry")}
    </button>
  );
}
