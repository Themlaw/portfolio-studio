/**
 * Fin d'un traitement : invalide le cache des pages publiques qui affichent
 * ce média (étiquettes « media » et projets). Le worker tourne hors requête :
 * revalidateTag n'y est pas toujours disponible ; on passe alors par une
 * requête interne vers /api/internal/revalidate, authentifiée par un jeton
 * propre au processus.
 */
import { randomBytes } from "node:crypto";

import { TAGS } from "@/lib/cache";

export const INTERNAL_TOKEN_HEADER = "x-portfolio-internal-token";

const G = globalThis as typeof globalThis & { __portfolioInternalToken?: string };

/**
 * Jeton partagé par toutes les copies du module dans ce processus (worker et route, bundles distincts) : rangé sur `globalThis`,
 * JAMAIS dans `process.env`, que tout processus enfant hériterait (ffmpeg et ffprobe lisent des fichiers envoyés).
 */
export function internalToken(): string {
  G.__portfolioInternalToken ||= randomBytes(24).toString("hex");
  return G.__portfolioInternalToken;
}

/** Port local du serveur (mémorisé à la première requête d'admin). */
export function rememberPort(port: string | null | undefined) {
  if (port && /^\d+$/.test(port)) process.env.PORTFOLIO_SELF_PORT ||= port;
}

export async function notifyMediaChanged(mediaId: number): Promise<void> {
  try {
    const { revalidateTag } = await import("next/cache");
    revalidateTag(TAGS.media, { expire: 0 });
    revalidateTag(TAGS.projects, { expire: 0 });
    return;
  } catch {
    // hors contexte de requête : requête interne ci-dessous
  }
  const port = process.env.PORT || process.env.PORTFOLIO_SELF_PORT || "3000";
  try {
    await fetch(`http://127.0.0.1:${port}/api/internal/revalidate`, {
      method: "POST",
      headers: { [INTERNAL_TOKEN_HEADER]: internalToken(), "content-type": "application/json" },
      body: JSON.stringify({ mediaId }),
    });
  } catch (error) {
    console.error(`[jobs] invalidation du cache après le média ${mediaId} impossible`, error);
  }
}

/**
 * Cadres supprimés pour de bon par la purge du worker : réglages (feuille des cadres), médias, et pages / planches dont un cadre a été
 * retiré. Même chemin que `notifyMediaChanged` (étiquettes directement si possible, sinon requête interne).
 */
export async function notifyFramesChanged(touched: { pages: number[]; projects: number[] }): Promise<void> {
  const body = { settings: true, pages: [...new Set(touched.pages)], projects: [...new Set(touched.projects)] };
  try {
    const { revalidateTag } = await import("next/cache");
    for (const tag of [TAGS.settings, TAGS.media, ...body.pages.map(TAGS.page), ...body.projects.map(TAGS.project)]) revalidateTag(tag, { expire: 0 });
    return;
  } catch {
    // hors contexte de requête : requête interne ci-dessous
  }
  const port = process.env.PORT || process.env.PORTFOLIO_SELF_PORT || "3000";
  try {
    await fetch(`http://127.0.0.1:${port}/api/internal/revalidate`, {
      method: "POST",
      headers: { [INTERNAL_TOKEN_HEADER]: internalToken(), "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch (error) {
    console.error("[corbeille] invalidation du cache après la purge des cadres impossible", error);
  }
}
