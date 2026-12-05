"use client";

/**
 * Corbeille unique (lot R9, règle 2) : tout ce qui peut être à la corbeille dans UN tableau (pages, projets, médias, papiers
 * peints, cadres, polices), filtré par type. « Restaurer » est le geste fréquent (bouton) ; « Supprimer définitivement » est dans le
 * menu « … » et passe par une fenêtre qui dit ce qui part. « Vider la corbeille » est dans la zone dangereuse, avec le détail.
 * Les actions sont celles de chaque écran (restauration) et `purgeTrashItemAction` / `emptyTrashAction` (purge).
 */
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { frameUsesAction, restoreFrameAction } from "@/app/admin/(espace)/cadres/actions";
import { emptyTrashAction, purgeTrashItemAction } from "@/app/admin/(espace)/corbeille/actions";
import { restoreMediaAction } from "@/app/admin/(espace)/medias/actions";
import { restorePageAction } from "@/app/admin/(espace)/pages/actions";
import { restoreWallpaperAction } from "@/app/admin/(espace)/papiers-peints/actions";
import { restoreProjectAction } from "@/app/admin/(espace)/projets/actions";
import { restoreFontAction } from "@/app/admin/(espace)/polices/actions";
import type { TrashSummary } from "@/lib/admin";
import { daysLeft, lostWithPage, lostWithProject, restoredMessage } from "@/lib/trash";

import { ConfirmDialog, toast } from "./editing";
import PageHead from "./PageHead";
import RowMenu from "./RowMenu";
import { TRASH_KINDS, type TrashKind } from "./trash-kinds";
import { useSizeFormat } from "./uploads";


/** Une ligne de la corbeille, déjà aplatie côté serveur (rien que du sérialisable). */
export type TrashRow = {
  kind: TrashKind;
  id: number | string;
  name: string;
  thumb: string | null;
  deletedAt: number | null;
  /** Page : adresses, nombre de blocs, brouillon en attente. */
  slugs?: { fr: string; en: string };
  blocks?: number;
  hasDraft?: boolean;
  /** Projet : contexte, année, images posées, emplacements. */
  context?: string;
  year?: string;
  images?: number;
  slots?: number;
  /** Média : sorte de fichier et taille. */
  mediaKind?: "image" | "video" | "pdf" | "file" | "audio";
  bytes?: number;
  /** Papier peint : taille de la tuile. Cadre : images qui le portent. Police : nombre de styles. */
  tile?: number;
  uses?: number;
  styles?: number;
};

const path = (locale: string, slug: string) => (slug ? `/${locale}/${slug}` : `/${locale}`);

function Thumb({ row }: { row: TrashRow }) {
  if (!row.thumb) {
    return (
      <span className="tl-noart tl-noart--sm" aria-hidden="true">
        {row.kind === "font" ? <b className="tc-aa">Aa</b> : null}
      </span>
    );
  }
  return (
    <span className="tl-queue__art tc-art" aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={row.thumb} alt="" loading="lazy" />
    </span>
  );
}

