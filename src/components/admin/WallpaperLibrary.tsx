"use client";

/**
 * Bibliothèque des papiers peints (lot 35, Admin → Thèmes → Papiers peints) : on importe autant de motifs qu'on veut (PNG / WebP sur
 * fond transparent, par la file d'envoi commune), on voit chacun sur un fond clair ET un fond sombre, on le renomme, on règle la taille de
 * sa tuile et son opacité par défaut, on le supprime. Supprimer un motif utilisé : une boîte qui liste les endroits, puis la corbeille
 * (30 jours, « Annuler » 10 s) ; il quitte le rendu sans rien casser. Un panneau choisit aussi le papier peint par défaut des cartes.
 * Table lumineuse (R8) : la corbeille n'a plus de section ici (règle 2) : le lien « Corbeille · n » est dans l'en-tête de la page.
 */
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import {
  createWallpaperAction,
  listWallpapersAction,
  renameWallpaperAction,
  restoreWallpaperAction,
  saveCardWallpaperAction,
  saveWallpaperPaintAction,
  trashWallpaperAction,
  wallpaperUsesAction,
} from "@/app/admin/(espace)/papiers-peints/actions";
import type { WallpaperUseRow } from "@/lib/admin";
import type { AdminWallpaper } from "@/lib/wallpapers";
import { PAPER_READABLE_MAX, WALLPAPER_OPACITY_MIN, WALLPAPER_SIZE_MAX, WALLPAPER_SIZE_MIN } from "@/themes/schema";
import type { CardWallpaper } from "@/themes/wallpaper";

import { DropZone, QueueList, WallpaperPreview as Preview } from "./AppearanceKit";
import { ConfirmDialog, toast, undoToast } from "./editing";
import { useUploadQueue } from "./UploadQueue";

const ORIGIN = "papiers-peints";
const ACCEPTED = /\.(png|webp|avif)$/i;

/** Une phrase par endroit : « Page « Accueil » · composant « Texte » ». */
function labelOf(u: WallpaperUseRow, t: (key: string, values?: Record<string, string | number>) => string): string {
  if (u.kind === "cards") return t("useCards");
  return t(u.kind === "page" ? "usePage" : "useBlock", { title: u.pageTitle, trashed: u.trashed ? "yes" : "no", block: u.kind === "page" ? "" : u.blockType });
}

function Warn() {
  return (
    <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 4l9 16H3z" />
      <path d="M12 10v4" />
      <path d="M12 17.5v.01" />
    </svg>
  );
}

