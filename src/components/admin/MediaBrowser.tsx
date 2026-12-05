"use client";

/**
 * Médiathèque (Table lumineuse) : en-tête (Envoyer des fichiers, Créer une animation, lien « Corbeille · n »), alerte d'espace > 90 %,
 * onglets Médias / Étiquettes, barre d'outils (type, usage, recherche, étiquettes, tri, sélection), grille de vignettes,
 * volet de détail, sélection groupée (fenêtres Ajouter / Retirer des étiquettes) et gestion des étiquettes.
 * La corbeille des médias n'est plus ici : elle vit dans /admin/corbeille.
 */
import { useFormatter, useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";

import {
  addMediaTagsAction,
  deleteMediaAction,
  deleteTagAction,
  deleteUnusedTagsAction,
  mediaUsesAction,
  mergeTagsAction,
  pendingUploadsAction,
  removeMediaTagsAction,
  renameTagAction,
  restoreMediaAction,
  retryMediaAction,
  saveMediaAltAction,
  setMediaTagsAction,
} from "@/app/admin/(espace)/medias/actions";
import { formatDuration, isLoop } from "@/lib/video/limits";
import type { AdminMediaRow, MediaUseRow } from "@/lib/admin";
import { tagKey } from "@/lib/tag-key";
import type { TagRow } from "@/lib/tags";

import AnimationDialog from "./AnimationUploader";
import { ConfirmDialog, same, toast, undoToast, useUnsavedGuard } from "./editing";
import { filterMedia } from "./LibraryStrip";
import { stateLabel, statusLabel, useMediaState } from "./media-shared";
import { MediaSortMenuTl, sortMedia, useMediaSort, useTakenDates } from "./media-sort";
import TagField, { TagFilter } from "./MediaTagField";
import PageHead from "./PageHead";
import RowMenu from "./RowMenu";
import Uploader from "./Uploader";
import { hasFiles, ACCEPT, useMediaWatch, useSizeFormat } from "./uploads";
import { isUploaded, useUploadQueue } from "./UploadQueue";

type Kind = "any" | "image" | "video" | "pdf" | "file" | "audio";
type Usage = "all" | "unused" | "noalt";
type L = { fr: string; en: string };

const Ico = ({ d, size }: { d: string[]; size?: number }) => (
  <svg className="tl-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((p) => (
      <path key={p} d={p} />
    ))}
  </svg>
);
const UPLOAD = ["M12 16V4M7 9l5-5 5 5", "M4 20h16"];
const ANIM = ["M3 5h18v14H3z", "M10 9.5v5l4.5-2.5z"];
const SEARCH = ["M5 11a6 6 0 1 0 12 0a6 6 0 1 0-12 0", "M20 20l-4.5-4.5"];
const X = ["M6 6l12 12M18 6L6 18"];
const WARN = ["M12 3l10 18H2z", "M12 10v5M12 18h.01"];
const CHECK = ["M5 12.5l4.5 4.5L19 7.5"];
const FILE = ["M7 3h7l4 4v14H7z", "M14 3v4h4"];
const AUDIO = ["M4 9h4l5-4v14l-5-4H4z", "M16.5 9a4 4 0 0 1 0 6"];
const PLAY = ["M8 5v14l11-7z"];

/* ---- Vignette ---------------------------------------------------------------- */

function Thumb({ m, selected, checking, checked, onOpen }: { m: AdminMediaRow; selected: boolean; checking: boolean; checked: boolean; onOpen: () => void }) {
  const t = useTranslations("media");
  const { formatBytes } = useSizeFormat();
  const on = checking ? checked : selected;
  const noAlt = m.kind === "image" && m.status === "ready" && !m.alt.fr.trim();
  return (
    <figure className={`tl-thumb ml-thumb${on ? " is-selected" : ""}`} aria-selected={on || undefined} data-status={m.status}>
      <button type="button" className={`tl-crop ml-crop${on ? " is-selected" : ""}`} title={m.name} aria-label={m.name} aria-pressed={on} onClick={onOpen} data-testid="media-tile">
        <span className="tl-thumb__art">
          {m.status === "failed" ? (
            <span className="tl-thumb__over tl-thumb__over--error">
              <Ico d={WARN} size={32} />
              {t("failed")}
            </span>
          ) : m.kind === "file" || m.kind === "audio" || (m.kind === "pdf" && !m.thumb) ? (
            <span className="tl-noart">
              <Ico d={m.kind === "audio" ? AUDIO : FILE} size={48} />
              {m.kind === "audio" ? "Audio" : m.kind === "pdf" ? "PDF" : t("kindFileSingular")}
            </span>
          ) : (
            <>
              {m.thumb && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.thumb} alt="" loading="lazy" />
              )}
              {m.kind === "pdf" && <span className="tl-thumb__badge">PDF</span>}
              {m.kind === "video" && m.status === "ready" && (
                <span className="tl-thumb__badge">
                  <Ico d={PLAY} size={10} />
                  {formatDuration(m.duration)}
                  {isLoop(m) && <span> · {t("loop")}</span>}
                </span>
              )}
              {m.status === "processing" && (
                <span className="tl-thumb__over">
                  {stateLabel(m, t)}
                  {m.kind === "video" && m.progress !== null && (
                    <span className="tl-progress" role="progressbar" aria-valuenow={m.progress} aria-valuemin={0} aria-valuemax={100} aria-label={t("convertingOf", { name: m.name })}>
                      <i style={{ width: `${m.progress}%` }} />
                    </span>
                  )}
                </span>
              )}
            </>
          )}
          {checking && (
            <span className="tl-thumb__check" aria-hidden="true">
              {checked && <Ico d={CHECK} size={16} />}
            </span>
          )}
        </span>
      </button>
      <figcaption className="tl-thumb__cap ml-cap">
        <span className="tl-thumb__name" title={m.name}>
          {m.name}
        </span>
        <span className="tl-thumb__meta">
          {m.status !== "ready" ? <span className={m.status === "failed" ? "ml-danger" : undefined}>{stateLabel(m, t)}</span> : m.kind === "file" || m.kind === "audio" ? formatBytes(m.size) : m.kind === "pdf" && m.uses === 0 ? formatBytes(m.size) : t("usedTimes", { count: m.uses })}
        </span>
        {noAlt && (
          <span className="tl-thumb__missing" data-testid="alt-missing">
            <Ico d={WARN} size={14} />
            {t("filterNoAlt")}
          </span>
        )}
        {m.tags.length > 0 && (
          <span className="tl-row ml-tags">
            {m.tags.slice(0, 3).map((tag) => (
              <span key={tag.id} className="tl-badge tl-badge--outline">
                {tag.label}
              </span>
            ))}
            {m.tags.length > 3 && <span className="tl-meta">+{m.tags.length - 3}</span>}
          </span>
        )}
      </figcaption>
    </figure>
  );
}

