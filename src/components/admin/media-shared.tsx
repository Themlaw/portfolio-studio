"use client";

/** Briques communes de la médiathèque (grille de la page, sélecteur d'image) : libellés d'état et liste locale synchronisée. */
import type { useTranslations } from "next-intl";
import { useCallback, useState } from "react";

import type { AdminMediaRow } from "@/lib/admin";

type T = ReturnType<typeof useTranslations>;

/** Libellé d'état d'un média (catalogue `media` : `status_<état>`). */
export const statusLabel = (status: AdminMediaRow["status"], t: T): string => t(`status_${status}`);

/** État lisible ; une vidéo en conversion affiche son avancement. */
export function stateLabel(m: AdminMediaRow, t: T): string {
  if (m.status === "processing" && m.kind === "video") return m.progress ? t("convertingProgress", { progress: m.progress }) : t("conversionWaiting");
  if (m.status === "processing" && m.kind === "pdf") return t("pagePreviews");
  return statusLabel(m.status, t);
}

/** Liste locale synchronisée avec la liste serveur, plus les mises à jour du suivi. */
export function useMediaState(initial: AdminMediaRow[]) {
  const [media, setMedia] = useState(initial);
  const [initialKey, setInitialKey] = useState(initial);
  if (initial !== initialKey) {
    setInitialKey(initial);
    setMedia(initial);
  }
  const merge = useCallback((rows: AdminMediaRow[]) => {
    setMedia((list) => {
      const byId = new Map(rows.map((r) => [r.id, r]));
      const known = new Set(list.map((m) => m.id));
      return [...rows.filter((r) => !known.has(r.id)), ...list.map((m) => byId.get(m.id) ?? m)];
    });
  }, []);
  return { media, merge };
}
