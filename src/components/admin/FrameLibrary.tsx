"use client";

/**
 * Bibliothèque de cadres (lot 74, Admin → Cadres), construite comme celle des papiers peints : on importe autant de cadres qu'on veut
 * (PNG / WebP transparent ou SVG), on voit chacun sur un fond clair ET un fond sombre, on le renomme, on règle son épaisseur, on le met à
 * la corbeille. Le cadre dessiné dans le kit du thème en ligne est listé en tête (« Cadre du thème »), en lecture seule.
 * A4 : supprimer = corbeille (restaurable 30 jours, « Annuler » 10 s). Ce que le cadre porte déjà continue de s'afficher ; la boîte dit
 * « utilisé par N images ». La suppression définitive (qui remet ces images à « Aucun ») se fait depuis la Corbeille.
 * Table lumineuse (R8) : pas de section corbeille ici, le lien « Corbeille · n » est dans l'en-tête de la page.
 */
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { frameUsesAction, renameFrameAction, restoreFrameAction, setFrameThicknessAction, trashFrameAction } from "@/app/admin/(espace)/cadres/actions";
import type { AdminFrame, ThemeFrameInfo } from "@/lib/frames";
import { FRAME_THICKNESS_MAX, FRAME_THICKNESS_MIN, frameThumb } from "@/themes/frame-library";

import { DropZone, FramePreview as Preview, QueueList, type QueueRow } from "./AppearanceKit";
import { ConfirmDialog, toast, undoToast } from "./editing";

const ACCEPTED = /\.(png|webp|avif|svg)$/i;