function Card({ w, uses, onChanged, onDelete }: { w: AdminWallpaper; uses: number; onChanged: () => void; onDelete: (w: AdminWallpaper) => void }) {
  const t = useTranslations("wallpapers");
  const [name, setName] = useState(w.name);
  const [size, setSize] = useState(w.size);
  const [opacity, setOpacity] = useState(w.opacity);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const savePaint = (nextSize: number, nextOpacity: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const r = await saveWallpaperPaintAction(w.id, { size: nextSize, opacity: nextOpacity });
      if (!r.ok) toast(r.message, "error");
      else onChanged();
    }, 350);
  };
  const rename = async () => {
    const next = name.trim();
    if (next === w.name) return;
    const r = await renameWallpaperAction(w.id, next);
    if (!r.ok) {
      toast(r.message, "error");
      setName(w.name);
      return;
    }
    toast(t("renamed", { name: next }));
    onChanged();
  };

  const id = `wp-${w.id}`;
  return (
    <li className="ap-card" data-testid="wallpaper" data-wallpaper-id={w.id} data-status={w.status}>
      <Preview src={w.thumb} size={size} opacity={opacity} />
      {w.status === "processing" && <p className="tl-help">{t("processing")}</p>}
      {w.status === "failed" && (
        <div className="tl-banner tl-banner--danger" role="alert">
          <Warn />
          <div className="tl-banner__body">
            <p>{t("failed")}</p>
          </div>
        </div>
      )}
      <div className="tl-field">
        <label className="tl-label" htmlFor={`${id}-name`}>
          {t("name")}
        </label>
        <input id={`${id}-name`} className="tl-input" value={name} maxLength={60} aria-label={t("patternName", { name: w.name })} data-testid="wallpaper-name" onChange={(e) => setName(e.target.value)} onBlur={() => void rename()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      </div>
      <div className="ap-range">
        <div className="ap-range__top">
          <label htmlFor={`${id}-size`}>{t("size", { size })}</label>
          <output className="tl-mono">{size}</output>
        </div>
        <input
          id={`${id}-size`}
          type="range"
          min={WALLPAPER_SIZE_MIN}
          max={WALLPAPER_SIZE_MAX}
          step={1}
          value={size}
          data-testid="wallpaper-size"
          onChange={(e) => {
            setSize(Number(e.target.value));
            savePaint(Number(e.target.value), opacity);
          }}
        />
      </div>
      <div className="ap-range">
        <div className="ap-range__top">
          <label htmlFor={`${id}-opacity`}>{t("opacity", { pct: Math.round(opacity * 100) })}</label>
          <output className="tl-mono">{Math.round(opacity * 100)}</output>
        </div>
        <input
          id={`${id}-opacity`}
          type="range"
          min={Math.round(WALLPAPER_OPACITY_MIN * 100)}
          max={100}
          step={1}
          value={Math.round(opacity * 100)}
          data-testid="wallpaper-opacity"
          onChange={(e) => {
            setOpacity(Number(e.target.value) / 100);
            savePaint(size, Number(e.target.value) / 100);
          }}
        />
      </div>
      <p className="tl-help">{t("defaultsHelp")}</p>
      {w.opaque && (
        <div className="tl-banner tl-banner--warn" role="status" data-testid="wallpaper-opaque">
          <Warn />
          <div className="tl-banner__body">
            <p>{t("opaque")}</p>
          </div>
        </div>
      )}
      <div className="ap-card__foot">
        <span className="tl-meta" data-testid="wallpaper-uses">
          {uses ? t("usedAt", { count: uses }) : t("notUsed")}
        </span>
        <button type="button" className="tl-btn tl-btn--danger-quiet tl-btn--sm" data-testid="wallpaper-delete" onClick={() => onDelete(w)}>
          {t("delete")}
        </button>
      </div>
    </li>
  );
}

