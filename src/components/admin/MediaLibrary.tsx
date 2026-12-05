"use client";

/**
 * Médiathèque : la page /admin/medias est dans `MediaBrowser`. Ce module garde ce que partagent les autres écrans : la grille et
 * la loupe du sélecteur d'image (`MediaPickerDialog`, utilisé par les blocs, la fiche projet et les liens partagés) et la vue
 * « corbeille des médias » de la page Corbeille (`trashOnly`).
 */
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";

import TagInput from "@/app/admin/_fields/TagInput";
import { mediaStatusAction, restoreMediaAction } from "@/app/admin/(espace)/medias/actions";
import { formatDuration, isLoop } from "@/lib/video/limits";
import type { AdminMediaRow, TrashSummary } from "@/lib/admin";
import { daysLeft, TRASH_DAYS } from "@/lib/trash";
import type { TagRow } from "@/lib/tags";

import AltMissing from "./AltMissing";
import { EmptyTrash, PurgeItem } from "./TrashControls";
import { ConfirmDialog, toast } from "./editing";
import MediaPreviewDialog from "./editor/MediaPreviewDialog";
import { filterMedia } from "./LibraryStrip";
import MediaBrowser, { type Quota } from "./MediaBrowser";
import { stateLabel, statusLabel, useMediaState } from "./media-shared";
import Uploader from "./Uploader";
import { useUploadQueue } from "./UploadQueue";
import { useMediaWatch, useSizeFormat } from "./uploads";

export { stateLabel, statusLabel };

type Filter = "all" | "unused" | "noalt";
type KindFilter = "any" | "image" | "video" | "pdf" | "file" | "audio";

/* ---- Grille ---------------------------------------------------------------- */

export function MediaGrid({
  items,
  selectedId,
  onSelect,
  label,
  checked,
  onZoom,
}: {
  items: AdminMediaRow[];
  selectedId: number | null;
  onSelect: (m: AdminMediaRow) => void;
  label: string;
  /** Sélection multiple : médias cochés (la vignette coche / décoche). */
  checked?: Set<number>;
  /** Petite loupe distincte du clic de choix : agrandit le média sans le choisir. */
  onZoom?: (m: AdminMediaRow) => void;
}) {
  const t = useTranslations("media");
  const { formatBytes } = useSizeFormat();
  return (
    <ul className="a-media-grid2" aria-label={label} data-selecting={checked ? true : undefined}>
      {items.map((m) => (
        <li key={m.id}>
          <button
            type="button"
            className="a-media-tile"
            aria-pressed={checked ? checked.has(m.id) : selectedId === m.id}
            onClick={() => onSelect(m)}
            title={m.name}
          >
            {checked && (
              <span className="a-check" aria-hidden="true" data-on={checked.has(m.id) || undefined}>
                {checked.has(m.id) ? "✓" : ""}
              </span>
            )}
            <span className="a-media-thumb">
              {m.kind === "file" ? (
                <span className="a-media-fileicon" aria-hidden="true">📄</span>
              ) : m.kind === "audio" ? (
                <span className="a-media-fileicon" aria-hidden="true">🎵</span>
              ) : m.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.thumb} alt="" loading="lazy" />
              ) : (
                <span className="a-media-state">{stateLabel(m, t)}</span>
              )}
              {m.kind === "video" && m.status === "ready" && (
                <span className="a-duration-badge">
                  <span aria-hidden="true">▶ </span>
                  {formatDuration(m.duration)}
                  {isLoop(m) && <span> · {t("loop")}</span>}
                </span>
              )}
              {m.status === "processing" && m.progress !== null && m.kind === "video" && (
                <span className="a-progress a-thumb-progress" aria-hidden="true">
                  <span style={{ width: `${m.progress}%` }} />
                </span>
              )}
              {m.status === "ready" && !m.alt.fr.trim() && (
                <AltMissing className="a-alt-badge" />
              )}
            </span>
            <span className="a-media-name">{m.name}</span>
            <span className="a-media-meta">
              {m.status !== "ready" ? (
                <span className={m.status === "failed" ? "a-danger-text" : ""}>{stateLabel(m, t)}</span>
              ) : m.kind === "file" ? (
                <span>{formatBytes(m.size)}</span>
              ) : m.kind === "audio" ? (
                <span>{formatBytes(m.size)}</span>
              ) : (
                <span>{t("usedTimes", { count: m.uses })}</span>
              )}
            </span>
            {m.tags.length > 0 && (
              <span className="a-media-tags">
                {m.tags.slice(0, 3).map((tag) => (
                  <span key={tag.id} className="a-tagpill a-tagpill-static">
                    {tag.label}
                  </span>
                ))}
                {m.tags.length > 3 && <span className="muted">+{m.tags.length - 3}</span>}
              </span>
            )}
          </button>
          {onZoom && m.status === "ready" && <ZoomButton onZoom={() => onZoom(m)} />}
        </li>
      ))}
    </ul>
  );
}