/* ---- Description FR / EN ----------------------------------------------------- */

function AltField({ value, onChange }: { value: L; onChange: (v: L) => void }) {
  const t = useTranslations("media");
  const [lang, setLang] = useState<"fr" | "en">("fr");
  return (
    <div className="tl-field" data-testid="alt-field">
      <div className="tl-field__top">
        <label className="tl-label" htmlFor="md-alt">
          {t("altLabel")}
        </label>
        <span className="tl-lang" role="group" aria-label={t("langOf")}>
          {(["fr", "en"] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>
              {l.toUpperCase()}
              {!value[l].trim() && <span className="tl-lang__todo" role="img" aria-label={t("toTranslate")} />}
            </button>
          ))}
        </span>
      </div>
      <textarea id="md-alt" className="tl-textarea" rows={3} lang={lang} value={value[lang]} onChange={(e) => onChange({ ...value, [lang]: e.target.value })} />
      <span className="tl-field__help">{t("altHelp")}</span>
    </div>
  );
}

/* ---- Détail ------------------------------------------------------------------- */

function MediaDetail({ media, onClose, onDeleted }: { media: AdminMediaRow; onClose: () => void; onDeleted: () => void }) {
  const router = useRouter();
  const t = useTranslations("media");
  const tc = useTranslations("common");
  const format = useFormatter();
  const { formatBytes } = useSizeFormat();
  const [alt, setAlt] = useState(media.alt);
  const [savedAlt, setSavedAlt] = useState(media.alt);
  const [uses, setUses] = useState<MediaUseRow[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [busy, start] = useTransition();
  const dirty = !same(alt, savedAlt);
  // Une vidéo garde son champ : le titre de la demoreel hébergée (bloc Vidéo) est la description du média.
  const hasAlt = media.kind === "image" || media.kind === "video";
  const { tags: tagOptions, refreshTags } = useUploadQueue();
  const [tags, setTags] = useState(media.tags.map((tag) => tag.label));

  const saveAlt = useCallback(async (): Promise<boolean> => {
    const r = await saveMediaAltAction(media.id, alt);
    if (!r.ok) {
      toast(r.message, "error");
      return false;
    }
    setSavedAlt(alt);
    toast(t("altSaved"));
    setTimeout(() => router.refresh(), 0);
    return true;
  }, [alt, media.id, router, t]);
  useUnsavedGuard(dirty, undefined, { object: t("altObject"), save: saveAlt });

  const saveTags = (next: string[]) => {
    const before = tags;
    setTags(next);
    void setMediaTagsAction(media.id, next).then((r) => {
      if (!r.ok) {
        setTags(before);
        return toast(r.message, "error");
      }
      refreshTags();
      setTimeout(() => router.refresh(), 0);
    });
  };

  useEffect(() => {
    let live = true;
    void mediaUsesAction(media.id).then((r) => live && r.ok && setUses(r.data));
    return () => {
      live = false;
    };
  }, [media.id]);

  // Échap ferme le volet (sauf si une fenêtre ou un champ en cours de saisie le garde).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || document.querySelector("dialog[open]")) return;
      const el = document.activeElement as HTMLElement | null;
      if (el?.closest('[role="combobox"], textarea, input') && el.tagName !== "BODY") return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Un média utilisé ne se supprime pas : bouton inactif, endroits listés (cliquables) juste au-dessus.
  const count = uses?.length ?? media.uses;
  const inUse = count > 0;

  return (
    <aside className="tl-drawer tl-drawer--inline ml-detail" aria-labelledby="md-title" data-testid="media-detail">
      <div className="tl-drawer__head">
        <h2 className="tl-drawer__title" id="md-title">
          {media.name}
        </h2>
        <button type="button" className="tl-iconbtn" aria-label={t("closeDetail")} onClick={onClose}>
          <Ico d={X} />
        </button>
      </div>
      <div className="tl-drawer__body">
        <span className="tl-thumb__art ml-preview" style={media.color ? { backgroundColor: media.color } : undefined}>
          {media.kind === "video" && media.videoSrc ? (
            <video src={media.videoSrc} poster={media.preview ?? undefined} controls preload="metadata" playsInline aria-label={t("playback", { name: media.name })} />
          ) : media.preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={media.preview} alt="" />
          ) : (
            <span className="tl-noart">
              <Ico d={media.kind === "audio" ? AUDIO : FILE} size={48} />
              {statusLabel(media.status, t)}
            </span>
          )}
        </span>
        {media.status === "failed" && (
          <div className="tl-banner tl-banner--danger" role="alert">
            <Ico d={WARN} />
            <div className="tl-banner__body">
              <b>{t("processFailed")}</b>
              <p>{media.error || t("processFailedHelp")}</p>
              <button
                type="button"
                className="tl-btn tl-btn--sm"
                disabled={busy}
                onClick={() =>
                  start(async () => {
                    const r = await retryMediaAction(media.id);
                    if (!r.ok) return toast(r.message, "error");
                    toast(t("reprocessed"));
                    setTimeout(() => router.refresh(), 0);
                  })
                }
              >
                {t("retry")}
              </button>
            </div>
          </div>
        )}
        <dl className="ml-facts">
          <dt className="tl-meta">{t("dimensions")}</dt>
          <dd>
            <span className="tl-num">{media.width && media.height ? `${media.width} × ${media.height}` : "—"}</span>
          </dd>
          <dt className="tl-meta">{t("weight")}</dt>
          <dd>
            <span className="tl-num">{formatBytes(media.size)}</span>
          </dd>
          <dt className="tl-meta">{t("addedOn")}</dt>
          <dd>{format.dateTime(new Date(media.createdAt), { day: "numeric", month: "short", year: "numeric" })}</dd>
          {media.kind === "video" && (
            <>
              <dt className="tl-meta">{t("duration")}</dt>
              <dd>
                {formatDuration(media.duration) || "—"}
                {media.hasAudio === false && ` · ${t("noSound")}`}
                {isLoop(media) && ` · ${t("playsInLoop")}`}
              </dd>
            </>
          )}
          <dt className="tl-meta">{t("state")}</dt>
          <dd>
            <span className={`tl-status ${media.status === "ready" ? "tl-status--ok" : media.status === "failed" ? "tl-status--danger" : "tl-status--info"}`}>
              {media.status === "ready" && <Ico d={CHECK} />}
              {stateLabel(media, t)}
            </span>
          </dd>
        </dl>

        {hasAlt && (
          <>
            <AltField value={alt} onChange={setAlt} />
            {media.kind === "image" && !alt.fr.trim() && (
              <div className="tl-banner tl-banner--warn" role="status">
                <Ico d={WARN} />
                <div className="tl-banner__body">
                  <b>{t("noAltNotice")}</b>
                </div>
              </div>
            )}
            <div className="tl-savebar ml-savebar">
              <span className="tl-savebar__state" role="status">
                {dirty ? t("notSaved") : <><Ico d={CHECK} />{tc("saved")}</>}
              </span>
              <button type="button" className="tl-btn tl-btn--primary" disabled={!dirty || busy} onClick={() => start(async () => void (await saveAlt()))}>
                {tc("save")}
              </button>
            </div>
          </>
        )}

        <TagField label={t("tags")} value={tags} onChange={saveTags} options={tagOptions} help={t("tagsSavedHelp")} />

        <div>
          <h3 className="tl-label ml-h3">{t("usedIn")}</h3>
          {uses === null ? (
            <p className="tl-meta">{t("searching")}</p>
          ) : uses.length === 0 ? (
            <p className="tl-meta">{t("usedNowhere")}</p>
          ) : (
            <ul className="ml-uses" data-testid="media-usages">
              {uses.map((u, i) =>
                u.kind === "slot" ? (
                  <li key={i}>
                    {t("usageProject")} <Link href={u.trashed ? "/admin/corbeille" : `/admin/projets/${u.projectId}`}>{u.projectTitle}</Link> · {u.slotTitle}
                    {u.draftPage && <span className="tl-meta"> {t("usageDraft", { page: u.draftPage })}</span>}
                    {u.trashed && <span className="tl-meta"> {t("usageProjectTrashed")}</span>}
                  </li>
                ) : (
                  <li key={i}>
                    {u.logo ? t("usageLogo") : t("usageBlock", { type: u.blockType })} <Link href={u.trashed ? "/admin/corbeille" : `/admin/pages/${u.pageId}/editer`}>{u.pageTitle}</Link>
                    {u.trashed && <span className="tl-meta"> {t("usagePageTrashed")}</span>}
                  </li>
                ),
              )}
            </ul>
          )}
        </div>

        <section className="tl-danger" aria-labelledby="md-dz">
          <h4 className="tl-danger__head" id="md-dz">
            {t("dangerZone")}
          </h4>
          <div className="tl-danger__row">
            <div>
              <b>{t(`delete_${media.kind}`)}</b>
              <p id="md-use-note">{inUse ? t("inUseNote", { count }) : t("deleteBody", { days: 30 })}</p>
            </div>
            <button
              type="button"
              className="tl-btn"
              disabled={media.status === "processing" || inUse}
              aria-describedby="md-use-note"
              onClick={() => {
                setRefusal(null);
                setConfirm(true);
              }}
            >
              {t(`delete_${media.kind}`)}
            </button>
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={confirm}
        title={t(`deleteTitle_${media.kind}`, { name: media.name })}
        confirmLabel={tc("delete")}
        danger
        busy={busy}
        confirmDisabled={uses === null || inUse}
        onClose={() => {
          setConfirm(false);
          setRefusal(null);
        }}
        onConfirm={() =>
          start(async () => {
            const r = await deleteMediaAction(media.id);
            if (!r.ok) {
              setRefusal(r.message);
              return;
            }
            setConfirm(false);
            undoToast(media.name, () =>
              void restoreMediaAction(media.id).then((res) => {
                if (!res.ok) return toast(res.message, "error");
                toast(t(`restored_${media.kind}`));
                router.refresh();
              }),
            );
            onDeleted();
            setTimeout(() => router.refresh(), 0);
          })
        }
      >
        {uses === null ? <p className="tl-meta">{t("checkingUse")}</p> : inUse ? <p>{t("inUseNote", { count })}</p> : <p className="tl-meta">{t("deleteBody", { days: 30 })}</p>}
        {refusal && (
          <p className="tl-field__error" role="alert">
            {refusal}
          </p>
        )}
      </ConfirmDialog>
    </aside>
  );
}

