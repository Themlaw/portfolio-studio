"use client";

/**
 * Briques communes des écrans d'édition : toasts (« Enregistré », « Supprimé · Annuler »), état
 * enregistré / non enregistré avec bouton « Enregistrer », garde de sortie de page (fenêtre
 * « Quitter sans enregistrer ? »), boîte de confirmation nommant l'objet.
 */
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import "@/app/admin/tl-shell.css";

/* ---- Toasts ------------------------------------------------------------- */

type ToastAction = { label: string; run: () => void; /** Libellé traduit au rendu (undoToast). */ undo?: boolean };
type Toast = { id: number; message: string; /** Nom de l'objet supprimé : message « Supprimé · « Nom » » composé au rendu, dans la langue courante. */ undoName?: string; tone: "success" | "error"; count: number; action?: ToastAction; ms?: number };
let toasts: Toast[] = [];
let nextId = 1;
const timers = new Map<number, ReturnType<typeof setTimeout>>();
/** Échéance de chaque minuteur (pour reprendre là où la pause l'a arrêté). */
const deadlines = new Map<number, number>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
/** Durées d'affichage (décision 6) : succès et information 6 s, échec 8 s, avec « Annuler » 10 s ; au plus trois toasts à la fois. */
const TOAST_MS = 6000;
const ERROR_MS = 8000;
const MAX_TOASTS = 3;

const durationOf = (t?: Toast) => t?.ms ?? (t?.action ? UNDO_MS : t?.tone === "error" ? ERROR_MS : TOAST_MS);

function remove(id: number) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  deadlines.delete(id);
  toasts = toasts.filter((x) => x.id !== id);
  emit();
}

function schedule(id: number, ms?: number) {
  clearTimeout(timers.get(id));
  const wait = ms ?? durationOf(toasts.find((x) => x.id === id));
  deadlines.set(id, Date.now() + wait);
  timers.set(id, setTimeout(() => remove(id), wait));
}

/** Pause (survol, focus) : le minuteur s'arrête, le temps restant est gardé. */
function pauseToast(id: number) {
  const due = deadlines.get(id);
  if (due === undefined || !timers.has(id)) return;
  clearTimeout(timers.get(id));
  timers.delete(id);
  deadlines.set(id, due - Date.now());
}

function resumeToast(id: number) {
  if (timers.has(id) || !toasts.some((x) => x.id === id)) return;
  schedule(id, Math.max(deadlines.get(id) ?? 0, 1500));
}

/**
 * Un message identique déjà affiché est fusionné (compteur ×N) et sa durée repart.
 * `action` : un bouton (ex. « Annuler ») ; le toast reste alors plus longtemps. `ms` : durée choisie.
 */
export function toast(message: string, tone: Toast["tone"] = "success", action?: ToastAction, ms?: number, undoName?: string) {
  const same = action ? undefined : toasts.find((t) => t.message === message && t.tone === tone && !t.action);
  if (same) {
    toasts = toasts.map((t) => (t === same ? { ...t, count: t.count + 1 } : t));
    schedule(same.id);
  } else {
    const id = nextId++;
    toasts = [...toasts, { id, message, tone, count: 1, action, ms, undoName }];
    while (toasts.length > MAX_TOASTS) {
      const old = toasts[0].id;
      clearTimeout(timers.get(old));
      timers.delete(old);
      deadlines.delete(old);
      toasts = toasts.slice(1);
    }
    schedule(id);
  }
  emit();
}

/** Durée du toast « Supprimé · Annuler » (lot 23). */
export const UNDO_MS = 10_000;

/**
 * Après une suppression (mise à la corbeille) : « Supprimé · « Nom » » et un bouton « Annuler » qui restaure,
 * affichés 10 s. `undo` est appelée au clic.
 */
export function undoToast(name: string, undo: () => void) {
  // Le texte (« Supprimé · « Nom » », « Annuler ») est composé par le Toaster dans la langue de l'interface.
  toast(`undo:${name}`, "success", { label: "", run: undo, undo: true }, UNDO_MS, name);
}

const EMPTY: Toast[] = [];

const Svg = ({ d, size }: { d: string[]; size?: number }) => (
  <svg className="tl-ico" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((p) => (
      <path key={p} d={p} />
    ))}
  </svg>
);
const CHECK = ["M5 12.5l4.5 4.5L19 7.5"];
const ALERT = ["M12 3l10 18H2z", "M12 10v5M12 18h.01"];
const DOT = ["M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0"];