/**
 * Petite loupe posée sur une vignette : agrandit le média sans le choisir. Un `span` à rôle de bouton (et non un `button`) : elle
 * ne s'ajoute pas aux listes de boutons du sélecteur (une vignette = un bouton qui choisit).
 */
export function ZoomButton({ onZoom }: { onZoom: () => void }) {
  const t = useTranslations("media");
  return (
    <span
      role="button"
      tabIndex={0}
      className="a-media-zoom"
      aria-label={t("zoomLabel")}
      title={t("zoom")}
      data-testid="media-zoom"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        onZoom();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          onZoom();
        }
      }}
    >
      <ZoomIcon />
    </span>
  );
}

function ZoomIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="6.5" cy="6.5" r="4.5" />
      <path d="m10 10 4 4" />
    </svg>
  );
}

function useFiltered(media: AdminMediaRow[], tagOptions: TagRow[], initialFilter: Filter = "all") {
  const t = useTranslations("media");
  const [filter, setFilter] = useState<Filter>(initialFilter);
  const [kind, setKind] = useState<KindFilter>("any");
  const [query, setQuery] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const list = useMemo(
    () =>
      filterMedia(media, tags, query).filter(
        (m) => (kind === "any" || m.kind === kind) && (filter === "all" || (filter === "unused" && m.uses === 0) || (filter === "noalt" && !m.alt.fr.trim())),
      ),
    [media, filter, kind, query, tags],
  );
  const controls = (
    <div className="a-media-tools">
      <div className="a-seg" role="group" aria-label={t("kindGroup")}>
        {(
          [
            ["any", t("kindAny")],
            ["image", t("kindImages")],
            ["video", t("kindVideos")],
            ["pdf", t("kindPdf")],
            ["file", t("kindFile")],
            ["audio", t("kindAudio")],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>
            {l}
          </button>
        ))}
      </div>
      <div className="a-seg" role="group" aria-label={t("filterGroup")}>
        {(
          [
            ["all", t("filterAll")],
            ["unused", t("filterUnused")],
            ["noalt", t("filterNoAlt")],
          ] as const
        ).map(([k, l]) => (
          <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {l}
          </button>
        ))}
      </div>
      <label className="a-search">
        <span className="sr-only">{t("searchNameTag")}</span>
        <input className="a-input" type="search" placeholder={t("searchNameTagPlaceholder")} value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="a-media-tagfilter">
        <TagInput label={t("filterAllTags")} hideLabel mode="filter" value={tags} onChange={setTags} options={tagOptions.filter((o) => o.count > 0)} />
      </div>
    </div>
  );
  return { list, controls, filtered: Boolean(tags.length || query.trim() || kind !== "any" || filter !== "all") };
}

/** Détail d'un média à la corbeille : aperçu, délai avant la purge, « Restaurer ». */
function TrashedDetail({ media, onClose }: { media: AdminMediaRow; onClose: () => void }) {
  const router = useRouter();
  const t = useTranslations("media");
  const [busy, start] = useTransition();
  const left = media.deletedAt ? daysLeft(media.deletedAt) : TRASH_DAYS;
  return (
    <aside className="a-sidepanel" aria-labelledby="md-title">
      <div className="a-sidepanel-head">
        <h2 id="md-title">{media.name}</h2>
        <button type="button" className="a-icon-btn" aria-label={t("closeDetail")} onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="a-media-preview" style={media.color ? { backgroundColor: media.color } : undefined}>
        {media.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={media.preview} alt="" />
        ) : (
          <span className="a-media-state">{statusLabel(media.status, t)}</span>
        )}
      </div>
      <p className="a-help">
        {t("trashedNote", { days: left })}
      </p>
      <div className="a-panel-actions">
        <button
          type="button"
          className="a-btn a-btn-primary"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const r = await restoreMediaAction(media.id);
              if (!r.ok) return toast(r.message, "error");
              toast(t("restoredNamed", { name: media.name }));
              onClose();
              setTimeout(() => router.refresh(), 0);
            })
          }
        >
          {t("restore")}
        </button>
      </div>
      <PurgeItem kind="media" id={media.id} name={media.name} lost={t("purgeLost")} />
    </aside>
  );
}

