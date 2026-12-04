"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import "@/app/admin/tl-access.css";

import { toast } from "./editing";

const ico = { fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/** 404 dans la coquille (planche 11-Erreurs) : aucune entrée du menu n'est active, l'adresse demandée est rappelée. */
export function NotFoundPanel() {
  const t = useTranslations("errors");
  const pathname = usePathname();
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  return (
    <div className="tl-empty">
      <div className="tl-empty__sheet">
        <span className="tl-punch" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </div>
      <p className="tl-mono tl-muted">{t("notFoundCode")}</p>
      <h1 className="tl-empty__title" ref={title} tabIndex={-1}>
        {t("notFoundTitle")}
      </h1>
      <p className="tl-empty__text">{t("notFoundText")}</p>
      <div className="tl-row">
        <Link className="tl-btn tl-btn--primary" href="/admin">
          {t("notFoundDashboard")}
        </Link>
        <Link className="tl-btn" href="/admin/pages">
          {t("notFoundPages")}
        </Link>
      </div>
      <p className="tl-meta tl-mono">{pathname}</p>
    </div>
  );
}

/**
 * 500 dans la coquille (planche 11-Erreurs-500) : « Réessayer » relance le rendu, le code d'incident est le `digest` de Next (le même
 * que celui des journaux du serveur) ; jamais de message d'exception ni de trace.
 */
export function ErrorPanel({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("errors");
  const router = useRouter();
  const [retrying, startRetry] = useTransition();
  const [copied, setCopied] = useState(false);
  const code = error.digest ?? "";
  const field = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 3000);
    return () => clearTimeout(id);
  }, [copied]);

  async function copy() {
    field.current?.select();
    let done = false;
    try {
      await navigator.clipboard.writeText(code);
      done = true;
    } catch {
      // Contexte sans accès au presse-papiers : le texte est déjà sélectionné, copie à l'ancienne.
      done = document.execCommand("copy");
    }
    if (done) {
      setCopied(true);
      toast(t("codeCopied"));
    }
  }

  return (
    <section className="tl-panel tl-panel--error" data-testid="erreur-500">
      <div className="tl-panel__head">
        <h1 className="tl-panel__title" ref={title} tabIndex={-1}>
          {t("errorTitle")}
        </h1>
        <span className="tl-status tl-status--danger">
          <svg viewBox="0 0 24 24" {...ico}>
            <path d="M12 3l10 18H2z" />
            <path d="M12 10v5M12 18h.01" />
          </svg>
          {t("errorStatus")}
        </span>
      </div>
      <div className="tl-panel__body tl-stack">
        <p>{t("errorText")}</p>
        <p className="tl-muted">{t("errorHelp")}</p>
        <div className="tl-field">
          <label className="tl-label" htmlFor="incident">
            {t("incidentCode")}
          </label>
          <div className="tl-row">
            <input ref={field} className="tl-input tl-input--mono tl-input--mid" id="incident" readOnly value={code || t("incidentNone")} />
            <button type="button" className="tl-btn tl-btn--sm" onClick={copy} disabled={!code}>
              <svg className="tl-ico" viewBox="0 0 24 24" {...ico}>
                {copied ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M8 8h11v12H8zM5 16V4h11" />}
              </svg>
              {copied ? t("copied") : t("copy")}
            </button>
            <span className="tl-sr" role="status">
              {copied ? t("codeCopied") : ""}
            </span>
          </div>
        </div>
      </div>
      <div className="tl-panel__foot">
        <Link className="tl-btn" href="/admin">
          {t("dashboard")}
        </Link>
        <button
          type="button"
          className="tl-btn tl-btn--primary"
          disabled={retrying}
          onClick={() =>
            startRetry(() => {
              router.refresh();
              reset();
            })
          }
        >
          <svg className="tl-ico" viewBox="0 0 24 24" {...ico}>
            <path d="M20 12a8 8 0 1 1-2.3-5.7" />
            <path d="M20 4v5h-5" />
          </svg>
          {t("retry")}
        </button>
      </div>
    </section>
  );
}

/** Squelette générique d'une page (planche 11-Erreurs-chargement) ; passé trois secondes, les tenons s'allument et la phrase change. */
export function LoadingSkeleton() {
  const t = useTranslations("errors");
  const [long, setLong] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setLong(true), 3000);
    return () => clearTimeout(id);
  }, []);
  return (
    <div className="tl-pageskel" aria-busy="true">
      <header className="tl-pagehead">
        <div className="tl-pagehead__text">
          <h1 className="tl-sr">{t("loadingTitle")}</h1>
          <span className="tl-skel tl-skel--title tl-skel--hero" />
          <span className="tl-skel tl-skel--line tl-skel--intro" />
        </div>
        <div className="tl-pagehead__actions">
          <span className="tl-skel tl-skel--btn" />
          <span className="tl-skel tl-skel--btn" />
        </div>
      </header>
      <p className="tl-loading" role="status">
        {long && (
          <span className="tl-pegs tl-pegs--loading" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
        {long ? t("loadingLong") : t("loading")}
      </p>
      <div className="tl-row" aria-hidden="true">
        <span className="tl-skel tl-skel--toolbar" />
        <span className="tl-skel tl-skel--btn" />
        <span className="tl-skel tl-skel--btn" />
      </div>
      <div className="tl-grid" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <div className="tl-stack" key={i}>
            <span className="tl-skel tl-skel--art" />
            <span className="tl-skel tl-skel--line" />
            <span className="tl-skel tl-skel--short" />
          </div>
        ))}
      </div>
    </div>
  );
}
