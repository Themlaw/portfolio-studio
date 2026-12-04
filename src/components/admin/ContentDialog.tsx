"use client";

/**
 * Fenêtre de formulaire et champ `tl-field` de Pages et Projets : dialog natif modal (focus piégé, Échap), voile `tl-veil`,
 * croix de fermeture, bouton principal avec son `data-testid`. Les confirmations simples restent sur `ConfirmDialog` (editing.tsx).
 */
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";

export function FormDialog({
  open,
  title,
  children,
  onClose,
  busy = false,
  confirmLabel,
  busyLabel,
  danger = false,
  onConfirm,
  confirmDisabled = false,
  confirmTestId,
  cancelTestId,
  extra,
}: {
  open: boolean;
  title: string;
  children?: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  confirmLabel: string;
  /** Libellé pendant l'action (« Création… »). */
  busyLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  confirmDisabled?: boolean;
  confirmTestId?: string;
  cancelTestId?: string;
  extra?: React.ReactNode;
}) {
  const t = useTranslations("common");
  const ref = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Le premier champ du formulaire, sinon le bouton sans danger.
      (d.querySelector<HTMLElement>("input, textarea, select") ?? cancel.current)?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <dialog
      ref={ref}
      className="tl-native"
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      {open && (
        <div className="tl-veil">
          <form
            className="tl-dialog"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && !confirmDisabled) onConfirm();
            }}
          >
            <div className="tl-dialog__head">
              <h2 className="tl-dialog__title" id={titleId}>
                {title}
              </h2>
              <button type="button" className="tl-iconbtn tl-iconbtn--sm" aria-label={t("close")} onClick={close} disabled={busy}>
                <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              </button>
            </div>
            {children && <div className="tl-dialog__body">{children}</div>}
            <div className="tl-dialog__foot">
              {extra}
              <button ref={cancel} type="button" className="tl-btn" onClick={close} disabled={busy} data-testid={cancelTestId}>
                {t("cancel")}
              </button>
              <button type="submit" className={`tl-btn ${danger ? "tl-btn--danger" : "tl-btn--primary"}`} disabled={busy || confirmDisabled} aria-busy={busy || undefined} data-testid={confirmTestId}>
                {busy ? (busyLabel ?? t("pleaseWait")) : confirmLabel}
              </button>
            </div>
          </form>
        </div>
      )}
    </dialog>
  );
}

const WARN = ["M12 3l10 18H2z", "M12 10v5M12 18h.01"];

/** Champ de formulaire `tl-field` : libellé (+ « facultatif »), aide, erreur sous le champ (icône + texte). `children` reçoit les attributs du champ. */
export function TlField({
  label,
  optional,
  help,
  error,
  children,
}: {
  label: string;
  /** Mot « facultatif » déjà traduit. */
  optional?: string;
  help?: string;
  error?: string;
  children: (a: { id: string; "aria-invalid"?: true; "aria-describedby"?: string }) => React.ReactNode;
}) {
  const id = useId();
  const desc = [help ? `${id}-h` : "", error ? `${id}-e` : ""].filter(Boolean).join(" ") || undefined;
  return (
    <div className="tl-field">
      <label className="tl-field__label" htmlFor={id}>
        {label}
        {optional && <span className="tl-meta"> · {optional}</span>}
      </label>
      {children({ id, "aria-invalid": error ? true : undefined, "aria-describedby": desc })}
      {help && (
        <p className="tl-field__help" id={`${id}-h`}>
          {help}
        </p>
      )}
      {error && (
        <p className="tl-field__error" id={`${id}-e`} role="alert">
          <svg className="tl-ico" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {WARN.map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
          {error}
        </p>
      )}
    </div>
  );
}
