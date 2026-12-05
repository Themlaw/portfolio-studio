"use client";

/**
 * Choisir l'image d'un emplacement (Remplacer, place vide) : la bibliothèque,
 * filtrable par nom et par tags, ou un fichier de l'ordinateur. Chaque image est montrée ENTIÈRE
 * (jamais rognée, fond neutre) avec son nom, comme dans le sélecteur de l'administration.
 */
import { useTranslations } from "next-intl";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import type { AdminMediaRow } from "@/lib/admin";

import AltMissing from "../AltMissing";
import { ZoomButton } from "../MediaLibrary";
import { filterMedia } from "../LibraryStrip";
import { loadMoreOnFocus, useProgressive } from "../media-sort";
import MediaPreviewDialog from "./MediaPreviewDialog";
import { ACCEPT } from "../uploads";

const IMAGE_ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/gif";
const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm,.mkv";

export default function MediaPickerDialog({
  open,
  kind,
  media,
  onClose,
  onPick,
  onFile,
}: {
  open: boolean;
  /** Image ou vidéo attendue (titre et fichiers acceptés) ; sinon l'un ou l'autre. */
  kind?: "image" | "video";
  media: AdminMediaRow[];
  onClose: () => void;
  onPick: (mediaId: number) => void;
  onFile: (file: File) => void;
}) {
  const t = useTranslations("editorPanelsPicker");
  const ref = useRef<HTMLDialogElement>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [zoomed, setZoomed] = useState<AdminMediaRow | null>(null);
  const titleId = useId();
  const inputId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  const options = useMemo(() => {
    const seen = new Map<string, string>();
    for (const m of media) for (const tg of m.tags) seen.set(tg.label.toLowerCase(), tg.label);
    return [...seen.values()].sort((a, b) => a.localeCompare(b, "fr"));
  }, [media]);
  // Ordre du serveur (dernier envoi d'abord) ; lot 112 : plus de plafond à 200, la suite se charge au défilement.
  const list = useMemo(() => filterMedia(media, tags, query).filter((m) => m.status !== "failed"), [media, tags, query]);
  const [page, sentinelRef] = useProgressive(list.length, `${tags.join(",")}|${query}`);
  return (
    <>
    <dialog
      ref={ref}
      className="a-dialog ve-picker"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      // Clic sur le fond (hors de la boîte) : fermé comme les autres menus flottants.
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) onClose();
      }}
    >
      {open && (
        <>
          <h2 id={titleId}>{kind === "video" ? t("titleVideo") : kind === "image" ? t("titleImage") : t("titleAny")}</h2>
          <div className="a-dialog-body">
            <label className="tl-btn ve-picker-file" htmlFor={inputId}>
              {t("sendFile")}
            </label>
            <input
              id={inputId}
              className="sr-only"
              type="file"
              accept={kind === "video" ? VIDEO_ACCEPT : kind === "image" ? IMAGE_ACCEPT : ACCEPT}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onFile(file);
              }}
            />
            <label className="ve-picker-search">
              <span className="sr-only">{t("search")}</span>
              <input className="tl-input" type="search" placeholder={t("searchPlaceholder")} value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            {options.length > 0 && (
              <div className="ve-chips" role="group" aria-label={t("filterTags")}>
                {options.map((opt) => {
                  const on = tags.includes(opt);
                  return (
                    <button key={opt} type="button" className="ve-chip" aria-pressed={on} onClick={() => setTags(on ? tags.filter((x) => x !== opt) : [...tags, opt])}>
                      {opt}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="ve-hint">{t("hint")}</p>
            {list.length === 0 ? (
              <p className="ve-empty">{t("none")}</p>
            ) : (
              <ul className="ve-picker-grid" aria-label={t("library")} onFocus={(e) => loadMoreOnFocus(e, page.count, page.more, page.ensure)}>
                {list.slice(0, page.count).map((m) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => onPick(m.id)} aria-label={t("choose", { name: m.name })} title={m.name}>
                      <span className="ve-picker-thumb">
                        {m.thumb && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={m.thumb} alt="" loading="lazy" />
                        )}
                        {m.status === "ready" && m.kind === "image" && !m.alt.fr.trim() && <AltMissing className="a-alt-badge" />}
                        {m.status === "processing" && <span className="ve-media-state">{m.kind === "video" ? t("converting") : t("processing")}</span>}
                      </span>
                      <span className="ve-picker-name">{m.name}</span>
                    </button>
                    {m.status === "ready" && <ZoomButton onZoom={() => setZoomed(m)} />}
                  </li>
                ))}
              </ul>
            )}
            {page.more && <div ref={sentinelRef} className="ve-media-more" aria-hidden="true" />}
          </div>
          <div className="a-dialog-actions">
            <button type="button" className="tl-btn" onClick={onClose}>
              {t("close")}
            </button>
          </div>
        </>
      )}
    </dialog>
      <MediaPreviewDialog media={zoomed} onClose={() => setZoomed(null)} hint={null} />
    </>
  );
}