export default function TrashCenter({ rows, summary, initialType }: { rows: TrashRow[]; summary: TrashSummary; initialType: TrashKind | "all" }) {
  const router = useRouter();
  const t = useTranslations("trash");
  const format = useFormatter();
  const { formatBytes } = useSizeFormat();
  const [type, setType] = useState<TrashKind | "all">(initialType);
  const [busy, start] = useTransition();
  const [target, setTarget] = useState<{ row: TrashRow; images: number } | null>(null);
  const [emptying, setEmptying] = useState(false);

  const counts: Record<TrashKind, number> = { page: 0, project: 0, media: 0, wallpaper: 0, frame: 0, font: 0 };
  for (const r of rows) counts[r.kind] += 1;
  // Les cinq premiers onglets sont toujours là ; Cadres et Polices seulement s'ils ont quelque chose (ou si on y est).
  const tabs = TRASH_KINDS.filter((k) => (k !== "frame" && k !== "font") || counts[k] > 0 || type === k);
  const shown = type === "all" ? rows : rows.filter((r) => r.kind === type);

  const sub = (r: TrashRow): string => {
    if (r.kind === "page") return [`${path("fr", r.slugs?.fr ?? "")} · ${path("en", r.slugs?.en ?? "")}`, r.blocks ? t("blocks", { count: r.blocks }) : t("emptyPage"), r.hasDraft ? t("draftPending") : ""].filter(Boolean).join(" · ");
    if (r.kind === "project") return [r.context, r.year, t("images", { count: r.images ?? 0 })].filter(Boolean).join(" · ");
    if (r.kind === "media") return [t(`mediaKind.${r.mediaKind ?? "file"}`), formatBytes(r.bytes ?? 0)].join(" · ");
    if (r.kind === "wallpaper") return t("wallpaperSub", { size: r.tile ?? 0 });
    if (r.kind === "frame") return (r.uses ?? 0) > 0 ? t("usedBy", { count: r.uses ?? 0 }) : "";
    return t("styles", { count: r.styles ?? 0 });
  };

  const restore = (r: TrashRow) =>
    start(async () => {
      if (r.kind === "page") {
        const res = await restorePageAction(r.id as number);
        if (!res.ok) return toast(res.message, "error");
        toast(restoredMessage(r.name, res.data));
      } else {
        const res =
          r.kind === "project" ? await restoreProjectAction(r.id as number)
          : r.kind === "media" ? await restoreMediaAction(r.id as number)
          : r.kind === "wallpaper" ? await restoreWallpaperAction(r.id as number)
          : r.kind === "frame" ? await restoreFrameAction(r.id as string)
          : await restoreFontAction(r.id as string);
        if (!res.ok) return toast(res.message, "error");
        toast(t("restored", { name: r.name }));
      }
      router.refresh();
    });

  const askPurge = async (r: TrashRow) => {
    // Un cadre : combien d'images le portent encore, relu au moment de la question.
    const images = r.kind === "frame" ? await frameUsesAction(r.id as string).then((x) => (x.ok ? x.data.images : (r.uses ?? 0))) : 0;
    setTarget({ row: r, images });
  };
  const purge = () =>
    start(async () => {
      if (!target) return;
      const { row } = target;
      const res = await purgeTrashItemAction({ kind: row.kind, id: row.id });
      setTarget(null);
      if (!res.ok) return toast(res.message, "error");
      toast(t("purged", { name: row.name }));
      router.refresh();
    });

  const lost = (x: { row: TrashRow; images: number }): string => {
    const r = x.row;
    if (r.kind === "page") return lostWithPage(r.blocks ?? 0, Boolean(r.hasDraft));
    if (r.kind === "project") return lostWithProject(r.slots ?? 0);
    if (r.kind === "media") return t("lostMedia");
    if (r.kind === "wallpaper") return t("lostWallpaper");
    if (r.kind === "font") return t("lostFont");
    return x.images > 0 ? t("lostFrameUsed", { count: x.images }) : t("lostFrameFree");
  };

  // « Vider » saute les cadres encore posés sur des images : ils restent à la corbeille (seule la suppression explicite d'un cadre le retire des images).
  const keptFrames = rows.filter((r) => r.kind === "frame" && (r.uses ?? 0) > 0).length;
  const erasedFrames = summary.frames - keptFrames;
  const emptyParts = [
    summary.pages ? t("partPages", { count: summary.pages }) : "",
    summary.projects ? `${t("partProjects", { count: summary.projects })} (${summary.slots ? t("withSlots", { count: summary.slots }) : t("withoutSlot")})` : "",
    summary.media ? t("partMedia", { count: summary.media }) : "",
    summary.wallpapers ? t("partWallpapers", { count: summary.wallpapers }) : "",
    erasedFrames ? t("partFrames", { count: erasedFrames }) : "",
    summary.fonts ? t("partFonts", { count: summary.fonts }) : "",
  ].filter(Boolean);
  const emptyText = t("emptyConfirm", { total: summary.total - keptFrames, parts: emptyParts.join(", "), keepsImages: summary.projects ? 1 : 0, keptFrames });
  const empty = () =>
    start(async () => {
      const res = await emptyTrashAction();
      setEmptying(false);
      if (!res.ok) return toast(res.message, "error");
      const n = res.data.pages + res.data.projects + res.data.media + res.data.wallpapers + res.data.frames + res.data.fonts;
      toast(t("emptied", { count: n, kept: res.data.kept ?? 0 }));
      router.refresh();
    });

  return (
    <>
      <PageHead title={t("pageTitle")} intro={t("pageIntro", { days: 30 })} />

      {rows.length === 0 ? (
        <div className="tl-panel">
          <div className="tl-empty" data-testid="corbeille-vide">
            <div className="tl-empty__sheet">
              <span className="tl-punch" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
            <h2 className="tl-empty__title">{t("emptyTitle")}</h2>
            <p className="tl-empty__text">{t("emptyText", { days: 30 })}</p>
            <Link className="tl-btn" href="/admin/pages">
              {t("seePages")}
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="tl-tabs" role="tablist" aria-label={t("tabsLabel")}>
            <button type="button" role="tab" aria-selected={type === "all"} data-testid="trash-tab-all" onClick={() => setType("all")}>
              {t("tabAll")} <span className="tl-count tl-count--neutral">{rows.length}</span>
            </button>
            {tabs.map((k) => (
              <button key={k} type="button" role="tab" aria-selected={type === k} data-testid={`trash-tab-${k}`} onClick={() => setType(k)}>
                {t(`tab.${k}`)} <span className="tl-count tl-count--neutral">{counts[k]}</span>
              </button>
            ))}
          </div>

          {shown.length === 0 ? (
            <div className="tl-noresult" role="status" data-testid="corbeille-filtre-vide">
              <p className="tl-noresult__title">{t("noResultTitle")}</p>
              <p>{t("noResultText", { count: rows.length })}</p>
              <button type="button" className="tl-btn tl-btn--sm" onClick={() => setType("all")}>
                {t("showAll")}
              </button>
            </div>
          ) : (
            <div className="tl-tablewrap" role="region" aria-label={t("listLabel")}>
              <table className="tl-table pc-stack-table tc-table">
                <thead>
                  <tr>
                    <th scope="col">{t("colItem")}</th>
                    <th scope="col">{t("colType")}</th>
                    <th scope="col">{t("colDeleted")}</th>
                    <th scope="col">
                      <span className="tl-sr">{t("colActions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => {
                    const left = r.deletedAt ? daysLeft(r.deletedAt) : 30;
                    const urgent = left < 4;
                    return (
                      <tr key={`${r.kind}-${r.id}`} data-testid="corbeille-ligne" data-kind={r.kind} data-trash-id={String(r.id)}>
                        <td data-label={t("colItem")}>
                          <span className="tl-row" style={{ gap: "var(--space-3)" }}>
                            <Thumb row={r} />
                            <span>
                              <span className="tl-table__title">{r.name}</span>
                              <span className="tl-table__sub tl-meta">{sub(r)}</span>
                            </span>
                          </span>
                        </td>
                        <td data-label={t("colType")}>
                          <span className="tl-badge tl-badge--outline">{t(`type.${r.kind}`)}</span>
                        </td>
                        <td data-label={t("colDeleted")}>
                          <span className="tl-table__title" style={{ fontWeight: 500 }}>
                            {r.deletedAt ? format.dateTime(new Date(r.deletedAt), { day: "numeric", month: "short" }) : ""}
                          </span>
                          <span className="tl-table__sub">
                            <span className={urgent ? "tl-status tl-status--warn tl-status--plain" : "tl-meta"}>{left === 0 ? t("erasedToday") : t("erasedIn", { count: left })}</span>
                          </span>
                        </td>
                        <td className="tl-actions">
                          <button type="button" className="tl-btn tl-btn--sm" disabled={busy} data-testid={`${r.kind}-restore`} onClick={() => restore(r)}>
                            {t("restore")}
                          </button>{" "}
                          <RowMenu
                            label={t("moreFor", { name: r.name })}
                            title={t("menuTitle", { name: r.name })}
                            testId="menu-corbeille"
                            items={[{ key: "purge", label: t("purge"), icon: "trash", danger: true, onSelect: () => void askPurge(r), testId: `${r.kind}-purge` }]}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <section className="tl-danger" aria-labelledby="tc-danger" style={{ marginTop: "var(--space-6)" }}>
            <h2 className="tl-danger__head" id="tc-danger">
              {t("dangerTitle")}
            </h2>
            <div className="tl-danger__row">
              <div>
                <b>{t("empty")}</b>
                <p data-testid="vider-resume">{emptyText}</p>
              </div>
              <button type="button" className="tl-btn tl-btn--danger" data-testid="vider-corbeille" onClick={() => setEmptying(true)}>
                {t("empty")}
              </button>
            </div>
          </section>
        </>
      )}

      <ConfirmDialog open={target !== null} title={target ? t("purgeTitle", { name: target.row.name }) : ""} confirmLabel={t("purge")} danger busy={busy} onConfirm={purge} onClose={() => setTarget(null)}>
        {target && <p data-testid="confirmation-definitive">{t("purgeConfirm", { name: target.row.name, lost: lost(target) })}</p>}
      </ConfirmDialog>
      <ConfirmDialog open={emptying} title={t("emptyDialogTitle")} confirmLabel={t("empty")} danger busy={busy} onConfirm={empty} onClose={() => setEmptying(false)}>
        <p data-testid="confirmation-definitive">{emptyText}</p>
      </ConfirmDialog>
    </>
  );
}
