"use client";

/**
 * Liens partagés : liste (aperçu, adresse, interrupteur, « Copier le lien », menu « … »), formulaire de création / modification,
 * remplacement du fichier, aperçu, suppression. Changer le nom court d'un lien existant demande d'abord une confirmation (A7).
 */
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { createShareLinkAction, deleteShareLinkAction, replaceShareLinkMediaAction, setShareLinkEnabledAction, updateShareLinkAction } from "@/app/admin/(espace)/liens/actions";
import type { AdminMediaRow } from "@/lib/admin";
import type { ShareLinkRow } from "@/lib/edit/share-links";
import { normalizeShareSlug } from "@/lib/share-links";
import { MediaPickerDialog } from "@/components/admin/MediaLibrary";
import { uploadChunked, useSizeFormat } from "@/components/admin/uploads";
import { ConfirmDialog, toast } from "@/components/admin/editing";

import PageHead from "./PageHead";
import RowMenu, { type MenuItem } from "./RowMenu";

type Props = { initial: ShareLinkRow[]; media: AdminMediaRow[] };

const Ico = ({ d }: { d: string[] }) => (
  <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((p) => (
      <path key={p} d={p} />
    ))}
  </svg>
);
const PLUS = ["M12 5v14M5 12h14"];
const UPLOAD = ["M12 16V4M7 9l5-5 5 5", "M4 20h16"];
const COPY = ["M9 9h11v11H9z", "M5 15V4h11"];
const FILE = ["M7 3h7l4 4v14H7z", "M14 3v4h4"];
const CHECK = ["M5 12.5l4.5 4.5L19 7.5"];

const KINDS: AdminMediaRow["kind"][] = ["image", "video", "pdf", "file", "audio"];