function Card({ f, onChanged, onDelete }: { f: AdminFrame; onChanged: () => void; onDelete: (f: AdminFrame) => void }) {
  const t = useTranslations("frames");
  const [name, setName] = useState(f.name);
  const [thickness, setThickness] = useState(f.thickness);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const rename = async () => {
    const next = name.trim();
    if (next === f.name) return;
    const r = await renameFrameAction(f.id, next);
    if (!r.ok) {
      toast(r.message, "error");
      setName(f.name);
      return;
    }
    toast(t("renamed", { name: next }));
    onChanged();
  };
  const id = `fr-${f.id}`;
  return (
    <li className="ap-card" data-testid="frame" data-frame-id={f.id}>
      <Preview src={frameThumb(f)} testId="frame-preview" />
      <div className="tl-field">
        <label className="tl-label" htmlFor={`${id}-name`}>
          {t("name")}
        </label>
        <input id={`${id}-name`} className="tl-input" value={name} maxLength={60} aria-label={t("frameName", { name: f.name })} data-testid="frame-name" onChange={(e) => setName(e.target.value)} onBlur={() => void rename()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
      </div>
      <div className="ap-range">
        <div className="ap-range__top">
          <label htmlFor={`${id}-thickness`}>{t("thickness", { px: thickness })}</label>
          <output className="tl-mono">{thickness}</output>
        </div>
        <input
          id={`${id}-thickness`}
          type="range"
          min={FRAME_THICKNESS_MIN}
          max={FRAME_THICKNESS_MAX}
          step={1}
          value={thickness}
          data-testid="frame-thickness"
          onChange={(e) => {
            const v = Number(e.target.value);
            setThickness(v);
            clearTimeout(timer.current);
            timer.current = setTimeout(async () => {
              const r = await setFrameThicknessAction(f.id, v);
              if (!r.ok) toast(r.message, "error");
              else onChanged();
            }, 350);
          }}
        />
      </div>
      <p className="tl-help" data-testid="frame-detected" data-detected={f.detected ? "yes" : "no"}>
        {f.detected ? t("detected") : t("notDetected")}
      </p>
      <div className="ap-card__foot">
        <span className="tl-meta" data-testid="frame-uses">
          {f.uses ? t("usedBy", { count: f.uses }) : t("notUsed")}
        </span>
        <button type="button" className="tl-btn tl-btn--danger-quiet tl-btn--sm" data-testid="frame-delete" onClick={() => onDelete(f)}>
          {t("delete")}
        </button>
      </div>
    </li>
  );
}

type Pending = { name: string; phase: "uploading" | "failed"; message?: string };

export default function FrameLibrary({ initial, theme }: { initial: AdminFrame[]; theme: ThemeFrameInfo }) {
  const router = useRouter();
  const t = useTranslations("frames");
  const [list, setList] = useState(initial);
  const [seen, setSeen] = useState(initial);
  const [busy, start] = useTransition();
  const [queue, setQueue] = useState<Record<string, Pending>>({});
  const [target, setTarget] = useState<{ f: AdminFrame; images: number } | null>(null);
  const refresh = () => router.refresh();

  // Nouvelle lecture du serveur (router.refresh) : la liste locale la reprend.
  if (seen !== initial) {
    setSeen(initial);
    setList(initial);
  }

  const send = async (files: File[]) => {
    const ok = files.filter((f) => ACCEPTED.test(f.name) || /^image\/(png|webp|avif|svg\+xml)$/.test(f.type));
    for (const f of files) if (!ok.includes(f)) toast(t("badFormat", { name: f.name }), "error");
    for (const f of ok) {
      const key = `${f.name}-${f.size}-${Math.random().toString(36).slice(2)}`;
      setQueue((q) => ({ ...q, [key]: { name: f.name, phase: "uploading" } }));
      try {
        const body = new FormData();
        body.append("file", f);
        const res = await fetch("/admin/api/cadres", { method: "POST", body });
        const json = (await res.json().catch(() => null)) as { ok?: boolean; message?: string; reused?: boolean; entry?: { name: string } } | null;
        if (!json?.ok) {
          setQueue((q) => ({ ...q, [key]: { name: f.name, phase: "failed", message: json?.message ?? t("sendFailed") } }));
          toast(json?.message ?? t("sendFailed"), "error");
          continue;
        }
        toast(json.reused ? t("alreadyInLibrary", { name: json.entry?.name ?? "" }) : t("added", { name: json.entry?.name ?? "" }));
        setQueue((q) => Object.fromEntries(Object.entries(q).filter(([k]) => k !== key)));
        refresh();
      } catch {
        setQueue((q) => ({ ...q, [key]: { name: f.name, phase: "failed", message: t("sendFailed") } }));
      }
    }
  };

  const askDelete = async (f: AdminFrame) => {
    const r = await frameUsesAction(f.id);
    setTarget({ f, images: r.ok ? r.data.images : f.uses });
  };
  const confirmDelete = () =>
    start(async () => {
      if (!target) return;
      const { f } = target;
      const r = await trashFrameAction(f.id);
      setTarget(null);
      if (!r.ok) return toast(r.message, "error");
      undoToast(f.name, () => void restoreFrameAction(f.id).then((x) => (x.ok ? (toast(t("restored", { name: f.name })), router.refresh()) : toast(x.message, "error"))));
      refresh();
    });

  const rows: QueueRow[] = Object.entries(queue).map(([key, p]) => ({ key, name: p.name, phase: p.phase, label: p.phase === "failed" ? (p.message ?? t("phaseFailed")) : t("phaseUploading"), message: p.message ?? t("phaseFailed") }));
  const empty = list.length === 0;
  const chooseFiles = () => document.querySelector<HTMLInputElement>('[data-testid="frame-input"]')?.click();

  return (
    <div className="tl-stack" data-testid="frame-library">
      <section className="tl-panel" aria-labelledby="fr-import">
        <div className="tl-panel__head">
          <h2 className="tl-panel__title" id="fr-import">
            {t("importTitle")}
          </h2>
        </div>
        <div className="tl-panel__body">
          <DropZone
            accept="image/png,image/webp,image/avif,image/svg+xml,.png,.webp,.avif,.svg"
            title={t("dropHere")}
            help={t("dropHelp")}
            choose={t("choose")}
            or={t("or")}
            over={(count) => t("dropOver", { count })}
            inputTestId="frame-input"
            onFiles={(files) => void send(files)}
          />
          <QueueList label={t("uploading")} remove={t("remove")} rows={rows} onRemove={(key) => setQueue((q) => Object.fromEntries(Object.entries(q).filter(([k]) => k !== key)))} />
        </div>
      </section>

      <section aria-labelledby="fr-liste">
        <h2 id="fr-liste" className="tl-section__title" style={{ marginBottom: "var(--space-3)" }}>
          {t("mine")} <span className="tl-count tl-count--neutral">{list.length + (theme ? 1 : 0)}</span>
        </h2>
        {(theme || !empty) && (
          <ul className="ap-grid">
            {theme && (
              <li className="ap-card" data-testid="frame-theme">
                <Preview src={theme.thumb} testId="frame-theme-preview" />
                <div className="ap-card__head">
                  <b>{t("themeFrame")}</b>
                  <span className="tl-badge tl-badge--outline">{t("themeBadge")}</span>
                </div>
                <p className="tl-help">{t("themeFrameHelp")}</p>
                <div>
                  <Link className="tl-btn tl-btn--sm" href={theme.kitHref}>
                    {t("openKit")}
                  </Link>
                </div>
              </li>
            )}
            {list.map((f) => (
              <Card key={f.id} f={f} onChanged={refresh} onDelete={(x) => void askDelete(x)} />
            ))}
          </ul>
        )}
        {empty && (
          <div className="tl-panel" style={theme ? { marginTop: "var(--space-4)" } : undefined}>
            <div className="tl-empty" data-testid="frame-empty">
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
        )}
      </section>

      <ConfirmDialog open={target !== null} title={target ? t("deleteTitle", { name: target.f.name }) : ""} confirmLabel={t("toTrash")} danger busy={busy} onConfirm={confirmDelete} onClose={() => setTarget(null)}>
        {target && target.images > 0 ? <p data-testid="frame-delete-uses">{t("deleteUses", { count: target.images })}</p> : <p>{t("deleteUnused")}</p>}
      </ConfirmDialog>
    </div>
  );
}