export function Toaster() {
  const t = useTranslations("common");
  const list = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => toasts,
    () => EMPTY,
  );
  return (
    <>
      <div className="tl-toasts">
        {list.map((it) => (
          <div
            key={it.id}
            className={`tl-toast${it.tone === "error" ? " tl-toast--error" : ""}`}
            role={it.tone === "error" ? "alert" : "status"}
            onMouseEnter={() => pauseToast(it.id)}
            onMouseLeave={() => resumeToast(it.id)}
            onFocus={() => pauseToast(it.id)}
            onBlur={() => resumeToast(it.id)}
          >
            <Svg d={it.tone === "error" ? ALERT : CHECK} />
            <span>
              {it.undoName !== undefined ? t("deleted", { name: it.undoName }) : it.message}
              {it.count > 1 && <span className="tl-mono"> ×{it.count}</span>}
            </span>
            {it.action && (
              <button
                type="button"
                className="tl-toast__action"
                onClick={() => {
                  it.action?.run();
                  remove(it.id);
                }}
              >
                {it.action.undo ? t("cancel") : it.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
      <LeaveDialog />
    </>
  );
}

/* ---- Modifications non enregistrées ------------------------------------ */

/** Demande de sortie en attente (la fenêtre « Quitter sans enregistrer ? » est posée par le Toaster, présent dans toutes les coquilles). */
type Leave = { href: string; external: boolean; object?: string; save?: () => Promise<boolean> | boolean };
let leave: Leave | null = null;
const leaveListeners = new Set<() => void>();
const setLeave = (v: Leave | null) => {
  leave = v;
  leaveListeners.forEach((l) => l());
};
/** Vrai pendant une sortie confirmée : le `beforeunload` du navigateur ne doit pas redemander. */
let leaving = false;

type GuardOptions = {
  /** Nom de l'objet modifié, pour « Tes modifications de « Réglages » seront perdues. ». */
  object?: string;
  /** Enregistre puis dit si c'est fait : ajoute « Enregistrer et quitter » à la fenêtre. */
  save?: () => Promise<boolean> | boolean;
};

/**
 * Avertit avant de quitter la page (fermeture, rechargement, lien de l'admin) tant que `dirty` est vrai :
 * fenêtre de l'admin pour les liens, boîte du navigateur pour la fermeture et le rechargement.
 */
export function useUnsavedGuard(dirty: boolean, stillUnsaved?: () => boolean, opts?: GuardOptions) {
  // Relu au moment de quitter : l'indicateur peut être en retard d'un rendu
  // (enregistrement déjà fait) ; seul l'état réel décide.
  const still = useRef(stillUnsaved);
  const options = useRef(opts);
  useEffect(() => {
    still.current = stillUnsaved;
    options.current = opts;
  });
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (leaving) return;
      if (still.current && !still.current()) return;
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      if (still.current && !still.current()) return;
      const url = new URL(a.href, location.href);
      if (url.protocol !== "http:" && url.protocol !== "https:") return;
      // Ancre de la page courante : on ne quitte rien.
      if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search && url.hash) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      setLeave({ href: url.origin === location.origin ? `${url.pathname}${url.search}${url.hash}` : url.href, external: url.origin !== location.origin, ...options.current });
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [dirty]);
}

/** Fenêtre modale native (focus piégé, Échap) sur le voile de l'admin. `onCancel` : Échap. */
function Modal({ open, titleId, onCancel, focusRef, children }: { open: boolean; titleId: string; onCancel: () => void; focusRef: React.RefObject<HTMLElement | null>; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Le premier focus va au bouton sans danger (« Annuler », « Rester sur la page »).
      focusRef.current?.focus();
    }
    if (!open && d.open) d.close();
  }, [open, focusRef]);
  return (
    <dialog
      ref={ref}
      className="tl-native"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      {open && (
        <div className="tl-veil">
          <div className="tl-dialog">{children}</div>
        </div>
      )}
    </dialog>
  );
}

function LeaveDialog() {
  const t = useTranslations("common");
  const router = useRouter();
  const request = useSyncExternalStore(
    (l) => {
      leaveListeners.add(l);
      return () => leaveListeners.delete(l);
    },
    () => leave,
    () => null,
  );
  const [busy, setBusy] = useState(false);
  const stay = useRef<HTMLButtonElement>(null);
  const go = (r: Leave) => {
    setLeave(null);
    if (r.external) {
      leaving = true;
      location.assign(r.href);
    } else router.push(r.href);
  };
  const saveAndGo = async (r: Leave) => {
    setBusy(true);
    try {
      if (await r.save?.()) go(r);
    } finally {
      setBusy(false);
    }
  };
  const canSave = !!request?.save;
  return (
    <Modal open={!!request} titleId="a-leave-title" onCancel={() => !busy && setLeave(null)} focusRef={stay}>
      {request && (
        <>
          <div className="tl-dialog__head">
            <h2 className="tl-dialog__title" id="a-leave-title">
              {t("leaveTitle")}
            </h2>
          </div>
          <div className="tl-dialog__body">
            <p>{request.object ? t("leaveBodyOf", { object: request.object }) : t("leaveBody")}</p>
          </div>
          <div className="tl-dialog__foot">
            <button ref={stay} type="button" className={`tl-btn${canSave ? "" : " tl-btn--primary"}`} onClick={() => setLeave(null)} disabled={busy}>
              {t("leaveStay")}
            </button>
            <button type="button" className="tl-btn tl-btn--danger-quiet" onClick={() => go(request)} disabled={busy}>
              {t("leaveDiscard")}
            </button>
            {canSave && (
              <button type="button" className="tl-btn tl-btn--primary" onClick={() => void saveAndGo(request)} disabled={busy} aria-busy={busy || undefined}>
                {busy ? t("saving") : t("leaveSave")}
              </button>
            )}
          </div>
        </>
      )}
    </Modal>
  );
}

/** Barre d'état + « Enregistrer », collée en bas de l'écran d'édition. */
export function SaveBar({
  dirty,
  saving,
  onSave,
  error,
  note,
  label,
  testId,
  className,
}: {
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  error?: string | null;
  note?: React.ReactNode;
  label?: string;
  testId?: string;
  /** Classe en plus (ex. l'en-tête collant de l'éditeur de thème, lot 61). */
  className?: string;
}) {
  const t = useTranslations("common");
  const tone = saving ? "" : error ? " tl-savebar--error" : dirty ? " tl-savebar--dirty" : " tl-savebar--saved";
  return (
    <div className={`tl-savebar${tone}${className ? ` ${className}` : ""}`} data-dirty={dirty}>
      <p className="tl-savebar__state" role={error && !saving ? "alert" : "status"} aria-live={error && !saving ? undefined : "polite"}>
        {saving ? (
          t("saving")
        ) : error ? (
          <>
            <Svg d={ALERT} />
            {error}
          </>
        ) : dirty ? (
          <>
            <Svg d={DOT} />
            {t("unsaved")}
          </>
        ) : (
          <>
            <Svg d={CHECK} />
            {t("saved")}
          </>
        )}
        {note && <span className="tl-savebar__note">{note}</span>}
      </p>
      <button type="button" className="tl-btn tl-btn--primary" onClick={onSave} disabled={saving || !dirty} aria-busy={saving || undefined} data-testid={testId}>
        {saving ? t("saving") : (label ?? t("save"))}
      </button>
    </div>
  );
}

/* ---- Confirmation ------------------------------------------------------ */

/**
 * Boîte de confirmation (dialog natif, modal : focus piégé, Échap ferme), centrée aussi en mobile.
 * `open` pilote l'affichage ; le titre nomme toujours l'objet ; le focus va d'abord sur « Annuler ».
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onClose,
  extra,
  confirmDisabled = false,
}: {
  open: boolean;
  title: string;
  children?: React.ReactNode;
  /** Absent : pas de bouton de confirmation, « Fermer » seul (sélecteur où un clic choisit). */
  confirmLabel?: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm?: () => void;
  onClose: () => void;
  extra?: React.ReactNode;
  confirmDisabled?: boolean;
}) {
  const t = useTranslations("common");
  const cancel = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);
  return (
    <Modal open={open} titleId="a-dialog-title" onCancel={close} focusRef={cancel}>
      <div className="tl-dialog__head">
        <h2 className="tl-dialog__title" id="a-dialog-title">
          {title}
        </h2>
      </div>
      {children && <div className="tl-dialog__body">{children}</div>}
      <div className="tl-dialog__foot">
        {extra}
        <button ref={cancel} type="button" className="tl-btn" onClick={close} disabled={busy}>
          {confirmLabel === undefined ? t("close") : t("cancel")}
        </button>
        {confirmLabel !== undefined && (
          <button
            type="button"
            className={`tl-btn ${danger ? "tl-btn--danger" : "tl-btn--primary"}`}
            onClick={onConfirm}
            disabled={busy || confirmDisabled}
            aria-busy={busy || undefined}
          >
            {busy ? t("pleaseWait") : confirmLabel}
          </button>
        )}
      </div>
    </Modal>
  );
}

/** Copie profonde JSON (état d'édition), et comparaison. */
export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
export const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