/* ---- Envois interrompus ------------------------------------------------------ */

function PendingUploads({ onResume }: { onResume: (file: File, id: string) => void }) {
  const t = useTranslations("media");
  const { formatBytes, formatSent } = useSizeFormat();
  const [list, setList] = useState<{ id: string; name: string; size: number; offset: number }[]>([]);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  useEffect(() => {
    let live = true;
    void pendingUploadsAction().then((r) => live && r.ok && setList(r.data));
    return () => {
      live = false;
    };
  }, []);
  if (!list.length) return null;
  return (
    <section className="tl-panel ml-pending" aria-labelledby="pending-title">
      <div className="tl-panel__head">
        <h2 className="tl-panel__title" id="pending-title">
          {t("interruptedUploads")}
        </h2>
      </div>
      <ul className="tl-list">
        {list.map((u) => (
          <li key={u.id} className="tl-item ml-pending__item">
            <span>
              <span className="tl-item__title">{u.name}</span>
              <span className="tl-item__meta">{t("received", { amount: formatSent(u.offset, u.size) })}</span>
              {error?.id === u.id && (
                <span className="tl-field__error" role="alert">
                  {error.message}
                </span>
              )}
            </span>
            <span className="tl-row">
              <label className="tl-btn tl-btn--sm ml-filebtn">
                {t("resume")}
                <input
                  type="file"
                  className="tl-sr"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    if (file.name !== u.name || file.size !== u.size) {
                      setError({ id: u.id, message: t("pickOriginal", { name: u.name, size: formatBytes(u.size) }) });
                      return;
                    }
                    setError(null);
                    setList((l) => l.filter((x) => x.id !== u.id));
                    onResume(file, u.id);
                  }}
                />
              </label>
              <button
                type="button"
                className="tl-btn tl-btn--sm tl-btn--quiet"
                onClick={async () => {
                  await fetch(`/admin/api/upload/${u.id}`, { method: "DELETE" });
                  setList((l) => l.filter((x) => x.id !== u.id));
                  toast(t("uploadCancelled"));
                }}
              >
                {t("cancelUpload")}
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/* ---- Sélection groupée : étiquettes ----------------------------------------- */

function BulkTagsDialog({ mode, ids, media, onClose, onDone }: { mode: "add" | "remove" | null; ids: number[]; media: AdminMediaRow[]; onClose: () => void; onDone: () => void }) {
  const t = useTranslations("media");
  const { tags: options, refreshTags } = useUploadQueue();
  const [labels, setLabels] = useState<string[]>([]);
  const [busy, start] = useTransition();
  // Étiquettes posées sur au moins un média sélectionné (ce qu'on peut retirer).
  const present = useMemo(() => {
    const map = new Map<string, { label: string; count: number }>();
    const sel = new Set(ids);
    for (const m of media) if (sel.has(m.id)) for (const tg of m.tags) map.set(tagKey(tg.label), { label: tg.label, count: (map.get(tagKey(tg.label))?.count ?? 0) + 1 });
    return [...map.values()];
  }, [media, ids]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- une fenêtre qui s'ouvre repart d'une saisie vide.
    if (mode) setLabels([]);
  }, [mode]);
  const apply = () =>
    start(async () => {
      const r = mode === "add" ? await addMediaTagsAction(ids, labels) : await removeMediaTagsAction(ids, labels);
      if (!r.ok) return toast(r.message, "error");
      toast(t(mode === "add" ? "bulkAdded" : "bulkRemoved", { tags: labels.length, media: ids.length }));
      refreshTags();
      onDone();
    });
  const adding = mode === "add";
  return (
    <ConfirmDialog
      open={mode !== null}
      title={adding ? t("addTags") : t("removeTags")}
      confirmLabel={adding ? t("addToMedia", { count: ids.length }) : t("removeFromMedia", { count: ids.length })}
      confirmDisabled={labels.length === 0}
      busy={busy}
      onClose={onClose}
      onConfirm={apply}
    >
      <TagField label={adding ? t("tagsToAdd") : t("tagsToRemove")} mode={adding ? "edit" : "filter"} value={labels} onChange={setLabels} options={adding ? options : present} placeholder={adding ? undefined : t("filterPlaceholder")} help={adding ? t("tagsEnterHelp") : t("tagsPresentHelp")} />
    </ConfirmDialog>
  );
}

/* ---- Gestion des étiquettes -------------------------------------------------- */

function TagManager({ onChanged }: { onChanged: () => void }) {
  const tr = useTranslations("media");
  const tc = useTranslations("common");
  const locale = useLocale();
  const { tags, refreshTags } = useUploadQueue();
  const [editing, setEditing] = useState<{ id: number; label: string } | null>(null);
  const [merging, setMerging] = useState<{ id: number; into: number | null } | null>(null);
  const [deleting, setDeleting] = useState<TagRow | null>(null);
  const [purging, setPurging] = useState(false);
  const [busy, start] = useTransition();
  const unused = tags.filter((x) => x.count === 0).length;
  const after = (message: string) => {
    toast(message);
    refreshTags();
    onChanged();
  };
  if (!tags.length)
    return (
      <div className="tl-empty" data-testid="tags-empty">
        <h2 className="tl-empty__title">{tr("noTagsTitle")}</h2>
        <p className="tl-empty__text">{tr("noTags")}</p>
      </div>
    );
  return (
    <>
      <div className="tl-toolbar">
        {unused > 0 && (
          <>
            <button type="button" className="tl-btn tl-btn--sm" onClick={() => setPurging(true)}>
              {tr("deleteUnused", { count: unused })}
            </button>
            <span className="tl-help">{tr("unusedHelp")}</span>
          </>
        )}
        <span className="tl-toolbar__count">{tr("tagsCount", { count: tags.length })}</span>
      </div>
      <div className="tl-tablewrap ml-tablewrap">
        <table className="tl-table ml-tags-table" data-testid="tags-table">
          <caption className="tl-sr">{tr("tagsCaption")}</caption>
          <thead>
            <tr>
              <th scope="col">{tr("tagCol")}</th>
              <th scope="col" className="tl-num">
                {tr("mediaCol")}
              </th>
              <th scope="col">
                <span className="tl-sr">{tr("actionsCol")}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {[...tags]
              .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, locale))
              .map((t) => (
                <tr key={t.id}>
                  <th scope="row">
                    {editing?.id === t.id ? (
                      <form
                        className="tl-row ml-inline"
                        onSubmit={(e) => {
                          e.preventDefault();
                          start(async () => {
                            const r = await renameTagAction(t.id, editing.label);
                            if (!r.ok) return toast(r.message, "error");
                            setEditing(null);
                            after(tr("tagRenamed", { name: editing.label.trim() }));
                          });
                        }}
                        onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setEditing(null))}
                      >
                        <label className="tl-sr" htmlFor={`rename-${t.id}`}>
                          {tr("newNameOf", { tag: t.label })}
                        </label>
                        <input id={`rename-${t.id}`} className="tl-input" value={editing.label} maxLength={40} autoFocus onChange={(e) => setEditing({ id: t.id, label: e.target.value })} />
                        <button type="submit" className="tl-btn tl-btn--sm tl-btn--primary" disabled={busy}>
                          {tc("save")}
                        </button>
                        <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" onClick={() => setEditing(null)}>
                          {tc("cancel")}
                        </button>
                      </form>
                    ) : (
                      <>
                        <span className="tl-badge tl-badge--outline">{t.label}</span>
                        {t.count === 0 && <span className="tl-meta"> · {tr("unusedMark")}</span>}
                      </>
                    )}
                  </th>
                  <td className="tl-num">{t.count}</td>
                  <td className="tl-actions">
                    {merging?.id === t.id ? (
                      <span className="tl-row ml-inline">
                        <label className="tl-sr" htmlFor={`merge-${t.id}`}>
                          {tr("mergeInto", { tag: t.label })}
                        </label>
                        <select id={`merge-${t.id}`} className="tl-select tl-select--auto" value={merging.into ?? ""} onChange={(e) => setMerging({ id: t.id, into: Number(e.target.value) || null })}>
                          <option value="">{tr("mergeIntoPlaceholder")}</option>
                          {tags
                            .filter((o) => o.id !== t.id)
                            .map((o) => (
                              <option key={o.id} value={o.id}>
                                {o.label}
                              </option>
                            ))}
                        </select>
                        <button
                          type="button"
                          className="tl-btn tl-btn--sm tl-btn--primary"
                          disabled={!merging.into || busy}
                          onClick={() =>
                            start(async () => {
                              const into = tags.find((o) => o.id === merging.into);
                              const r = await mergeTagsAction(t.id, merging.into);
                              if (!r.ok) return toast(r.message, "error");
                              setMerging(null);
                              after(tr("tagMerged", { from: t.label, into: into?.label ?? "" }));
                            })
                          }
                        >
                          {tr("merge")}
                        </button>
                        <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" onClick={() => setMerging(null)}>
                          {tc("cancel")}
                        </button>
                      </span>
                    ) : (
                      editing?.id !== t.id && (
                        <span className="tl-row ml-rowactions">
                          <button type="button" className="tl-btn tl-btn--sm" onClick={() => setEditing({ id: t.id, label: t.label })} aria-label={tr("renameTag", { tag: t.label })}>
                            {tc("rename")}
                          </button>
                          <RowMenu
                            label={tr("tagMore", { tag: t.label })}
                            title={tr("tagActions", { tag: t.label })}
                            items={[
                              { key: "merge", label: tr("mergeMenu"), disabled: tags.length < 2, onSelect: () => setMerging({ id: t.id, into: null }), testId: "tag-merge" },
                              { key: "delete", label: tr("deleteTagMenu"), icon: "trash", danger: true, onSelect: () => setDeleting(t), testId: "tag-delete" },
                            ]}
                          />
                        </span>
                      )
                    )}
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      <ConfirmDialog
        open={purging}
        title={tr("purgeTitle", { count: unused })}
        confirmLabel={tc("delete")}
        danger
        busy={busy}
        onClose={() => setPurging(false)}
        onConfirm={() =>
          start(async () => {
            const r = await deleteUnusedTagsAction();
            if (!r.ok) return toast(r.message, "error");
            setPurging(false);
            after(tr("purgedUnused", { count: r.data.deleted }));
          })
        }
      >
        <p>{tr("noMediaTouched")}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={deleting !== null}
        title={tr("deleteTagTitle", { tag: deleting?.label ?? "" })}
        confirmLabel={tr("deleteTagConfirm")}
        danger
        busy={busy}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          start(async () => {
            if (!deleting) return;
            const r = await deleteTagAction(deleting.id);
            if (!r.ok) return toast(r.message, "error");
            const label = deleting.label;
            setDeleting(null);
            after(tr("tagDeleted", { tag: label }));
          })
        }
      >
        <p>{deleting?.count ? tr("deleteTagBody", { count: deleting.count }) : tr("tagOnNoMedia")}</p>
      </ConfirmDialog>
    </>
  );
}

