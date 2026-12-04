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
  if (target.closest(MEDIA_SELECTOR)) return true;
  // Une image recouverte par un cadre ou une couche : on regarde tout ce qui se trouve sous le pointeur, sauf un lien ou un champ.
  if (target.closest("a[href], input, textarea, select, [contenteditable]")) return false;
  return document.elementsFromPoint(event.clientX, event.clientY).some((el) => el.matches(MEDIA_SELECTOR));
}

/** Recharge une image refusée : les sources d'un <picture> et l'image elle-même sont reposées (le navigateur refait la requête). */
function reload(img: HTMLImageElement) {
  const sources = img.parentElement?.tagName === "PICTURE" ? [...img.parentElement.querySelectorAll("source")] : [];
  for (const el of [...sources, img]) {
    const srcset = el.getAttribute("srcset");
    if (srcset !== null) {
      el.removeAttribute("srcset");
      setTimeout(() => el.setAttribute("srcset", srcset), 0);
    }
  }
  const src = img.getAttribute("src");
  if (src) setTimeout(() => img.setAttribute("src", src), 0);
}

export default function ProtectionGuard({ noRightClick, visitorPass }: { noRightClick: boolean; visitorPass: boolean }) {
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
    if (!visitorPass || window.parent !== window) return;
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
      const img = e.target;
      if (!(img instanceof HTMLImageElement) || img.dataset.passRetry) return;
      if (!(img.currentSrc || img.src).includes("/media/")) return;
      img.dataset.passRetry = "1";
      void renew().then(() => reload(img));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible" && Date.now() - last > RENEW_AFTER_MS) void renew();
    };
    document.addEventListener("error", onError, true);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("error", onError, true);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [visitorPass]);

  return null;
}
