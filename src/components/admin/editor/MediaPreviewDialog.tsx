"use client";

/**
 * Aperçu d'un média de l'onglet Médias (clic sur une vignette quand aucun bloc sélectionné ne peut le
 * recevoir) : l'image ENTIÈRE ou la vidéo, son nom, ses tags, et comment la poser sur la page.
 */
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";

import type { AdminMediaRow } from "@/lib/admin";

export default function MediaPreviewDialog({ media, onClose, hint }: { media: AdminMediaRow | null; onClose: () => void; hint?: string | null }) {
  const t = useTranslations("editorPanelsPreview");
  const shownHint = hint === undefined ? t("hint") : hint;
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (media && !d.open) d.showModal();
    if (!media && d.open) d.close();
  }, [media]);
  return (
    <dialog
      ref={ref}
      className="a-dialog ve-preview"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
      }}
    >
      {media && (
        <>
          <h2 id={titleId}>{media.name}</h2>
          <div className="a-dialog-body">
            <div className="ve-preview-stage" data-testid="media-preview">
              {media.kind === "video" && media.videoSrc ? (
                <video src={media.videoSrc} poster={media.preview ?? media.thumb ?? undefined} controls muted playsInline preload="metadata" />
              ) : media.preview || media.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={media.preview ?? media.thumb ?? ""} alt={media.alt.fr || media.name} />
              ) : (
                <p className="ve-empty">{media.kind === "pdf" ? t("pdf") : t("noPreview")}</p>
              )}
            </div>
            <p className="ve-hint">
              {media.width && media.height ? t("dimensions", { width: media.width, height: media.height }) : ""}
              {media.tags.length > 0 ? `${media.width ? " · " : ""}${media.tags.map((t) => t.label).join(", ")}` : ""}
            </p>
            {shownHint && <p className="ve-hint">{shownHint}</p>}
          </div>
          <div className="a-dialog-actions">
            <button type="button" className="tl-btn" onClick={onClose}>
              {t("close")}
            </button>
          </div>
        </>
      )}
    </dialog>
  );
}
