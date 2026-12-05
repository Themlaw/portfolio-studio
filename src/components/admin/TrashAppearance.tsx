"use client";

/**
 * Corbeille : papiers peints, cadres et polices (A4, lot R8). Une section par type, une ligne par élément : « Restaurer » et
 * « Supprimer définitivement » (confirmation dans une fenêtre ; pour un cadre, la phrase dit combien d'images le portent encore).
 * La page Corbeille complète (filtre par type, « Vider ») est reprise par le lot Corbeille : ces sections restent simples.
 */
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";

import { frameUsesAction, restoreFrameAction } from "@/app/admin/(espace)/cadres/actions";
import { purgeTrashItemAction } from "@/app/admin/(espace)/corbeille/actions";
import { restoreWallpaperAction } from "@/app/admin/(espace)/papiers-peints/actions";
import { restoreFontAction } from "@/app/admin/(espace)/polices/actions";
import type { AdminFrame } from "@/lib/frames";
import { daysLeft } from "@/lib/trash";
import type { AdminWallpaper } from "@/lib/wallpapers";
import { frameThumb } from "@/themes/frame-library";

import { FramePreview, WallpaperPreview } from "./AppearanceKit";
import { ConfirmDialog, toast } from "./editing";

type FontRow = { family: string; styles: number; bytes: number; deletedAt?: number };
type Kind = "wallpaper" | "frame" | "font";
type Item = { kind: Kind; id: number | string; name: string; deletedAt: number | null; lead: ReactNode; images?: number };

export default function TrashAppearance({ wallpapers, frames, fonts }: { wallpapers: AdminWallpaper[]; frames: AdminFrame[]; fonts: FontRow[] }) {
  const router = useRouter();
  const t = useTranslations("trash");
  const [busy, start] = useTransition();
  const [target, setTarget] = useState<{ item: Item; images: number } | null>(null);

  const sections: { key: Kind; title: string; id: string; items: Item[] }[] = [
    {
      key: "wallpaper",
      title: t("sectionWallpapers"),
      id: "tr-wallpapers",
      items: wallpapers.map((w) => ({ kind: "wallpaper", id: w.id, name: w.name, deletedAt: w.deletedAt, lead: <WallpaperPreview src={w.thumb} size={w.size} opacity={w.opacity} compact /> })),
    },
    {
      key: "frame",
      title: t("sectionFrames"),
      id: "tr-frames",
      items: frames.map((f) => ({ kind: "frame", id: f.id, name: f.name, deletedAt: f.deletedAt ?? null, images: f.uses, lead: <FramePreview src={frameThumb(f)} compact /> })),
    },
    {
      key: "font",
      title: t("sectionFonts"),
      id: "tr-fonts",
      items: fonts.map((f) => ({ kind: "font", id: f.family, name: f.family, deletedAt: f.deletedAt ?? null, lead: <span className="ap-trash__font">Aa</span> })),
    },
  ];

  const restore = async (item: Item) => {
    const r = item.kind === "wallpaper" ? await restoreWallpaperAction(item.id) : item.kind === "frame" ? await restoreFrameAction(item.id) : await restoreFontAction(item.id);
    if (!r.ok) return toast(r.message, "error");
    toast(t("restored", { name: item.name }));
    router.refresh();
  };
  const askPurge = async (item: Item) => {
    // Un cadre : combien d'images le portent encore (relu au moment de la question, pas au chargement de la page).
    const images = item.kind === "frame" ? await frameUsesAction(item.id).then((r) => (r.ok ? r.data.images : (item.images ?? 0))) : 0;
    setTarget({ item, images });
  };
  const purge = () =>
    start(async () => {
      if (!target) return;
      const { item } = target;
      const r = await purgeTrashItemAction({ kind: item.kind, id: item.id });
      setTarget(null);
      if (!r.ok) return toast(r.message, "error");
      toast(t("purged", { name: item.name }));
      router.refresh();
    });

  const lost = (x: { item: Item; images: number }) =>
    x.item.kind === "wallpaper" ? t("lostWallpaper") : x.item.kind === "font" ? t("lostFont") : x.images > 0 ? t("lostFrameUsed", { count: x.images }) : t("lostFrameFree");

  return (
    <>
      {sections
        .filter((s) => s.items.length > 0)
        .map((s) => (
          <section key={s.key} className="tl-section" aria-labelledby={s.id} data-testid={`trash-${s.key}`}>
            <div className="tl-section__head">
              <h2 className="tl-section__title" id={s.id}>
                {s.title} <span className="tl-count tl-count--neutral">{s.items.length}</span>
              </h2>
            </div>
            <div className="tl-panel">
              <ul className="ap-trash">
                {s.items.map((item) => (
                  <li key={String(item.id)} className="ap-trash__row" data-testid={`trash-${item.kind}-row`} data-trash-id={String(item.id)}>
                    {item.lead}
                    <span className="ap-trash__name">
                      <b>{item.name}</b>
                      <span className="tl-meta">{item.deletedAt ? t("daysLeft", { count: daysLeft(item.deletedAt) }) : ""}</span>
                      {item.kind === "frame" && (item.images ?? 0) > 0 && <span className="tl-meta">{t("usedBy", { count: item.images ?? 0 })}</span>}
                    </span>
                    <span className="ap-trash__acts">
                      <button type="button" className="tl-btn tl-btn--sm" data-testid={`${item.kind}-restore`} onClick={() => void restore(item)}>
                        {t("restore")}
                      </button>
                      <button type="button" className="tl-btn tl-btn--danger-quiet tl-btn--sm" data-testid={`${item.kind}-purge`} onClick={() => void askPurge(item)}>
                        {t("purge")}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ))}
      <ConfirmDialog open={target !== null} title={target ? t("purgeTitle", { name: target.item.name }) : ""} confirmLabel={t("purge")} danger busy={busy} onConfirm={purge} onClose={() => setTarget(null)}>
        {target && (
          <p data-testid="confirmation-definitive">
            {t("purgeConfirm", { name: target.item.name, lost: lost(target) })}
          </p>
        )}
      </ConfirmDialog>
    </>
  );
}