/** Papier peint par défaut des cartes du site : « le papier du thème » (comme avant) ou un motif de la bibliothèque. */
function CardDefault({ ready, value, onChanged }: { ready: AdminWallpaper[]; value: CardWallpaper | null; onChanged: () => void }) {
  const t = useTranslations("wallpapers");
  const [cur, setCur] = useState<CardWallpaper | null>(value);
  // Nouvelle lecture du serveur : on la reprend, sauf si une modification attend encore d'être enregistrée (curseur en cours).
  const sig = JSON.stringify(value);
  const [seen, setSeen] = useState(sig);
  const [waiting, setWaiting] = useState(false);
  if (sig !== seen) {
    setSeen(sig);
    if (!waiting) setCur(value);
  }
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const entry = cur ? ready.find((w) => w.id === cur.wallpaper) : undefined;
  const save = (next: CardWallpaper | null, delay = 0) => {
    setCur(next);
    setWaiting(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const r = await saveCardWallpaperAction(next);
      setWaiting(false);
      if (!r.ok) {
        toast(r.message, "error");
        setCur(value);
      } else onChanged();
    }, delay);
  };
  const size = cur?.size ?? entry?.size ?? 300;
  const opacity = cur?.opacity ?? entry?.opacity ?? 1;
  return (
    <section className="tl-panel" aria-labelledby="wp-cartes" data-testid="wallpaper-cards">
      <div className="tl-panel__head">
        <h2 className="tl-panel__title" id="wp-cartes">
          {t("cardsTitle")}
        </h2>
      </div>
      <div className="tl-panel__body tl-stack" style={{ gap: "var(--space-3)" }}>
        <p className="tl-help">{t("cardsHelp")}</p>
        <div className="tl-seg" role="radiogroup" aria-label={t("cardsTitle")}>
          <button type="button" role="radio" aria-checked={!cur} data-testid="wallpaper-cards-none" onClick={() => save(null)}>
            {t("asBefore")}
          </button>
          <button type="button" role="radio" aria-checked={Boolean(cur)} data-testid="wallpaper-cards-on" disabled={!ready.length} onClick={() => !cur && ready[0] && save({ wallpaper: ready[0].id })}>
            {t("aWallpaper")}
          </button>
        </div>
        {cur && (
          <>
            <div className="tl-row" role="radiogroup" aria-label={t("cardsPattern")}>
              {ready.map((w) => (
                <button key={w.id} type="button" role="radio" aria-checked={cur.wallpaper === w.id} className="tl-chip ap-chip" data-wallpaper-id={w.id} title={w.name} onClick={() => save({ wallpaper: w.id })}>
                  <Preview src={w.thumb} size={w.size} opacity={w.opacity} compact />
                  {w.name}
                </button>
              ))}
            </div>
            {!entry && <p className="tl-help">{t("patternGone")}</p>}
            <div className="ap-two">
              <div className="ap-range">
                <div className="ap-range__top">
                  <label htmlFor="wp-cards-size">{t("size", { size })}</label>
                  <output className="tl-mono">{size}</output>
                </div>
                <input id="wp-cards-size" type="range" min={WALLPAPER_SIZE_MIN} max={WALLPAPER_SIZE_MAX} step={1} value={size} data-testid="wallpaper-cards-size" onChange={(e) => save({ ...cur, size: Number(e.target.value) }, 350)} />
              </div>
              <div className="ap-range">
                <div className="ap-range__top">
                  <label htmlFor="wp-cards-opacity">{t("opacity", { pct: Math.round(opacity * 100) })}</label>
                  <output className="tl-mono">{Math.round(opacity * 100)}</output>
                </div>
                <input
                  id="wp-cards-opacity"
                  type="range"
                  min={Math.round(WALLPAPER_OPACITY_MIN * 100)}
                  max={100}
                  step={1}
                  value={Math.round(opacity * 100)}
                  data-testid="wallpaper-cards-opacity"
                  onChange={(e) => save({ ...cur, opacity: Number(e.target.value) / 100 }, 350)}
                />
                {opacity > PAPER_READABLE_MAX && (
                  <span className="tl-help" role="status" data-testid="wallpaper-cards-warning">
                    {t("readableWarning")}
                  </span>
                )}
              </div>
            </div>
          </>
        )}
        <p className="tl-note">{t.rich("saveAuto", { b: (c) => <b>{c}</b> })}</p>
      </div>
    </section>
  );
}