/* ---- Écran -------------------------------------------------------------------- */

export type Quota = { used: string; quota: string | null; ratio: number | null };

export default function MediaBrowser({ initial, trashedCount, usage, focus }: { initial: AdminMediaRow[]; trashedCount: number; usage: Quota; /** Arrivée depuis un avertissement de publication : liste des images sans description, image à décrire. */ focus?: { noalt?: boolean; media?: number } }) {
  const router = useRouter();
  const t = useTranslations("media");
  const queue = useUploadQueue();
  const { media: base, merge } = useMediaState(initial);
  const media = useTakenDates(base);
  const [selected, setSelected] = useState<number | null>(focus?.media ?? null);
  const [tab, setTab] = useState<"media" | "tags">("media");
  const [checked, setChecked] = useState<Set<number> | null>(null);
  const [bulk, setBulk] = useState<"add" | "remove" | null>(null);
  const [animation, setAnimation] = useState(false);
  const [dropping, setDropping] = useState<number | null>(null);
  const [kind, setKind] = useState<Kind>("any");
  const [usageFilter, setUsageFilter] = useState<Usage>(focus?.noalt ? "noalt" : "all");
  const [query, setQuery] = useState("");
  const [filterTags, setFilterTags] = useState<string[]>([]);
  const [sort, setSort] = useMediaSort();
  const sendInput = useRef<HTMLInputElement>(null);

  const refresh = useCallback(() => setTimeout(() => router.refresh(), 0), [router]);
  useEffect(() => queue.onMediaCreated(() => refresh()), [queue, refresh]);
  useMediaWatch(
    media.filter((m) => m.status === "processing").map((m) => m.id),
    merge,
  );

  const list = useMemo(
    () => sortMedia(filterMedia(media, filterTags, query).filter((m) => (kind === "any" || m.kind === kind) && (usageFilter === "all" || (usageFilter === "unused" && m.uses === 0) || (usageFilter === "noalt" && !m.alt.fr.trim()))), sort),
    [media, filterTags, query, kind, usageFilter, sort],
  );
  const filtered = Boolean(filterTags.length || query.trim() || kind !== "any" || usageFilter !== "all");
  const clearFilters = () => {
    setKind("any");
    setUsageFilter("all");
    setQuery("");
    setFilterTags([]);
  };
  const current = media.find((m) => m.id === selected) ?? null;

  // Envoi : les fichiers rejoignent le lot en cours de la page (mêmes étiquettes), comme dans le panneau d'envoi.
  const send = useCallback(
    (files: File[]) => {
      if (!files.length) return;
      const batch = queue.batches.filter((b) => b.origin === "medias" && !b.dismissed).at(-1);
      const items = batch ? queue.items.filter((i) => i.batchId === batch.id) : [];
      const done = items.length > 0 && items.every(isUploaded);
      queue.addFiles(files, { origin: "medias", batchId: batch && !done ? batch.id : undefined });
    },
    [queue],
  );
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });

  // Dépôt n'importe où dans la page : une zone couvre la grille tant que des fichiers sont glissés au-dessus.
  useEffect(() => {
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      depth++;
      setDropping(Math.max(1, e.dataTransfer?.items?.length ?? 1));
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e.dataTransfer)) e.preventDefault();
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e.dataTransfer)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDropping(null);
    };
    const onDrop = (e: DragEvent) => {
      depth = 0;
      setDropping(null);
      if (e.defaultPrevented || !hasFiles(e.dataTransfer)) return;
      e.preventDefault();
      sendRef.current([...(e.dataTransfer?.files ?? [])]);
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  const pct = usage.ratio === null ? null : Math.round(usage.ratio * 100);
  const full = pct !== null && pct >= 90;
  const empty = media.length === 0;

  const sendButton = (
    <button type="button" className="tl-btn tl-btn--primary" onClick={() => sendInput.current?.click()} data-testid="send-files">
      <Ico d={UPLOAD} />
      {t("sendFiles")}
    </button>
  );

  return (
    <div className="ml-page" data-detail={current && tab === "media" ? "open" : undefined}>
      <PageHead
        title={t("title")}
        intro={t("intro")}
        trash={{ href: "/admin/corbeille", label: t("trashLink", { count: trashedCount }) }}
        actions={
          <>
            <button type="button" className="tl-btn" onClick={() => setAnimation(true)} data-testid="anim-open">
              <Ico d={ANIM} />
              {t("createAnimation")}
            </button>
            {!empty && sendButton}
          </>
        }
      />
      <input ref={sendInput} type="file" accept={ACCEPT} multiple hidden onChange={(e) => {
          send([...(e.target.files ?? [])]);
          e.target.value = "";
        }} aria-label={t("sendFiles")} />

      {full && (
        <div className="tl-banner tl-banner--warn ml-quota" role="status" data-testid="quota-warning">
          <Ico d={WARN} />
          <div className="tl-banner__body">
            <b>{t("quotaTitle")}</b>
            <p>{t("quotaBody", { percent: pct, used: usage.used, quota: usage.quota ?? "" })}</p>
          </div>
        </div>
      )}

      <div className="tl-tabs" role="tablist" aria-label={t("title")}>
        <button type="button" role="tab" id="tab-media" aria-selected={tab === "media"} aria-controls="panel-media" onClick={() => setTab("media")}>
          {t("tabMedia")} <span className="tl-count tl-count--neutral">{media.length}</span>
        </button>
        <button type="button" role="tab" id="tab-tags" aria-selected={tab === "tags"} aria-controls="panel-tags" onClick={() => setTab("tags")}>
          {t("tags")} <span className="tl-count tl-count--neutral">{queue.tags.length}</span>
        </button>
        <span className="tl-spacer" />
        <div className="tl-meter ml-meter">
          <span>
            {t.rich("usedSpace", { b: (c) => <b>{c}</b>, used: usage.used })}
            {usage.quota && t("usedSpaceOf", { quota: usage.quota })}
          </span>
          <span className={`tl-progress${full ? " tl-progress--error" : ""}`} role="progressbar" aria-valuenow={pct ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label={t("usedPercent", { percent: pct ?? 0 })}>
            <i style={{ width: `${Math.min(100, pct ?? 0)}%` }} />
          </span>
        </div>
      </div>

      <Uploader origin="medias" libraryLabel={t("see")} onSeeLibrary={() => setTab("media")} />
      <PendingUploads onResume={(file, id) => queue.addFiles([file], { origin: "medias", resumeId: id })} />

      {tab === "media" ? (
        <div role="tabpanel" id="panel-media" aria-labelledby="tab-media">
          {empty ? (
            <section className="tl-panel">
              <div className="tl-empty" data-testid="media-empty">
                <div className="tl-empty__sheet">
                  <span className="tl-punch" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
                <h2 className="tl-empty__title">{t("emptyTitle")}</h2>
                <p className="tl-empty__text">{t("emptyText")}</p>
                {sendButton}
                <p className="tl-meta">{t("emptyHint")}</p>
              </div>
            </section>
          ) : (
            <div className={current ? "tl-split tl-split--drawer ml-split" : undefined}>
              <div className="ml-main">
                {checked ? (
                  <div className="tl-toolbar tl-toolbar--selection" role="region" aria-label={t("selection")}>
                    <b aria-live="polite">{t("selectedCount", { count: checked.size })}</b>
                    <button type="button" className="tl-btn tl-btn--sm" disabled={checked.size === 0} onClick={() => setBulk("add")}>
                      {t("addTags")}
                    </button>
                    <button type="button" className="tl-btn tl-btn--sm" disabled={checked.size === 0} onClick={() => setBulk("remove")}>
                      {t("removeTags")}
                    </button>
                    {list.length > 0 && (
                      <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" onClick={() => setChecked(new Set(list.map((m) => m.id)))}>
                        {t("selectAll", { count: list.length })}
                      </button>
                    )}
                    <span className="tl-spacer" />
                    <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" onClick={() => setChecked(null)}>
                      {t("endSelection")}
                    </button>
                  </div>
                ) : (
                  <div className="tl-toolbar ml-toolbar">
                    <div className="tl-seg" role="group" aria-label={t("kindGroup")}>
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
                    <div className="tl-seg" role="group" aria-label={t("filterGroup")}>
                      {(
                        [
                          ["all", t("filterAll")],
                          ["unused", t("filterUnused")],
                          ["noalt", t("filterNoAlt")],
                        ] as const
                      ).map(([k, l]) => (
                        <button key={k} type="button" aria-pressed={usageFilter === k} onClick={() => setUsageFilter(k)}>
                          {l}
                        </button>
                      ))}
                    </div>
                    <div className="tl-search">
                      <Ico d={SEARCH} />
                      <input className="tl-input" type="search" placeholder={t("searchNameTagPlaceholder")} aria-label={t("searchNameTag")} value={query} onChange={(e) => setQuery(e.target.value)} />
                      {query && (
                        <button type="button" className="tl-iconbtn tl-iconbtn--sm tl-search__clear" aria-label={t("clearSearch")} onClick={() => setQuery("")}>
                          <Ico d={X} />
                        </button>
                      )}
                    </div>
                    <TagFilter value={filterTags} onChange={setFilterTags} options={queue.tags.filter((o) => o.count > 0)} />
                    {filterTags.map((tag) => (
                      <span key={tagKey(tag)} className="tl-chip is-on">
                        {tag}
                        <button type="button" className="tl-chip__x" aria-label={t("removeFilter", { tag })} onClick={() => setFilterTags(filterTags.filter((x) => x !== tag))}>
                          <Ico d={X} size={12} />
                        </button>
                      </span>
                    ))}
                    <span className="tl-toolbar__count" role="status">
                      {t("itemCount", { count: list.length })}
                    </span>
                    <MediaSortMenuTl value={sort} onChange={setSort} />
                    <button type="button" className="tl-btn tl-btn--sm" onClick={() => setChecked(new Set())} disabled={!list.length}>
                      {t("select")}
                    </button>
                  </div>
                )}

                {list.length === 0 ? (
                  <div className="tl-empty ml-nomatch" data-testid="no-match">
                    <h2 className="tl-empty__title">{t("noneMatch")}</h2>
                    <p className="tl-empty__text">{t("noneMatchHelp")}</p>
                    {filtered && (
                      <button type="button" className="tl-btn" onClick={clearFilters}>
                        {t("clearFilters")}
                      </button>
                    )}
                  </div>
                ) : (
                  <div className={`tl-grid ml-grid${current ? " ml-grid--narrow" : ""}`} aria-label={t("gridLabel")} role="list" data-selecting={checked ? true : undefined}>
                    {list.map((m) => (
                      <div key={m.id} role="listitem" className="ml-cell">
                        <Thumb
                          m={m}
                          selected={selected === m.id}
                          checking={checked !== null}
                          checked={checked?.has(m.id) ?? false}
                          onOpen={() => {
                            if (!checked) return setSelected(m.id);
                            const next = new Set(checked);
                            if (next.has(m.id)) next.delete(m.id);
                            else next.add(m.id);
                            setChecked(next);
                          }}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
              {current && <MediaDetail key={current.id} media={current} onClose={() => setSelected(null)} onDeleted={() => setSelected(null)} />}
            </div>
          )}
        </div>
      ) : (
        <div role="tabpanel" id="panel-tags" aria-labelledby="tab-tags">
          <TagManager onChanged={refresh} />
        </div>
      )}

      {dropping !== null && (
        <div className="ml-dropveil" aria-hidden="true">
          <div className="tl-drop is-over">
            <Ico d={UPLOAD} size={24} />
            <b>{t("dropOverlay", { count: dropping })}</b>
            <span>{t("dropOverlayHelp")}</span>
          </div>
        </div>
      )}

      <BulkTagsDialog
        mode={bulk}
        ids={checked ? [...checked] : []}
        media={media}
        onClose={() => setBulk(null)}
        onDone={() => {
          setBulk(null);
          refresh();
        }}
      />
      <AnimationDialog open={animation} onClose={() => setAnimation(false)} onSeeMedia={() => setTab("media")} />
    </div>
  );
}

