"use client";

/**
 * Pièces communes des écrans Papiers peints, Cadres et Polices (lot R8) : zone de dépôt, file d'envoi, aperçus d'un motif et d'un
 * cadre (sur fond clair et fond sombre : ce sont des dessins sur transparent). Sans logique propre : les écrans gardent leurs états.
 */
import { useRef, useState } from "react";

/** Zone de dépôt (`tl-drop`) : glisser des fichiers, ou le bouton ; le champ de fichier reste dans le DOM (caché, `inputTestId`). */
export function DropZone({
  accept,
  title,
  help,
  choose,
  or,
  over: overLabel,
  inputTestId,
  onFiles,
}: {
  accept: string;
  title: string;
  help: string;
  choose: string;
  or: string;
  /** Texte pendant le survol : reçoit le nombre de fichiers glissés. */
  over: (count: number) => string;
  inputTestId: string;
  onFiles: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState<number | null>(null);
  return (
    <div
      className={`tl-drop ap-drop${over !== null ? " is-over" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(Math.max(1, e.dataTransfer.items?.length ?? 1));
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(null);
        onFiles([...e.dataTransfer.files]);
      }}
    >
      <svg className="tl-ico--20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 16V4" />
        <path d="M7 9l5-5 5 5" />
        <path d="M4 16v4h16v-4" />
      </svg>
      <b>{over !== null ? overLabel(over) : title}</b>
      <span>{or}</span>
      <input
        ref={input}
        type="file"
        multiple
        accept={accept}
        tabIndex={-1}
        aria-hidden="true"
        data-testid={inputTestId}
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
      <button type="button" className="tl-btn tl-btn--sm" onClick={() => input.current?.click()}>
        {choose}
      </button>
      <span className="tl-help">{help}</span>
    </div>
  );
}

export type QueueRow = { key: string; name: string; phase: "waiting" | "uploading" | "processing" | "ready" | "failed"; label: string; progress?: number; message?: string; preview?: string };

/** File d'envoi : nom, étape, barre de progression ; un échec montre son message et « Retirer ». */
export function QueueList({ rows, label, remove, onRemove }: { rows: QueueRow[]; label: string; remove: string; onRemove: (key: string) => void }) {
  if (!rows.length) return null;
  return (
    <ul className="tl-queue ap-queue" aria-label={label} style={{ listStyle: "none", margin: "var(--space-4) 0 0", padding: 0 }}>
      {rows.map((r) => {
        const failed = r.phase === "failed";
        return (
          <li key={r.key} className="tl-queue__item ap-queue__item" data-phase={r.phase}>
            <span className="tl-queue__art" aria-hidden="true">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {r.preview ? <img src={r.preview} alt="" /> : null}
            </span>
            <div style={{ minWidth: 0 }}>
              <div className="tl-queue__name">
                <b>{r.name}</b>
                <span>{failed ? "" : r.label}</span>
              </div>
              {failed && <div className="ap-queue__msg">{r.message ?? r.label}</div>}
              <div className={`tl-progress${failed ? " tl-progress--error" : ""}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={failed ? 100 : Math.round((r.progress ?? 0) * 100)} aria-label={r.name}>
                <i style={{ width: `${failed ? 100 : Math.round((r.progress ?? (r.phase === "uploading" ? 0 : 1)) * 100)}%` }} />
              </div>
            </div>
            {failed ? (
              <button type="button" className="tl-btn tl-btn--quiet tl-btn--sm" onClick={() => onRemove(r.key)}>
                {remove}
              </button>
            ) : (
              <span />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Aperçu d'un motif : deux moitiés, fond clair et fond sombre. */
export function WallpaperPreview({ src, size, opacity, compact }: { src: string | null; size: number; opacity: number; compact?: boolean }) {
  const tile = Math.max(14, Math.min(compact ? 40 : 110, Math.round(size * (compact ? 0.12 : 0.3))));
  return (
    <span className="ap-tile" data-compact={compact || undefined} aria-hidden="true">
      {(["light", "dark"] as const).map((tone) => (
        <span key={tone} className="ap-half" data-tone={tone}>
          {src && <span className="ap-layer" style={{ backgroundImage: `url("${src}")`, backgroundSize: `${tile}px auto`, opacity }} />}
        </span>
      ))}
    </span>
  );
}

/** Aperçu d'un cadre : l'image sur fond clair et sur fond sombre. */
export function FramePreview({ src, testId, compact }: { src: string; testId?: string; compact?: boolean }) {
  return (
    <span className="ap-frame" data-compact={compact || undefined} aria-hidden="true">
      {(["light", "dark"] as const).map((tone) => (
        <span key={tone} data-tone={tone}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" data-testid={testId ? `${testId}-${tone}` : undefined} />
        </span>
      ))}
    </span>
  );
}