/* ---- Choisir une image ------------------------------------------------------ */

export function MediaPickerDialog({
  open,
  media: initial,
  title,
  onPick,
  onClose,
}: {
  open: boolean;
  media: AdminMediaRow[];
  title?: string;
  onPick: (m: AdminMediaRow) => void;
  onClose: () => void;
}) {
  const t = useTranslations("media");
  const { media, merge } = useMediaState(initial);
  const [zoomed, setZoomed] = useState<AdminMediaRow | null>(null);
  const queue = useUploadQueue();
  const { list, controls } = useFiltered(
    media.filter((m) => m.status !== "failed"),
    queue.tags,
  );
  // Un clic choisit l'image (comme partout dans l'éditeur) ; un fichier envoyé depuis ce sélecteur est choisi dès qu'il est créé.
  const pickRef = useRef(onPick);
  useEffect(() => {
    pickRef.current = onPick;
  });
  const openRef = useRef(open);
  useEffect(() => {
    openRef.current = open;
  });
  useEffect(
    () =>
      queue.onMediaCreated((item, created) => {
        if (!openRef.current) return;
        if (item.batchId && queue.batches.find((b) => b.id === item.batchId)?.origin !== "picker") return;
        void mediaStatusAction([created.id]).then((r) => {
          if (!r.ok) return;
          merge(r.data);
          const row = r.data.find((m) => m.id === created.id);
          if (row && openRef.current) pickRef.current(row);
        });
      }),
    [queue, merge],
  );
  useMediaWatch(media.filter((m) => m.status === "processing").map((m) => m.id), merge);
  return (
    <>
      <ConfirmDialog open={open} title={title ?? t("pickImage")} onClose={onClose}>
        <Uploader origin="picker" multiple={false} label={t("dropOne")} libraryLabel={t("chooseIt")} onSeeLibrary={() => undefined} />
        {controls}
        <p className="a-help">{t("pickerHelp")}</p>
        <div className="a-picker-scroll">
          <MediaGrid items={list} selectedId={null} onSelect={(m) => onPick(m)} onZoom={setZoomed} label={t("kindImages")} />
        </div>
      </ConfirmDialog>
      <MediaPreviewDialog media={zoomed} onClose={() => setZoomed(null)} hint={null} />
    </>
  );
}


/* ---- Écran ------------------------------------------------------------------- */

/**
 * `trashOnly` : seule la corbeille des médias (section de la page Corbeille). Sinon : la médiathèque (`MediaBrowser`), qui n'a
 * plus de corbeille propre, seulement le lien « Corbeille · n » de son en-tête.
 */
export default function MediaLibrary({ initial, trashed, summary, usage, focus, trashOnly = false }: { initial: AdminMediaRow[]; trashed: AdminMediaRow[]; summary: TrashSummary; trashOnly?: boolean; usage: Quota; focus?: { noalt?: boolean; media?: number } }) {
  if (!trashOnly) return <MediaBrowser initial={initial} trashedCount={trashed.length} usage={usage} focus={focus} />;
  return <MediaTrash trashed={trashed} summary={summary} />;
}

function MediaTrash({ trashed, summary }: { trashed: AdminMediaRow[]; summary: TrashSummary }) {
  const t = useTranslations("media");
  const [selected, setSelected] = useState<number | null>(null);
  const current = trashed.find((m) => m.id === selected) ?? null;
  return (
    <div className="a-library" data-detail={current ? "open" : undefined}>
      <div className="a-library-main">
        <div role="tabpanel" id="panel-trash">
          <p className="a-help a-panel-intro">{t("trashIntro", { days: TRASH_DAYS })}</p>
          <EmptyTrash summary={summary} />
          {trashed.length === 0 ? (
            <p className="muted" data-testid="corbeille-vide">
              {t("trashEmpty")}
            </p>
          ) : (
            <MediaGrid items={trashed} selectedId={selected} onSelect={(m) => setSelected(m.id)} label={t("trashGridLabel")} />
          )}
        </div>
      </div>
      {current && <TrashedDetail key={current.id} media={current} onClose={() => setSelected(null)} />}
    </div>
  );
}
