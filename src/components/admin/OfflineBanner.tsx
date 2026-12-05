"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useSyncExternalStore } from "react";

import "@/app/admin/tl-access.css";

import { toast } from "./editing";

/** Durée du message « de nouveau en ligne » (décision 6 : information 6 s). */
const BACK_MS = 6000;

const subscribe = (onChange: () => void) => {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
};

const Ico = ({ d }: { d: string[] }) => (
  <svg className="tl-ico--20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((p) => (
      <path key={p} d={p} />
    ))}
  </svg>
);

/**
 * Bandeau de réseau (B19, planches 11-Erreurs-hors-ligne et 11-Erreurs-etats) : « Tu es hors ligne » tant que le navigateur se dit
 * hors ligne (`navigator.onLine` + événements `online` / `offline`), puis « Tu es de nouveau en ligne » 6 s avec le toast
 * « Connexion rétablie ». Rien n'est rendu en ligne : aucun effet sur les écrans, aucun appel réseau tant que « Réessayer » n'est pas cliqué.
 */
export default function OfflineBanner() {
  const t = useTranslations("errors");
  // Serveur et première hydratation : en ligne (aucun bandeau).
  const browserOnline = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  // « Réessayer » a joint le serveur alors que le navigateur se croit encore hors ligne ; un nouvel événement `offline` annule.
  const [reached, setReached] = useState(false);
  const online = browserOnline || reached;
  const [back, setBack] = useState(false);
  const [checking, setChecking] = useState(false);

  // Le retour du réseau (événement `online`, ou « Réessayer » qui le déclenche) ouvre le message de retour, le toast et la minuterie ;
  // `offline` les annule. Tout se passe dans des rappels d'événements.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const goOnline = () => {
      clearTimeout(timer);
      setBack(true);
      toast(t("onlineToast"));
      timer = setTimeout(() => setBack(false), BACK_MS);
    };
    const goOffline = () => {
      clearTimeout(timer);
      setBack(false);
      setReached(false);
    };
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [t]);

  /** « Réessayer » : une requête légère pour la même origine ; le navigateur ne prévient pas toujours du retour du réseau. */
  async function retry() {
    setChecking(true);
    try {
      await fetch("/favicon.ico", { method: "HEAD", cache: "no-store" });
      setReached(true);
      window.dispatchEvent(new Event("online"));
    } catch {
      // Toujours hors ligne : le bandeau reste.
    }
    setChecking(false);
  }

  if (!online) {
    return (
      <div className="tl-banner tl-banner--warn tl-banner--bar" role="status" data-testid="hors-ligne">
        <Ico d={["M3 3l18 18", "M8.5 8.5A10 10 0 0 0 2 11.5", "M12 7a14 14 0 0 1 10 4.5", "M5 15a10 10 0 0 1 5.2-2.8", "M12 19h.01"]} />
        <div className="tl-banner__body">
          <b>{t("offlineTitle")}</b>
          <p>{t("offlineText")}</p>
        </div>
        <button type="button" className="tl-btn tl-btn--sm" onClick={retry} disabled={checking}>
          {t("retry")}
        </button>
      </div>
    );
  }
  if (back) {
    return (
      <div className="tl-banner tl-banner--ok tl-banner--bar" role="status" data-testid="de-nouveau-en-ligne">
        <Ico d={["M5 12.5l4.5 4.5L19 7.5"]} />
        <div className="tl-banner__body">
          <b>{t("onlineTitle")}</b>
          <p>{t("onlineText")}</p>
        </div>
      </div>
    );
  }
  return null;
}
