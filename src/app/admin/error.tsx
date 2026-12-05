"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { AccessBrand, Punch } from "@/components/admin/AccessParts";

import "./tl-access.css";

/**
 * Dernier filet de l'admin (planche 11-Erreurs-etats, « Erreur totale ») : une erreur que la coquille n'a pas pu retenir (le
 * layout de l'espace connecté lui-même, la connexion, l'éditeur). Page nue, AUTONOME : ni catalogue, ni contexte d'envoi, ni
 * toasts ; les textes sont en dur, français ou anglais selon `document.documentElement.lang`.
 * (Next ne prend `global-error` qu'à la racine de `app/`, hors de ce périmètre : ce `error.tsx` de la racine de l'admin en tient lieu.)
 */
const TEXTS = {
  fr: {
    name: "Portfolio",
    tagline: "Administration du portfolio",
    title: "L'administration ne répond pas",
    text: "Même la coquille n'a pas pu s'afficher. Réessaie dans un instant ; le site public, lui, n'est pas touché.",
    code: "Code d'incident",
    copy: "Copier",
    copied: "Copié",
    retry: "Réessayer",
  },
  en: {
    name: "Portfolio",
    tagline: "Portfolio administration",
    title: "The admin isn't responding",
    text: "Even the shell couldn't be displayed. Try again in a moment; the public site isn't affected.",
    code: "Incident code",
    copy: "Copy",
    copied: "Copied",
    retry: "Try again",
  },
} as const;

export default function AdminRootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Langue de l'interface posée par le layout (<html lang>) ; « fr » côté serveur, relue à l'hydratation (aucun écart).
  const lang = useSyncExternalStore<keyof typeof TEXTS>(
    () => () => {},
    () => (document.documentElement.lang.toLowerCase().startsWith("en") ? "en" : "fr"),
    () => "fr",
  );
  const [copied, setCopied] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  const t = TEXTS[lang];
  const code = error.digest ?? "";

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      // Presse-papiers indisponible : le code reste affiché et sélectionnable.
    }
  }

  return (
    <main className="tl-access" data-testid="erreur-totale">
      <div className="tl-panel">
        <Punch />
        <div className="tl-panel__body tl-access__body">
          <AccessBrand name={t.name} tagline={t.tagline} />
          <h1 className="tl-access__title" ref={title} tabIndex={-1}>
            {t.title}
          </h1>
          <p className="tl-muted">{t.text}</p>
          {code && (
            <p className="tl-access__code">
              <span className="tl-sr">{t.code} : </span>
              <span className="tl-mono">{code}</span>
              <button type="button" className="tl-btn tl-btn--sm" onClick={copy}>
                {copied ? t.copied : t.copy}
              </button>
              <span className="tl-sr" role="status">
                {copied ? t.copied : ""}
              </span>
            </p>
          )}
          <p>
            <button type="button" className="tl-btn tl-btn--primary" onClick={() => reset()}>
              {t.retry}
            </button>
          </p>
        </div>
      </div>
    </main>
  );
}