export default function LinksLibrary({ initial, media }: Props) {
  const t = useTranslations("links");
  const router = useRouter();
  const { formatBytes } = useSizeFormat();
  const [links, setLinks] = useState(initial);
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setLinks(initial);
  }
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<ShareLinkRow | null>(null);
  const [slug, setSlug] = useState("");
  const [titleFr, setTitleFr] = useState("");
  const [titleEn, setTitleEn] = useState("");
  const [mediaId, setMediaId] = useState<number | undefined>(undefined);
  const [allowDownload, setAllowDownload] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [mediaOpen, setMediaOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const [deleting, setDeleting] = useState<ShareLinkRow | null>(null);
  const [preview, setPreview] = useState<ShareLinkRow | null>(null);
  const [replacing, setReplacing] = useState<ShareLinkRow | null>(null);
  const [replacePicker, setReplacePicker] = useState(false);
  const [slugWarn, setSlugWarn] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [busy, start] = useTransition();

  const mediaById = new Map(media.map((m) => [m.id, m]));
  const pickable = media.filter((m) => m.status === "ready" && KINDS.includes(m.kind));
  const origin = typeof window !== "undefined" ? window.location.origin : "";

  useEffect(() => {
    if (copiedId === null) return;
    const id = window.setTimeout(() => setCopiedId(null), 2000);
    return () => window.clearTimeout(id);
  }, [copiedId]);

  function openCreate() {
    setEditing(null);
    setSlug("");
    setTitleFr("");
    setTitleEn("");
    setMediaId(undefined);
    setAllowDownload(true);
    setEnabled(true);
    setErrors({});
    setShowForm(true);
  }

  function openEdit(link: ShareLinkRow) {
    setEditing(link);
    setSlug(link.slug);
    setTitleFr(link.title?.fr ?? "");
    setTitleEn(link.title?.en ?? "");
    setMediaId(link.mediaId);
    setAllowDownload(link.allowDownload);
    setEnabled(link.enabled);
    setErrors({});
    setShowForm(true);
  }

  function closeForm() {
    if (busy) return;
    setShowForm(false);
  }

  function replaceMedia(link: ShareLinkRow, id: number) {
    start(async () => {
      const r = await replaceShareLinkMediaAction(link.id, id);
      if (!r.ok) {
        toast(r.message, "error");
        return;
      }
      setReplacing(null);
      toast(t("fileReplaced"));
      router.refresh();
    });
  }

  async function copyLink(link: ShareLinkRow) {
    const url = `${window.location.origin}/fr/l/${link.slug}`;
    const done = () => {
      setCopiedId(link.id);
      toast(t("copied"));
    };
    try {
      await navigator.clipboard.writeText(url);
      done();
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      try {
        if (!document.execCommand("copy")) throw new Error("copy");
        done();
      } catch {
        toast(t("copyFailed"), "error");
      }
      document.body.removeChild(ta);
    }
  }

  async function uploadFile(file: File, then?: (mediaId: number) => void) {
    setUploading(true);
    setUploadProgress(0);
    const res = await uploadChunked(
      file,
      (sent, total) => {
        setUploadProgress(total > 0 ? Math.round((sent / total) * 100) : 0);
      },
      undefined,
      [],
      "file",
    );
    setUploading(false);
    if (!res.ok) return toast(res.message, "error");
    if (then) then(res.media.id);
    else {
      setMediaId(res.media.id);
      toast(t("fileUploaded"));
    }
    router.refresh();
  }

  function save() {
    const payload = { slug, title: { fr: titleFr, en: titleEn }, mediaId, allowDownload, enabled };
    start(async () => {
      const r = editing ? await updateShareLinkAction(editing.id, payload) : await createShareLinkAction(payload);
      setSlugWarn(false);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast(r.message, "error");
        return;
      }
      setShowForm(false);
      toast(t("saved"));
      router.refresh();
    });
  }

  /** A7 : l'ancienne adresse cesse de fonctionner, on le dit avant d'enregistrer (pas à la création). */
  function submit() {
    if (editing && normalizeShareSlug(slug) !== editing.slug) return setSlugWarn(true);
    save();
  }

  function confirmDelete() {
    if (!deleting) return;
    const target = deleting;
    start(async () => {
      const r = await deleteShareLinkAction(target.id);
      setDeleting(null);
      if (!r.ok) return toast(r.message, "error");
      toast(t("deleted"));
      router.refresh();
    });
  }

  function toggleRowEnabled(link: ShareLinkRow) {
    const next = !link.enabled;
    setLinks((prev) => prev.map((l) => (l.id === link.id ? { ...l, enabled: next } : l)));
    start(async () => {
      const r = await setShareLinkEnabledAction(link.id, next);
      if (!r.ok) {
        setLinks((prev) => prev.map((l) => (l.id === link.id ? { ...l, enabled: link.enabled } : l)));
        toast(r.message, "error");
        return;
      }
      toast(t("saved"));
      router.refresh();
    });
  }

  const typeLabel = (kind: AdminMediaRow["kind"] | undefined): string => {
    switch (kind) {
      case "image":
        return t("typeImage");
      case "video":
        return t("typeVideo");
      case "pdf":
        return t("typePdf");
      case "audio":
        return t("typeAudio");
      case "file":
        return t("typeFile");
      default:
        return kind ?? "";
    }
  };

  const selected = mediaId !== undefined ? mediaById.get(mediaId) : undefined;

  const menuItems = (link: ShareLinkRow): MenuItem[] => [
    { key: "preview", label: t("preview"), icon: "eye", onSelect: () => setPreview(link), testId: "link-preview" },
    { key: "open", label: t("openMenu"), onSelect: () => window.open(`${origin}/fr/l/${link.slug}`, "_blank", "noopener"), testId: "link-open" },
    { key: "edit", label: t("editMenu"), icon: "edit", onSelect: () => openEdit(link), testId: "link-edit" },
    { key: "replace", label: t("replaceMenu"), icon: "image", onSelect: () => setReplacing(link), testId: "link-replace" },
    { kind: "sep", key: "sep" },
    { key: "delete", label: t("deleteMenu"), icon: "trash", danger: true, onSelect: () => setDeleting(link), testId: "link-delete" },
  ];

  const newButton = (
    <button type="button" className="tl-btn tl-btn--primary" onClick={openCreate} data-testid="link-create">
      <Ico d={PLUS} />
      {t("create")}
    </button>
  );

  return (
    <div data-testid="links-library">
      <PageHead title={t("title")} intro={t("intro")} actions={links.length > 0 ? newButton : undefined} />

      <section className="tl-panel">
        {links.length === 0 ? (
          <div className="tl-empty" data-testid="links-empty">
            <div className="tl-empty__sheet">
              <span className="tl-punch" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
            <h2 className="tl-empty__title">{t("empty")}</h2>
            <p className="tl-empty__text">{t("emptyText")}</p>
            {newButton}
          </div>
        ) : (
          <ul className="tl-list ln-list" data-testid="links-list" aria-label={t("listLabel")}>
            {links.map((link) => {
              const m = mediaById.get(link.mediaId);
              const state = link.enabled ? t("active") : t("inactive");
              return (
                <li key={link.id} className="tl-item ln-item" data-testid="link-row" data-slug={link.slug}>
                  {m?.thumb && m.kind !== "audio" && m.kind !== "file" ? (
                    <span className="ln-thumb">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={m.thumb} alt="" loading="lazy" />
                    </span>
                  ) : (
                    <span className="tl-noart tl-noart--sm" aria-hidden="true">
                      <Ico d={FILE} />
                    </span>
                  )}
                  <span className="ln-main">
                    <span className="tl-item__title">{link.title?.fr || link.title?.en || m?.name || link.slug}</span>
                    <span className="tl-item__meta">
                      <span className="tl-mono">/fr/l/{link.slug}</span> · <span className="tl-badge tl-badge--neutral">{typeLabel(m?.kind ?? "file")}</span> ·{" "}
                      {m ? (
                        <>
                          {m.name} · {formatBytes(m.size)}
                        </>
                      ) : (
                        <span className="ln-missing">{t("mediaMissing")}</span>
                      )}
                    </span>
                  </span>
                  <span className="tl-row ln-actions">
                    <label className="tl-switch">
                      <input
                        type="checkbox"
                        role="switch"
                        checked={link.enabled}
                        aria-checked={link.enabled}
                        aria-label={t("switchLabel", { slug: link.slug, state })}
                        data-testid="link-enabled-switch"
                        onChange={() => toggleRowEnabled(link)}
                        disabled={busy}
                      />
                      <span>{link.enabled ? t("enabled") : t("inactive").replace(/^./, (c) => c.toUpperCase())}</span>
                    </label>
                    <button type="button" className="tl-btn tl-btn--sm" onClick={() => void copyLink(link)} data-testid="link-copy">
                      <Ico d={copiedId === link.id ? CHECK : COPY} />
                      {copiedId === link.id ? t("copied") : t("copy")}
                    </button>
                    <RowMenu label={t("moreActions", { slug: link.slug })} title={t("actionsTitle", { slug: link.slug })} items={menuItems(link)} testId="link-menu" />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Création / modification */}
      <ConfirmDialog
        open={showForm}
        title={editing ? t("editTitle") : t("createTitle")}
        confirmLabel={t("save")}
        busy={busy}
        confirmDisabled={uploading}
        onClose={closeForm}
        onConfirm={submit}
      >
        <form
          className="ln-form"
          data-testid="link-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!uploading) submit();
          }}
        >
          <div className="tl-field">
            <label className="tl-label" htmlFor="link-slug">
              {t("slug")}
            </label>
            <span className="tl-affix">
              <span className="tl-affix__part">/fr/l/</span>
              <input
                id="link-slug"
                className="tl-input tl-input--mono"
                value={slug}
                autoFocus
                aria-invalid={errors.slug ? true : undefined}
                onChange={(e) => setSlug(normalizeShareSlug(e.target.value, { typing: true }))}
                onBlur={() => setSlug(normalizeShareSlug(slug))}
                data-testid="link-slug"
              />
            </span>
            {errors.slug ? (
              <span className="tl-field__error" role="alert">
                {errors.slug}
              </span>
            ) : (
              <span className="tl-field__help">{t("slugHelp")}</span>
            )}
          </div>
          <div className="tl-field">
            <label className="tl-label" htmlFor="link-title-fr">
              {t("titleFr")}
            </label>
            <input
              id="link-title-fr"
              className="tl-input"
              value={titleFr}
              onChange={(e) => setTitleFr(e.target.value)}
              onBlur={() => {
                if (slug === "") setSlug(normalizeShareSlug(titleFr));
              }}
              data-testid="link-title-fr"
            />
          </div>
          <div className="tl-field">
            <label className="tl-label" htmlFor="link-title-en">
              {t("titleEn")} <span className="tl-label__opt">· {t("optional")}</span>
            </label>
            <input id="link-title-en" className="tl-input" value={titleEn} onChange={(e) => setTitleEn(e.target.value)} data-testid="link-title-en" />
          </div>
          <div className="tl-field">
            <span className="tl-label">{t("media")}</span>
            <div className="tl-row ln-mediafield">
              <span className={selected ? "ln-medianame" : "tl-meta"}>{selected?.name ?? t("noMedia")}</span>
              {selected && <span className="tl-badge tl-badge--neutral">{typeLabel(selected.kind)}</span>}
              <span className="tl-spacer" />
              <button type="button" className="tl-btn tl-btn--sm" onClick={() => setMediaOpen(true)} data-testid="link-pick-media">
                {mediaId !== undefined ? t("changeFile") : t("chooseMedia")}
              </button>
              <button type="button" className="tl-btn tl-btn--sm" onClick={() => fileInputRef.current?.click()} disabled={uploading} data-testid="link-upload-file">
                <Ico d={UPLOAD} />
                {uploading ? `${t("sending")} ${uploadProgress} %` : t("uploadFile")}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void uploadFile(f);
                  e.target.value = "";
                }}
              />
            </div>
            {errors.mediaId && (
              <span className="tl-field__error" role="alert">
                {errors.mediaId}
              </span>
            )}
          </div>
          {selected?.kind === "file" ? (
            <p className="tl-meta">{t("fileAlwaysDownload")}</p>
          ) : (
            <label className="tl-switch">
              <input type="checkbox" role="switch" checked={allowDownload} onChange={(e) => setAllowDownload(e.target.checked)} data-testid="link-allow-download" />
              <span>{t("allowDownload")}</span>
            </label>
          )}
          <label className="tl-switch">
            <input type="checkbox" role="switch" checked={enabled} aria-checked={enabled} onChange={(e) => setEnabled(e.target.checked)} data-testid="link-enabled-switch" />
            <span>
              {t("enabled")}
              <small>{t("enabledHelp")}</small>
            </span>
          </label>
          <button type="submit" hidden />
        </form>
      </ConfirmDialog>

      {/* A7 : le nom court change, l'ancienne adresse ne marchera plus. */}
      <ConfirmDialog
        open={slugWarn}
        title={t("slugWarnTitle", { slug: editing?.slug ?? "" })}
        confirmLabel={t("slugWarnConfirm")}
        danger
        busy={busy}
        onClose={() => setSlugWarn(false)}
        onConfirm={save}
      >
        <p data-testid="slug-warning">{t("slugWarnBody")}</p>
      </ConfirmDialog>

      {/* Aperçu */}
      <ConfirmDialog
        open={preview !== null}
        title={preview ? (mediaById.get(preview.mediaId)?.name ?? preview.slug) : ""}
        onClose={() => setPreview(null)}
        extra={
          preview && (
            <a className="tl-btn" href={`${origin}/fr/l/${preview.slug}`} target="_blank" rel="noopener">
              {t("openPublicPage")}
            </a>
          )
        }
      >
        {preview && (
          <div className="ln-preview" data-testid="link-preview-dialog">
            {(() => {
              const m = mediaById.get(preview.mediaId);
              if (!m) return <p className="tl-meta">{t("mediaMissing")}</p>;
              if (m.kind === "image") {
                const src = m.preview ?? m.thumb ?? "";
                // eslint-disable-next-line @next/next/no-img-element
                return src ? <img src={src} alt={m.name} /> : null;
              }
              if (m.kind === "video") {
                return m.videoSrc ? <video src={m.videoSrc} poster={m.preview ?? m.thumb ?? undefined} controls preload="none" playsInline /> : null;
              }
              if (m.kind === "pdf") {
                const src = m.preview ?? m.thumb ?? "";
                return src ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={src} alt={m.name} />
                    <p className="tl-meta">{t("firstPage")}</p>
                  </>
                ) : null;
              }
              if (m.kind === "audio") return <audio controls preload="none" src={`/media/${m.key}`} />;
              return (
                <>
                  <p>{m.name}</p>
                  <p className="tl-meta">{formatBytes(m.size)}</p>
                </>
              );
            })()}
          </div>
        )}
      </ConfirmDialog>

      {/* Choisir le média du formulaire */}
      <MediaPickerDialog
        open={mediaOpen}
        media={pickable}
        title={t("chooseMedia")}
        onClose={() => setMediaOpen(false)}
        onPick={(m) => {
          setMediaId(m.id);
          setMediaOpen(false);
        }}
      />

      {/* Remplacer le fichier d'un lien : il garde son adresse */}
      <ConfirmDialog open={replacing !== null && !replacePicker} title={t("replaceFile")} onClose={() => setReplacing(null)} busy={busy || uploading}>
        {replacing && (
          <div className="ln-replace" data-testid="link-replace-dialog">
            <p>{t("replaceIntro", { slug: replacing.slug })}</p>
            <div className="tl-row ln-mediafield">
              <span className="ln-medianame">{mediaById.get(replacing.mediaId)?.name ?? t("mediaMissing")}</span>
              {mediaById.get(replacing.mediaId) && <span className="tl-badge tl-badge--neutral">{typeLabel(mediaById.get(replacing.mediaId)?.kind)}</span>}
            </div>
            <p className="tl-meta">{t("dropOrPick")}</p>
            <div className="tl-row">
              <button type="button" className="tl-btn" onClick={() => replaceInputRef.current?.click()} disabled={uploading}>
                <Ico d={UPLOAD} />
                {uploading ? `${t("sending")} ${uploadProgress} %` : t("chooseFile")}
              </button>
              <button type="button" className="tl-btn" onClick={() => setReplacePicker(true)} disabled={uploading}>
                {t("chooseInLibrary")}
              </button>
              <input
                ref={replaceInputRef}
                type="file"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  const target = replacing;
                  e.target.value = "";
                  if (f && target) void uploadFile(f, (id) => replaceMedia(target, id));
                }}
              />
            </div>
          </div>
        )}
      </ConfirmDialog>
      <MediaPickerDialog
        open={replacing !== null && replacePicker}
        media={pickable}
        title={t("chooseMedia")}
        onClose={() => setReplacePicker(false)}
        onPick={(m) => {
          const target = replacing;
          setReplacePicker(false);
          if (target) replaceMedia(target, m.id);
        }}
      />

      <ConfirmDialog open={deleting !== null} title={deleting ? t("deleteTitle", { slug: deleting.slug }) : ""} confirmLabel={t("delete")} danger busy={busy} onClose={() => setDeleting(null)} onConfirm={confirmDelete}>
        <p>{t("deleteBody")}</p>
      </ConfirmDialog>
    </div>
  );
}
