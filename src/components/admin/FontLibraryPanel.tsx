"use client";

/**
 * Polices téléchargées (page Polices, et Réglages tant que le lot Réglages ne les en retire pas) : les polices Google que le site a
 * téléchargées (styles de texte, lot 2), où chacune est utilisée, leur poids, et « Supprimer » pour celles qu'aucun style n'utilise.
 * A4 : supprimer = corbeille (restaurable 30 jours, « Annuler » 10 s) ; le site continue de servir la police tant qu'elle n'est pas
 * supprimée définitivement (Corbeille), elle n'est plus proposée dans l'éditeur. Pas de jauge (décision B).
 */
import { useFormatter, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { restoreFontAction, trashFontAction } from "@/app/admin/(espace)/polices/actions";

import { ConfirmDialog, toast, undoToast } from "./editing";

type Row = { family: string; styles: number; bytes: number; uses: string[] };

export default function FontLibraryPanel({ rows, total, limits }: { rows: Row[]; total: number; limits: { families: number; totalBytes: number } }) {
  const router = useRouter();
  const t = useTranslations("fonts");
  const format = useFormatter();
  const mo = (n: number) => t("megabytes", { value: format.number(n / 1_000_000, { maximumFractionDigits: 1 }) });
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="tl-panel" aria-labelledby="polices-titre" data-testid="font-library">
      <div className="tl-panel__head">
        <h2 className="tl-panel__title" id="polices-titre">
          {t("title")}
        </h2>
      </div>
      <p className="tl-help ap-fontsum">{t("summary", { count: rows.length, max: limits.families, used: mo(total), limit: mo(limits.totalBytes) })}</p>
      {rows.length === 0 ? (
        <div className="tl-empty" data-testid="font-empty">
          <div className="tl-empty__sheet">
            <span className="tl-punch" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
          </div>
          <h3 className="tl-empty__title">{t("emptyTitle")}</h3>
          <p className="tl-empty__text">{t("none")}</p>
          <Link className="tl-btn tl-btn--primary" href="/admin/themes">
            {t("chooseInEditor")}
          </Link>
        </div>
      ) : (
        <ul className="ap-fonts">
          {rows.map((r) => (
            <li key={r.family} className="ap-fontrow" data-font={r.family}>
              <span className="ap-fontrow__name">{r.family}</span>
              <span className="tl-meta">
                {t("styles", { count: r.styles })} · {mo(r.bytes)}
              </span>
              <span className="tl-meta">
                {r.uses.length ? (
                  t("usedIn", { list: `${r.uses.slice(0, 4).join(", ")}${r.uses.length > 4 ? "…" : ""}` })
                ) : (
                  <span className="tl-badge tl-badge--outline">{t("unused")}</span>
                )}
              </span>
              <span className="ap-fontrow__end">
                {r.uses.length === 0 && (
                  <button type="button" className="tl-btn tl-btn--danger-quiet tl-btn--sm" onClick={() => setPending(r.family)}>
                    {t("delete")}
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={pending !== null}
        title={t("deleteTitle", { name: pending ?? "" })}
        confirmLabel={t("toTrash")}
        danger
        busy={busy}
        onClose={() => {
          setPending(null);
          setError(null);
        }}
        onConfirm={async () => {
          if (!pending) return;
          const family = pending;
          setBusy(true);
          const res = await trashFontAction(family).catch(() => ({ ok: false as const, message: t("connectionLost") }));
          setBusy(false);
          if (!res.ok) {
            setError(res.message);
            return;
          }
          undoToast(family, () => void restoreFontAction(family).then((x) => (x.ok ? (toast(t("restored", { name: family })), router.refresh()) : toast(x.message, "error"))));
          setPending(null);
          router.refresh();
        }}
      >
        <p>{t("deleteBody")}</p>
        {error && (
          <p className="tl-banner tl-banner--danger" role="alert">
            <b>{error}</b>
          </p>
        )}
      </ConfirmDialog>
    </section>
  );
}
