"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";

import { changePasswordAction, revokeOtherSessionsAction, setAdminLangAction } from "@/app/admin/(espace)/compte/actions";
import { ADMIN_LANGS, type AdminLang } from "@/i18n/admin-lang";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH } from "@/lib/auth/password-policy";
import type { SessionRow } from "@/lib/auth/sessions";

import { ConfirmDialog, toast, useUnsavedGuard } from "./editing";

type Pw = { currentPassword: string; newPassword: string; confirm: string };
const EMPTY: Pw = { currentPassword: "", newPassword: "", confirm: "" };

const EYE = ["M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z", "M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0"];
const EYE_OFF = ["M3 3l18 18", "M10.6 6a9.7 9.7 0 0 1 1.4-.1C18.5 5.9 22 12 22 12a17 17 0 0 1-3.3 4", "M6.4 7.5C3.9 9.3 2 12 2 12s3.5 6.1 10 6.1c1.5 0 2.8-.3 4-.8", "M9.9 10a2.5 2.5 0 0 0 3.5 3.5"];

/** Champ de mot de passe avec le bouton œil de la connexion (A1) : même champ, le focus reste sur le bouton. */
function PasswordField({ id, label, value, onChange, autoComplete, error, help, testId, min, max }: { id: string; label: string; value: string; onChange: (v: string) => void; autoComplete: string; error?: string; help?: string; testId: string; min?: number; max: number }) {
  const t = useTranslations("account");
  const [shown, setShown] = useState(false);
  const errId = useId();
  return (
    <div className="tl-field">
      <label className="tl-label" htmlFor={id}>
        {label}
      </label>
      <div className="tl-site-pw">
        <input id={id} className="tl-input tl-input--mid" type={shown ? "text" : "password"} autoComplete={autoComplete} minLength={min} maxLength={max} value={value} aria-invalid={error ? true : undefined} aria-describedby={error ? errId : undefined} onChange={(e) => onChange(e.target.value)} data-testid={testId} />
        <button type="button" className="tl-iconbtn tl-iconbtn--sm tl-site-pw__eye" aria-pressed={shown} aria-controls={id} aria-label={shown ? t("hidePassword") : t("showPassword")} title={shown ? t("hidePassword") : t("showPassword")} onClick={() => setShown((v) => !v)} data-testid={`${testId}-oeil`}>
          <svg className="tl-ico--20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {(shown ? EYE_OFF : EYE).map((d) => (
              <path key={d} d={d} />
            ))}
          </svg>
        </button>
      </div>
      {help && <span className="tl-field__help">{help}</span>}
      {error && (
        <span className="tl-field__error" id={errId} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

/** Écran « Compte » : langue de l'interface, mot de passe, sessions ouvertes, déconnexion des autres. */
export default function AccountSecurity({ email, passwordEnabled, sessions, idleDays, maxDays, lang }: { email: string; passwordEnabled: boolean; sessions: SessionRow[]; idleDays: number; maxDays: number; lang: AdminLang }) {
  const router = useRouter();
  const t = useTranslations("account");
  const format = useFormatter();
  const fmtDate = (ms: number) => format.dateTime(new Date(ms), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const [langSaving, setLangSaving] = useState(false);
  const [pw, setPw] = useState<Pw>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const dirty = pw.currentPassword !== "" || pw.newPassword !== "" || pw.confirm !== "";
  useUnsavedGuard(dirty, undefined, { object: t("title") });
  const others = sessions.filter((s) => !s.current).length;

  const set = (k: keyof Pw, v: string) => {
    setPw((p) => ({ ...p, [k]: v }));
    setErrors((e) => {
      const next = { ...e };
      delete next[k];
      return next;
    });
  };

  const changePassword = async () => {
    setSaving(true);
    const r = await changePasswordAction(pw).catch(() => null);
    setSaving(false);
    if (!r) return toast(t("passwordFailed"), "error");
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      return toast(r.message, "error");
    }
    setPw(EMPTY);
    setErrors({});
    toast(t("passwordChanged"));
    router.refresh();
  };

  const revoke = async () => {
    setRevoking(true);
    const r = await revokeOtherSessionsAction().catch(() => null);
    setRevoking(false);
    setConfirmRevoke(false);
    if (!r || !r.ok) return toast(r?.message ?? t("revokeFailed"), "error");
    toast(r.data.revoked ? t("revoked", { count: r.data.revoked }) : t("revokedNone"));
    router.refresh();
  };

  const changeLang = async (next: AdminLang) => {
    setLangSaving(true);
    const r = await setAdminLangAction(next).catch(() => null);
    setLangSaving(false);
    if (!r || !r.ok) return toast(r?.message ?? t("langFailed"), "error");
    // Le cookie est posé par l'action : la page est rendue de nouveau dans la langue choisie.
    router.refresh();
  };

  return (
    <>
      <section className="tl-section" aria-labelledby="cs-langue">
        <div className="tl-section__head tl-site-head">
          <h2 className="tl-section__title" id="cs-langue">
            {t("interfaceLang")}
          </h2>
        </div>
        <div className="tl-form">
          <div className="tl-panel">
            <div className="tl-setting">
              <div>
                <span className="tl-setting__label">{t("interfaceLangTitle")}</span>
                <p className="tl-setting__help">{t("interfaceLangHelp")}</p>
              </div>
              <div className="tl-setting__control">
                <div className="tl-field">
                  <label className="tl-label" htmlFor="cs-langue-select">
                    {t("interfaceLangLabel")}
                  </label>
                  <select id="cs-langue-select" className="tl-select tl-select--auto" value={lang} disabled={langSaving} onChange={(e) => void changeLang(e.target.value as AdminLang)} data-testid="langue-interface">
                    {ADMIN_LANGS.map((l) => (
                      <option key={l} value={l}>
                        {t(`lang_${l}`)}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="tl-help">{t("appliesNow")}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="tl-section tl-site-block" aria-labelledby="cs-mdp">
        <div className="tl-section__head tl-site-head">
          <h2 className="tl-section__title" id="cs-mdp">
            {t("password")}
          </h2>
        </div>
        {!passwordEnabled ? (
          <div className="tl-banner tl-banner--info" role="status" data-testid="mdp-desactive">
            <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0" />
              <path d="M12 11v5M12 8h.01" />
            </svg>
            <div className="tl-banner__body">
              <p>{t("passwordDisabled")}</p>
            </div>
          </div>
        ) : (
          <form
            className="tl-form"
            aria-label={t("changePassword")}
            onSubmit={(e) => {
              e.preventDefault();
              if (!saving) void changePassword();
            }}
          >
            <div className="tl-panel">
              <div className="tl-panel__body tl-stack" style={{ gap: "var(--space-4)" }}>
                <p className="tl-help">{t.rich("accountIntro", { email, mono: (chunks) => <span className="tl-mono">{chunks}</span> })}</p>
                <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
                <PasswordField id="cs-actuel" label={t("currentPassword")} value={pw.currentPassword} onChange={(v) => set("currentPassword", v)} autoComplete="current-password" error={errors.currentPassword} testId="mdp-actuel" max={128} />
                <PasswordField id="cs-nouveau" label={t("newPassword")} value={pw.newPassword} onChange={(v) => set("newPassword", v)} autoComplete="new-password" error={errors.newPassword} help={t("newPasswordHelp", { min: MIN_PASSWORD_LENGTH })} testId="mdp-nouveau" min={MIN_PASSWORD_LENGTH} max={MAX_PASSWORD_LENGTH} />
                <PasswordField id="cs-confirmation" label={t("confirmPassword")} value={pw.confirm} onChange={(v) => set("confirm", v)} autoComplete="new-password" error={errors.confirm} testId="mdp-confirmation" max={128} />
              </div>
              <div className="tl-panel__foot tl-row">
                <button type="submit" className="tl-btn tl-btn--primary" disabled={saving || !pw.currentPassword || !pw.newPassword || !pw.confirm} aria-busy={saving || undefined} data-testid="mdp-changer">
                  {saving ? t("pleaseWait") : t("changePassword")}
                </button>
              </div>
            </div>
          </form>
        )}
      </section>

      <section className="tl-section tl-site-block" aria-labelledby="cs-sessions">
        <div className="tl-section__head tl-site-head">
          <h2 className="tl-section__title" id="cs-sessions">
            {t("devices")}
          </h2>
          <p className="tl-section__help">{t("sessionsHelp", { idle: idleDays, max: maxDays })}</p>
        </div>
        <div className="tl-tablewrap" role="region" aria-label={t("devices")}>
          <table className="tl-table pc-stack-table" data-testid="liste-sessions">
            <thead>
              <tr>
                <th scope="col">{t("colBrowser")}</th>
                <th scope="col">{t("colIp")}</th>
                <th scope="col">{t("colLogin")}</th>
                <th scope="col">{t("colLastSeen")}</th>
              </tr>
            </thead>
            <tbody>
              {sessions.map((s) => (
                <tr key={s.id} data-testid="ligne-session" data-current={s.current}>
                  <td data-label={t("colBrowser")}>
                    <span className="tl-table__title">{s.browser}</span>
                    {s.current && <span className="tl-badge"> {t("thisSession")}</span>}
                  </td>
                  <td data-label={t("colIp")} className="tl-mono">
                    {s.ip ?? t("unknownIp")}
                  </td>
                  <td data-label={t("colLogin")} className="tl-meta">
                    {fmtDate(s.createdAt)}
                  </td>
                  <td data-label={t("colLastSeen")} className="tl-meta">
                    {fmtDate(s.lastSeenAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <section className="tl-danger" aria-labelledby="cs-danger" style={{ marginTop: "var(--space-5)" }}>
          <h3 className="tl-danger__head" id="cs-danger">
            {t("dangerTitle")}
          </h3>
          <div className="tl-danger__row">
            <div>
              <b>{t("revokeOthers")}</b>
              <p>{t("revokeHelp")}</p>
            </div>
            <button type="button" className="tl-btn" onClick={() => setConfirmRevoke(true)} disabled={others === 0 || revoking} data-testid="deconnecter-autres">
              {t("revokeOthers")}
              {others ? ` (${others})` : ""}
            </button>
          </div>
        </section>
      </section>

      <ConfirmDialog
        open={confirmRevoke}
        title={t("revokeTitle", { count: others })}
        confirmLabel={t("revokeConfirm")}
        danger
        busy={revoking}
        onConfirm={() => void revoke()}
        onClose={() => setConfirmRevoke(false)}
      >
        <p>{t("revokeBody")}</p>
      </ConfirmDialog>
    </>
  );
}
