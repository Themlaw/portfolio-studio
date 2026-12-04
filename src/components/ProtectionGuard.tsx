"use client";

/**
 * Protection des images côté navigateur (lot 140), site public seulement. Rien dans le HTML en cache : tout se décide au montage.
 *
 *  - `noRightClick` : clic droit, glisser et appui long refusés sur les images, vidéos et canvas du site ; `data-protect-media` sur <html>
 *    (src/app/media-frame.css retire la sélection, le glisser-déposer natif et le menu d'appui long). Ni clic gauche, ni clavier, ni
 *    glisser d'un carrousel (événements pointeur) ne sont touchés. Jamais dans un cadre (toile de l'éditeur, aperçu de thème), jamais
 *    pour l'artiste connectée (cookie indicateur `portfolio-admin`).
 *  - `visitorPass` : si une image du site est refusée parce que le pass a expiré (onglet resté ouvert plus de 12 à 24 h), la route
 *    /api/pass le renouvelle, puis l'image est rechargée, une seule fois. Le pass est aussi renouvelé au retour sur un onglet resté
 *    longtemps caché.
 */
import { useEffect } from "react";

const ADMIN_HINT_COOKIE = "portfolio-admin";
const MEDIA_SELECTOR = "img, video, canvas, picture";
const RENEW_AFTER_MS = 6 * 3600_000;

const hasCookie = (name: string) => document.cookie.split("; ").some((c) => c.startsWith(`${name}=`));

function mediaAt(event: MouseEvent): boolean {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  // Un lien (image cliquable comprise) garde son menu : « ouvrir dans un nouvel onglet », « copier le lien ».
  if (target.closest("a[href]")) return false;
  if (target.closest(MEDIA_SELECTOR)) return true;
  // Une image recouverte par un cadre ou une couche : on regarde tout ce qui se trouve sous le pointeur, sauf un champ.
  if (target.closest("input, textarea, select, [contenteditable]")) return false;
  return document.elementsFromPoint(event.clientX, event.clientY).some((el) => el.matches(MEDIA_SELECTOR));
}

/** Recharge un média refusé : les sources d'un <picture> ou d'une vidéo et l'élément lui-même sont reposés (le navigateur refait la requête). */
function reload(el: HTMLImageElement | HTMLVideoElement | HTMLSourceElement) {
  const parent = el.parentElement;
  const sources = parent && (parent.tagName === "PICTURE" || parent.tagName === "VIDEO") ? [...parent.querySelectorAll("source")] : [];
  for (const node of [...sources, el]) {
    const srcset = node.getAttribute("srcset");
    if (srcset !== null) {
      node.removeAttribute("srcset");
      setTimeout(() => node.setAttribute("srcset", srcset), 0);
    }
    const src = node.getAttribute("src");
    if (src) setTimeout(() => node.setAttribute("src", src), 0);
  }
  if (el instanceof HTMLVideoElement || el instanceof HTMLSourceElement) {
    const video = el instanceof HTMLVideoElement ? el : el.closest("video");
    if (video) setTimeout(() => video.load(), 0);
  }
}

/** Média du site refusé : l'élément concerné (image, vidéo, ou la vidéo d'une source en erreur). */
function failedMedia(target: EventTarget | null): HTMLImageElement | HTMLVideoElement | null {
  if (target instanceof HTMLImageElement) return target;
  if (target instanceof HTMLVideoElement) return target;
  if (target instanceof HTMLSourceElement) return target.closest("video") ?? (target.closest("picture")?.querySelector("img") ?? null);
  return null;
}

const urlOf = (el: HTMLImageElement | HTMLVideoElement): string => {
  if (el instanceof HTMLImageElement) return el.currentSrc || el.src;
  return el.currentSrc || el.querySelector("source")?.src || el.src;
};

/** Délai demandé par le serveur (en-tête Retry-After, en secondes), borné à 10 s. */
const retryDelay = (res: Response): number => Math.min(10, Math.max(1, Number(res.headers.get("retry-after")) || 1)) * 1000;

export default function ProtectionGuard({ noRightClick, visitorPass, rateLimited }: { noRightClick: boolean; visitorPass: boolean; rateLimited: boolean }) {
  useEffect(() => {
    if (!noRightClick || window.parent !== window || hasCookie(ADMIN_HINT_COOKIE)) return;
    const root = document.documentElement;
    root.setAttribute("data-protect-media", "");
    const onContext = (e: MouseEvent) => {
      if (mediaAt(e)) e.preventDefault();
    };
    const onDrag = (e: DragEvent) => {
      const t = e.target;
      if (t instanceof Element && (t.matches(MEDIA_SELECTOR) || t.querySelector(MEDIA_SELECTOR))) e.preventDefault();
    };
    document.addEventListener("contextmenu", onContext);
    document.addEventListener("dragstart", onDrag);
    return () => {
      root.removeAttribute("data-protect-media");
      document.removeEventListener("contextmenu", onContext);
      document.removeEventListener("dragstart", onDrag);
    };
  }, [noRightClick]);

  useEffect(() => {
    if ((!visitorPass && !rateLimited) || window.parent !== window) return;
    let last = Date.now();
    let renewing: Promise<void> | null = null;
    const renew = () => {
      renewing ??= fetch("/api/pass", { credentials: "same-origin", cache: "no-store" })
        .then(() => undefined)
        .catch(() => undefined)
        .finally(() => {
          last = Date.now();
          renewing = null;
        });
      return renewing;
    };
    const onError = (e: Event) => {
      const el = failedMedia(e.target);
      if (!el || el.dataset.passRetry) return;
      const url = urlOf(el);
      if (!url.includes("/media/")) return;
      el.dataset.passRetry = "1";
      // Quelle est la réponse ? 429 : on réessaie une fois après le délai demandé ; sinon le pass est renouvelé, puis le média rechargé.
      void fetch(url, { method: "HEAD", credentials: "same-origin", cache: "no-store" })
        .then(async (res) => {
          if (res.status === 429) await new Promise((done) => setTimeout(done, retryDelay(res)));
          else if (visitorPass) await renew();
          reload(el);
        })
        .catch(() => undefined);
    };
    // Un chargement réussi rend son droit à un nouvel essai : un pass qui expire une seconde fois est rattrapé aussi.
    const onLoad = (e: Event) => {
      const el = e.target;
      if (el instanceof HTMLElement && el.dataset.passRetry) delete el.dataset.passRetry;
    };
    const onVisible = () => {
      if (visitorPass && document.visibilityState === "visible" && Date.now() - last > RENEW_AFTER_MS) void renew();
    };
    document.addEventListener("error", onError, true);
    document.addEventListener("load", onLoad, true);
    document.addEventListener("loadeddata", onLoad, true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("error", onError, true);
      document.removeEventListener("load", onLoad, true);
      document.removeEventListener("loadeddata", onLoad, true);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [visitorPass, rateLimited]);

  return null;
}