export default function WallpaperLibrary({ initial, counts, cards }: { initial: AdminWallpaper[]; counts: Record<number, number>; cards: CardWallpaper | null }) {
  const router = useRouter();
  const t = useTranslations("wallpapers");
  const { addFiles, onMediaCreated, items, batches, dismiss } = useUploadQueue();
  const [list, setList] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const [busy, start] = useTransition();
  const [target, setTarget] = useState<{ w: AdminWallpaper; uses: WallpaperUseRow[] } | null>(null);
  const mine = useRef(new Set<string>());
  const refresh = () => router.refresh();

  // Nouvelle lecture du serveur (router.refresh) : la liste locale la reprend.
  if (seen !== initial) {
    setSeen(initial);
    setList(initial);
  }

  // Un fichier envoyé depuis cet écran devient un papier peint dès que son média existe.
  useEffect(
    () =>
      onMediaCreated((item, media) => {
        if (!mine.current.has(item.batchId)) return;
        void createWallpaperAction(media.id).then((r) => {
          if (!r.ok) toast(r.message, "error");
          else toast(r.data.reused ? t("alreadyInLibrary", { name: r.data.name }) : t("added", { name: r.data.name }));
          dismiss(item.key);
          router.refresh();
        });
      }),
    [onMediaCreated, dismiss, router, t],
  );

  // Fichier encore en traitement : on relit la bibliothèque tant qu'il n'est pas prêt.
  const pending = list.some((w) => w.status === "processing");
  useEffect(() => {
    if (!pending) return;
    const t = setInterval(() => void listWallpapersAction().then((r) => r.ok && setList(r.data)), 2000);
    return () => clearInterval(t);
  }, [pending]);

  const send = (files: File[]) => {
    const ok = files.filter((f) => ACCEPTED.test(f.name) || /^image\/(png|webp|avif)$/.test(f.type));
    for (const f of files) if (!ok.includes(f)) toast(t("badFormat", { name: f.name }), "error");
    if (!ok.length) return;
    mine.current.add(addFiles(ok, { origin: ORIGIN }));
  };

  const askDelete = async (w: AdminWallpaper) => {
    const r = await wallpaperUsesAction(w.id);
    setTarget({ w, uses: r.ok ? r.data : [] });
  };
  const confirmDelete = () =>
    start(async () => {
      if (!target) return;
      const { w } = target;
      const r = await trashWallpaperAction(w.id);
      setTarget(null);
      if (!r.ok) return toast(r.message, "error");
      undoToast(w.name, () => void restoreWallpaperAction(w.id).then((x) => (x.ok ? (toast(t("restored", { name: w.name })), router.refresh()) : toast(x.message, "error"))));
      router.refresh();
    });

  const mineBatches = new Set(batches.filter((b) => b.origin === ORIGIN).map((b) => b.id));
  const mineItems = items.filter((i) => mineBatches.has(i.batchId));
  const ready = list.filter((w) => w.status === "ready");
  const phaseLabel = (i: (typeof items)[number]) =>
    i.phase === "failed" ? (i.message ?? t("phaseFailed")) : i.phase === "uploading" ? t("phaseUploading", { pct: Math.round(i.progress * 100) }) : i.phase === "waiting" ? t("phaseWaiting") : t("phaseAdding");
  const chooseFiles = () => document.querySelector<HTMLInputElement>('[data-testid="wallpaper-input"]')?.click();

  return (
    <div className="tl-stack" data-testid="wallpaper-library">
      <section className="tl-panel" aria-labelledby="wp-import">
        <div className="tl-panel__head">
          <h2 className="tl-panel__title" id="wp-import">
            {t("importTitle")}
          </h2>
        </div>
        <div className="tl-panel__body">
          <DropZone
            accept="image/png,image/webp,image/avif,.png,.webp,.avif"
            title={t("dropHere")}
            help={t("dropHelp")}
            choose={t("choose")}
            or={t("or")}
            over={(count) => t("dropOver", { count })}
            inputTestId="wallpaper-input"
            onFiles={send}
          />
          <QueueList
            label={t("uploading")}
            remove={t("remove")}
            onRemove={dismiss}
            rows={mineItems.map((i) => ({ key: i.key, name: i.name, phase: i.phase, label: phaseLabel(i), progress: i.phase === "uploading" ? i.progress : 1, message: i.message ?? t("phaseFailed"), preview: i.preview }))}
          />
        </div>
      </section>

      <section aria-labelledby="wp-liste">
        <h2 id="wp-liste" className="tl-section__title" style={{ marginBottom: "var(--space-3)" }}>
          {t("mine")} <span className="tl-count tl-count--neutral">{list.length}</span>
        </h2>
        {list.length === 0 ? (
          <div className="tl-panel">
            <div className="tl-empty" data-testid="wallpaper-empty">
              <div className="tl-empty__sheet">
                <span className="tl-punch" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
              <h3 className="tl-empty__title">{t("emptyTitle")}</h3>
              <p className="tl-empty__text">{t("empty")}</p>
              <button type="button" className="tl-btn tl-btn--primary" onClick={chooseFiles}>
                {t("choose")}
              </button>
            </div>
          </div>
        ) : (
          <ul className="ap-grid">
            {list.map((w) => (
              <Card key={w.id} w={w} uses={counts[w.id] ?? 0} onChanged={refresh} onDelete={(x) => void askDelete(x)} />
            ))}
          </ul>
        )}
      </section>

      <CardDefault ready={ready} value={cards} onChanged={refresh} />

      <ConfirmDialog
        open={target !== null}
        title={target ? t("deleteTitle", { name: target.w.name }) : ""}
        confirmLabel={t("toTrash")}
        danger
        busy={busy}
        onConfirm={confirmDelete}
        onClose={() => setTarget(null)}
      >
        {target && target.uses.length > 0 ? (
          <div data-testid="wallpaper-delete-uses">
            <p>{t("usedIn", { count: target.uses.length })}</p>
            <ul>
              {target.uses.map((u, i) => (
                <li key={i}>{labelOf(u, t)}</li>
              ))}
            </ul>
            <p>{t("deleteLoses")}</p>
          </div>
        ) : (
          <p>{t("deleteSimple")}</p>
        )}
      </ConfirmDialog>
    </div>
  );
}
