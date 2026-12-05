"use client";

/**
 * Création d'une animation image par image (fenêtre ouverte par « Créer une animation », en-tête de la médiathèque) : plusieurs images
 * (PNG / WebP / JPEG, lues dans l'ordre de leurs noms), OU un zip d'images, OU une feuille de sprites (une image + colonnes × rangées).
 * Le serveur assemble UNE bande WebP (/admin/api/animation) ; l'animation est ensuite un média comme les autres (cadence réglée à
 * chaque emplacement).
 */
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ConfirmDialog } from "./editing";

type State = { kind: "idle" } | { kind: "busy" } | { kind: "ok"; frames: number; reused: boolean } | { kind: "error"; message: string };

export default function AnimationDialog({ open, onClose, onSeeMedia }: { open: boolean; onClose: () => void; onSeeMedia?: () => void }) {
  const t = useTranslations("animation");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [cols, setCols] = useState("");
  const [rows, setRows] = useState("");
  const [state, setState] = useState<State>({ kind: "idle" });
  const isZip = files.length === 1 && /\.zip$/i.test(files[0].name);
  const sheet = files.length === 1 && !isZip;
  const busy = state.kind === "busy";

  function close() {
    if (busy) return;
    setFiles([]);
    setCols("");
    setRows("");
    setState({ kind: "idle" });
    onClose();
  }

  async function send() {
    if (!files.length) return;
    setState({ kind: "busy" });
    const form = new FormData();
    if (sheet) {
      form.set("cols", cols);
      form.set("rows", rows);
    }
    for (const f of files) form.append("file", f, f.name);
    try {
      const res = await fetch("/admin/api/animation", { method: "POST", body: form });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string; media?: { frames: number; reused: boolean } } | null;
      if (!res.ok || !body?.ok) {
        setState({ kind: "error", message: body?.message ?? t("sendFailed") });
        return;
      }
      setState({ kind: "ok", frames: body.media?.frames ?? 0, reused: Boolean(body.media?.reused) });
      setFiles([]);
      if (input.current) input.current.value = "";
      setTimeout(() => router.refresh(), 0);
    } catch {
      setState({ kind: "error", message: t("connectionFailed") });
    }
  }

  const done = state.kind === "ok";
  const names = files.length > 3 ? `${files[0].name} … ${files[files.length - 1].name}` : files.map((f) => f.name).join(", ");
  return (
    <ConfirmDialog
      open={open}
      title={t("summary")}
      confirmLabel={done ? undefined : busy ? t("assembling") : t("create")}
      busy={busy}
      confirmDisabled={!files.length || (sheet && !(Number(cols) > 0 && Number(rows) > 0))}
      onClose={close}
      onConfirm={() => void send()}
      extra={
        done && onSeeMedia ? (
          <button
            type="button"
            className="tl-btn tl-btn--primary"
            onClick={() => {
              close();
              onSeeMedia();
            }}
          >
            {t("seeInMedia")}
          </button>
        ) : undefined
      }
    >
      <div className="ml-anim" data-testid="anim-uploader">
        {!done && (
          <>
            <p className="tl-meta">{t("description")}</p>
            <div className="tl-field">
              <span className="tl-label">{t("imagesLabel")}</span>
              <div className="tl-row ml-mediafield">
                <span className={files.length ? undefined : "tl-meta"}>{files.length ? t("filesChosen", { count: files.length, names }) : t("noFileChosen")}</span>
                <span className="tl-spacer" />
                <button type="button" className="tl-btn tl-btn--sm" onClick={() => input.current?.click()} disabled={busy}>
                  {t("chooseFiles")}
                </button>
              </div>
              <input
                ref={input}
                type="file"
                multiple
                hidden
                accept="image/png,image/webp,image/jpeg,.zip,application/zip"
                aria-label={t("imagesLabel")}
                data-testid="anim-files"
                onChange={(e) => {
                  setFiles([...(e.target.files ?? [])]);
                  setState({ kind: "idle" });
                }}
              />
            </div>
            {sheet && (
              <div className="tl-field" role="group" aria-label={t("sheetLabel")}>
                <span className="tl-label">{t("sheetLabel")}</span>
                <div className="tl-row">
                  <label className="tl-field">
                    <span className="tl-label">{t("cols")}</span>
                    <input className="tl-input" type="number" min={1} max={48} value={cols} onChange={(e) => setCols(e.target.value)} data-testid="anim-cols" />
                  </label>
                  <label className="tl-field">
                    <span className="tl-label">{t("rows")}</span>
                    <input className="tl-input" type="number" min={1} max={48} value={rows} onChange={(e) => setRows(e.target.value)} data-testid="anim-rows" />
                  </label>
                </div>
              </div>
            )}
          </>
        )}
        <p role="status" className={state.kind === "error" ? "tl-field__error" : "tl-meta"} data-testid="anim-status">
          {state.kind === "ok" && `${state.reused ? t("reused") : t("created")} (${state.frames} ${t("images")}) : ${t("appearsInMedia")}.`}
          {state.kind === "error" && state.message}
        </p>
      </div>
    </ConfirmDialog>
  );
}
