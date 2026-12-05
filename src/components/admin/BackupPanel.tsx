"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState, useTransition } from "react";

import { backupNowAction, backupStatusAction, saveBackupSettingsAction, unlockBackupDownloadAction } from "@/app/admin/(espace)/sauvegardes/actions";
import type { ArchiveRow, BackupStatus } from "@/lib/backup/service";

import { ConfirmDialog, SaveBar, toast, useUnsavedGuard } from "./editing";
import PageHead from "./PageHead";
import RowMenu from "./RowMenu";
import { Setting } from "./SettingsParts";

const REASON_KEYS = ["premier", "calme", "delai", "manuel"];

type Tr = ReturnType<typeof useTranslations>;
type Fmt = ReturnType<typeof useFormatter>;

export function fmtSize(b: number, t: Tr, format: Fmt) {
  const one = (v: number) => format.number(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (b >= 1073741824) return `${one(b / 1073741824)} ${t("unitGB")}`;
  if (b >= 1048576) return `${one(b / 1048576)} ${t("unitMB")}`;
  return `${Math.max(1, Math.round(b / 1024))} ${t("unitKB")}`;
}

type Form = { enabled: boolean; media: boolean; keep: string; quietMin: string; maxHours: string };
type Field = keyof Form;
const FIELD_ENV: Record<Field, string> = { enabled: "WITH_BACKUP", media: "BACKUP_MEDIA", keep: "BACKUP_KEEP", quietMin: "BACKUP_QUIET_MIN", maxHours: "BACKUP_MAX_HOURS" };

const toForm = (s: BackupStatus): Form => ({ enabled: s.settings.enabled, media: s.settings.media, keep: String(s.settings.keep), quietMin: String(s.settings.quietMin), maxHours: String(s.settings.maxHours) });

export default function BackupPanel({ initial }: { initial: BackupStatus }) {
  const t = useTranslations("backups");
  const format = useFormatter();
  const fmtDate = (ms: number) => format.dateTime(new Date(ms), { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const fmtSz = (b: number) => fmtSize(b, t, format);
  const num = (n: number) => format.number(n, { useGrouping: false, maximumFractionDigits: 3 });
  const fmtIn = (ms: number) => {
    const min = Math.max(1, Math.round(ms / 60_000));
    if (min < 60) return t("inMinutes", { min });
    return t("inHours", { h: num(Math.round(min / 6) / 10) });
  };
  const [status, setStatus] = useState(initial);
  const [form, setForm] = useState<Form>(() => toForm(initial));
  // Téléchargement (audit P2) : connexion récente ou mot de passe retapé, vérifié par le serveur.
  const [unlockFor, setUnlockFor] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);
  const download = async (name: string, pw?: string) => {
    setUnlocking(true);
    const r = await unlockBackupDownloadAction(pw === undefined ? {} : { password: pw }).catch(() => null);
    setUnlocking(false);
    if (!r) return toast(t("downloadFailed"), "error");
    if (r.ok) {
      setUnlockFor(null);
      setPassword("");
      setUnlockError(null);
      // Lien de téléchargement éphémère : pièce jointe, la page reste affichée.
      const link = document.createElement("a");
      link.href = `/api/admin/sauvegardes/${encodeURIComponent(name)}`;
      link.download = name;
      document.body.append(link);
      link.click();
      link.remove();
      return;
    }
    const why = r.fieldErrors?.reauth;
    if (why === "password" || why === "wrong" || why === "throttled") {
      setUnlockFor(name);
      setUnlockError(why === "password" ? null : r.message);
      return;
    }
    toast(r.message, "error");
  };
  // Champs que l'on remet à la valeur d'origine (envoyés à null).
  const [reset, setReset] = useState<Set<Field>>(new Set());
  const [touched, setTouched] = useState<Set<Field>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, startSave] = useTransition();
  // « Comment restaurer » : la sauvegarde dont on affiche la procédure.
  const [howTo, setHowTo] = useState<ArchiveRow | null>(null);
  const [launching, setLaunching] = useState(false);
  const wasRunning = useRef(initial.running);

  const refresh = async () => {
    const r = await backupStatusAction();
    if (r.ok) setStatus(r.data);
    return r.ok ? r.data : null;
  };

  // Lot 118 : l'état se rafraîchit aussi au repos (30 s), pour que l'alerte rouge apparaisse sans recharger la page.
  useEffect(() => {
    const timer = setInterval(() => void refresh(), 30_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Suivi de la sauvegarde en cours : une lecture toutes les 1,5 s, tant qu'elle dure.
  useEffect(() => {
    if (!status.running && !launching) {
      if (wasRunning.current) {
        wasRunning.current = false;
        if (status.lastError) toast(t("backupFailed", { message: status.lastError.message }), "error");
        else toast(t("backupDone"));
      }
      return;
    }
    wasRunning.current = true;
    const timer = setInterval(() => void refresh().then(() => setLaunching(false)), 1500);
    return () => clearInterval(timer);
  }, [status.running, launching, status.lastError, t]);

  const sourceOf = (f: Field) => (reset.has(f) ? "env" : touched.has(f) ? "reglage" : status.settings.sources[f]);
  const dirty = touched.size > 0 || reset.size > 0;
  const set = <K extends Field>(f: K, v: Form[K]) => {
    setForm((x) => ({ ...x, [f]: v }));
    setTouched((t) => new Set(t).add(f));
    setReset((r) => {
      const n = new Set(r);
      n.delete(f);
      return n;
    });
  };
  const back = (f: Field) => {
    setReset((r) => new Set(r).add(f));
    setTouched((t) => {
      const n = new Set(t);
      n.delete(f);
      return n;
    });
    const b = status.base;
    setForm((x) => ({ ...x, [f]: typeof x[f] === "boolean" ? b[f] : String(b[f]) }) as Form);
  };

  /** Enregistre les réglages et dit si c'est fait (aussi appelé par « Enregistrer et quitter »). */
  const persist = async (): Promise<boolean> => {
    const send = (f: Field): unknown => {
      if (reset.has(f)) return null;
      if (!touched.has(f) && status.settings.sources[f] !== "reglage") return null;
      if (f === "enabled" || f === "media") return form[f];
      return touched.has(f) ? (form[f] === "" ? NaN : Number(form[f].replace(",", "."))) : status.settings[f];
    };
    const r = await saveBackupSettingsAction({ enabled: send("enabled"), media: send("media"), keep: send("keep"), quietMin: send("quietMin"), maxHours: send("maxHours") });
    if (!r.ok) {
      setErrors(r.fieldErrors ?? {});
      toast(r.message, "error");
      return false;
    }
    setErrors({});
    setStatus(r.data);
    setForm(toForm(r.data));
    setTouched(new Set());
    setReset(new Set());
    toast(t("settingsSaved"));
    return true;
  };
  const save = () =>
    startSave(async () => {
      await persist();
    });
  useUnsavedGuard(dirty, undefined, { object: t("settingsTitle"), save: persist });

  const now = async () => {
    setLaunching(true);
    const r = await backupNowAction();
    if (!r.ok) {
      setLaunching(false);
      return toast(r.message, "error");
    }
    // La sauvegarde est déjà démarrée (ou finie) quand l'action rend la main : l'état lu est le bon.
    await refresh();
    setLaunching(false);
  };

  const busy = status.running || launching;
  // Garde-fou du lot 85 : la dernière sauvegarde ne contient pas tout ce que la base cite.
  const latestMissing = status.archives[0]?.missing && status.archives[0].missing.count > 0 ? status.archives[0].missing : null;
  const p = status.progress;
  const nextText =
    status.next.kind === "desactivee"
      ? t("nextDisabled")
      : status.next.kind === "aucune"
        ? t("nextNone")
        : status.next.kind === "immediate"
          ? t("nextSoon")
          : t("nextAt", { date: fmtDate(status.next.at!), when: fmtIn(status.next.at! - status.now) });

  const row = (label: string, value: React.ReactNode, testId?: string) => (
    <tr>
      <th scope="row" style={{ width: "30%", fontWeight: 500 }}>
        {label}
      </th>
      <td data-testid={testId}>{value}</td>
    </tr>
  );

  const src = (f: Field) => {
    const s = sourceOf(f);
    return (
      <span className="tl-help" data-testid={`source-${f}`} data-source={s}>
        {t(`source_${s}`)}
        {s === "env" && <span className="tl-mono"> ({FIELD_ENV[f]})</span>}
        {s === "reglage" && (
          <>
            {" "}
            <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" onClick={() => back(f)}>
              {t("backToDefault")}
            </button>
          </>
        )}
      </span>
    );
  };

  const copyName = async (name: string) => {
    try {
      await navigator.clipboard.writeText(name);
      toast(t("nameCopied"));
    } catch {
      toast(t("nameCopyFailed"), "error");
    }
  };
  const fmtShort = (ms: number) => format.dateTime(new Date(ms), { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const used = status.free && status.free.total > 0 ? Math.min(100, Math.max(0, Math.round(((status.free.total - status.free.bytes) / status.free.total) * 100))) : null;

  const numberSetting = (f: "keep" | "quietMin" | "maxHours", id: string, testId: string, label: string, unit: string, min: number, max: number, help?: React.ReactNode) => (
    <Setting label={label} help={help} htmlFor={id} error={errors[f]}>
      <div className="tl-affix" style={{ maxWidth: "12rem" }}>
        <input id={id} className="tl-input tl-input--short tl-num" type="number" inputMode="numeric" min={min} max={max} step={1} value={form[f]} aria-invalid={errors[f] ? true : undefined} onChange={(e) => set(f, e.target.value)} data-testid={testId} />
        <span className="tl-affix__part">{unit}</span>
      </div>
      {src(f)}
    </Setting>
  );
  const switchSetting = (f: "enabled" | "media", testId: string, label: string, toggle: string, help?: string) => (
    <Setting label={label} help={help} labelId={`sv-${f}-label`}>
      <label className="tl-switch">
        <input type="checkbox" role="switch" aria-labelledby={`sv-${f}-label`} checked={form[f]} onChange={(e) => set(f, e.target.checked)} data-testid={testId} />
        <span>{toggle}</span>
      </label>
      {src(f)}
    </Setting>
  );

  return (
    <>
      <PageHead
        title={t("title")}
        intro={t("intro")}
        actions={
          <button type="button" className="tl-btn tl-btn--primary" onClick={now} disabled={busy} aria-busy={busy || undefined} data-testid="sauvegarder-maintenant">
            <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M7 18a4 4 0 0 1-.5-8 5.5 5.5 0 0 1 10.6 1.3A3.5 3.5 0 0 1 17 18z" />
            </svg>
            {busy ? t("backingUp") : t("backupNow")}
          </button>
        }
      />
      <div className="tl-banner tl-banner--info" role="note" data-testid="conseil-copie">
        <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
        <div className="tl-banner__body">
          <b>{t("adviceTitle")}</b>
          <p>{t("advice")}</p>
        </div>
      </div>

      <span hidden data-testid="activite-sauvegarde" data-last-change={status.activity?.lastChangeAt ?? ""} data-last-user={status.activity?.lastUserAt ?? ""} data-changes={status.activity?.changes ?? ""} />
      {status.alert && (
        <div className="tl-banner tl-banner--danger" role="alert" data-testid="alerte-sauvegarde" data-kind={status.alert.kind} style={{ marginTop: "var(--space-4)" }}>
          <div className="tl-banner__body">
            <p>{t("alert", { message: status.alert.message, date: fmtDate(status.alert.since) })}</p>
          </div>
        </div>
      )}

      <section className="tl-section tl-site-block" aria-labelledby="sv-etat">
        <div className="tl-section__head">
          <h2 className="tl-section__title" id="sv-etat">
            {t("state")}
          </h2>
        </div>
        <div className="tl-tablewrap">
          <table className="tl-table" style={{ fontSize: "var(--step--1)" }}>
            <tbody>
              {row(t("kept"), <span className="tl-num">{status.archives.length}</span>, "etat-nombre")}
              {row(t("retentionRule"), t("retentionText", { keep: String(status.settings.keep), days: String(status.settings.keepDays) }), "etat-conservation")}
              {row(t("delayLabel"), t("delayText", { maxHours: num(status.settings.maxHours), quietMin: num(status.settings.quietMin) }), "etat-delai")}
              {row(t("next"), busy ? t("nextRunning") : nextText, "etat-prochaine")}
              {row(
                t("lastError"),
                status.lastError ? (
                  <span style={{ color: "var(--danger)" }}>
                    {status.lastError.message} <span className="tl-meta">({fmtDate(status.lastError.at)})</span>
                  </span>
                ) : (
                  <span className="tl-muted">{t("none")}</span>
                ),
                "etat-erreur",
              )}
              {row(
                t("freeSpace"),
                status.free ? (
                  <div className="tl-meter" style={{ minWidth: "16rem" }}>
                    {used !== null && (
                      <div className="tl-progress" role="progressbar" aria-valuenow={used} aria-valuemin={0} aria-valuemax={100} aria-label={t("spaceUsed")}>
                        <i style={{ width: `${used}%` }} />
                      </div>
                    )}
                    <span>{t("freeOf", { free: fmtSz(status.free.bytes), total: fmtSz(status.free.total) })}</span>
                  </div>
                ) : (
                  <span className="tl-muted">{t("unknown")}</span>
                ),
                "etat-espace",
              )}
            </tbody>
          </table>
        </div>
        <div className="tl-stack" style={{ gap: "var(--space-2)", marginTop: "var(--space-3)" }} role="status" aria-live="polite" data-testid="progression">
          {busy && p?.phase === "ecriture" && p.total > 0 && (
            <div className="tl-progress" role="progressbar" aria-valuenow={Math.round((p.done / p.total) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={t("writingLabel")}>
              <i style={{ width: `${Math.round((p.done / p.total) * 100)}%` }} />
            </div>
          )}
          <span className="tl-meta">
            {busy
              ? p?.phase === "ecriture"
                ? t("writing", { done: p.done, total: p.total })
                : t("preparing")
              : status.lastRun
                ? t.rich("lastRun", { name: status.lastRun.name, size: fmtSz(status.lastRun.bytes), mono: (c) => <span className="tl-mono">{c}</span> })
                : ""}
          </span>
        </div>
      </section>

      <section className="tl-section tl-site-block" aria-labelledby="sv-liste">
        <div className="tl-section__head">
          <h2 className="tl-section__title" id="sv-liste">
            {t("listTitle")}
          </h2>
        </div>
        {status.archives.length === 0 ? (
          <div className="tl-noresult" data-testid="sauvegardes-vide">
            <p className="tl-noresult__title">{t("empty")}</p>
            <p>{t("emptyHelp")}</p>
            <button type="button" className="tl-btn tl-btn--primary" onClick={now} disabled={busy}>
              {busy ? t("backingUp") : t("backupNow")}
            </button>
          </div>
        ) : (
          <>
            {latestMissing && (
              <div className="tl-banner tl-banner--danger" role="alert" data-testid="avertissement-sauvegarde" style={{ marginBottom: "var(--space-3)" }}>
                <div className="tl-banner__body">
                  <p>{t.rich("missing", { count: latestMissing.count, samples: latestMissing.samples.slice(0, 3).join(", "), mono: (c) => <span className="tl-mono">{c}</span> })}</p>
                </div>
              </div>
            )}
            <div className="tl-tablewrap pc-menus-visible">
              <table className="tl-table pc-stack-table" data-testid="liste-sauvegardes">
                <thead>
                  <tr>
                    <th scope="col">{t("colDate")}</th>
                    <th scope="col" className="tl-num">
                      {t("colSize")}
                    </th>
                    <th scope="col">{t("colContent")}</th>
                    <th scope="col">{t("colVersion")}</th>
                    <th scope="col">{t("colWhy")}</th>
                    <th scope="col">
                      <span className="tl-sr">{t("actions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {status.archives.map((a: ArchiveRow) => (
                    <tr key={a.name} data-testid="ligne-sauvegarde" data-name={a.name}>
                      <td data-label={t("colDate")}>
                        <span className="tl-table__title">{fmtShort(a.at)}</span>
                        <span className="tl-table__sub tl-mono">{a.name}</span>
                        {a.retention && (
                          <span className={`tl-badge${a.retention.kind === "recente" ? "" : " tl-badge--neutral"}`} data-testid="conservation" data-kind={a.retention.kind} data-day={a.retention.day}>
                            {a.retention.kind === "recente" ? t("retRecent") : t("retDay")}
                          </span>
                        )}
                      </td>
                      <td data-label={t("colSize")} className="tl-num">
                        {fmtSz(a.size)}
                      </td>
                      <td data-label={t("colContent")}>
                        {a.withMedia === null ? "?" : a.withMedia ? t("withMedia") : t("dbOnly")}
                        {a.old && (
                          <span className="tl-table__sub tl-meta" data-testid="sauvegarde-ancienne">
                            {t("oldBackup")}
                          </span>
                        )}
                      </td>
                      <td data-label={t("colVersion")} className="tl-mono">
                        {a.version ?? "?"}
                      </td>
                      <td data-label={t("colWhy")} className="tl-meta" style={{ maxWidth: "20rem" }}>
                        {a.reason ? (REASON_KEYS.includes(a.reason) ? t(`reason_${a.reason}`) : a.reason) : "?"}
                      </td>
                      <td className="tl-actions">
                        <button type="button" className="tl-btn tl-btn--sm" onClick={() => void download(a.name)} disabled={unlocking} data-testid="telecharger">
                          {t("download")}
                        </button>{" "}
                        <RowMenu
                          label={t("moreFor", { date: fmtShort(a.at) })}
                          title={t("menuTitle", { date: fmtShort(a.at) })}
                          testId="menu-sauvegarde"
                          items={[
                            { key: "restore", label: t("howToRestoreMenu"), icon: "info", onSelect: () => setHowTo(a), testId: "comment-restaurer" },
                            { key: "copy", label: t("copyName"), icon: "check", onSelect: () => void copyName(a.name), testId: "copier-nom" },
                          ]}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <ConfirmDialog
        open={unlockFor !== null}
        title={t("unlockTitle")}
        confirmLabel={t("download")}
        busy={unlocking}
        confirmDisabled={!password}
        onConfirm={() => unlockFor && void download(unlockFor, password)}
        onClose={() => {
          setUnlockFor(null);
          setPassword("");
          setUnlockError(null);
        }}
      >
        <form
          className="tl-stack"
          style={{ gap: "var(--space-2)" }}
          onSubmit={(e) => {
            e.preventDefault();
            if (unlockFor && password) void download(unlockFor, password);
          }}
        >
          <p>{t("unlockBody")}</p>
          <label className="tl-setting__label" htmlFor="sv-password">
            {t("password")}
          </label>
          <input id="sv-password" className="tl-input" type="password" autoComplete="current-password" maxLength={256} value={password} aria-invalid={unlockError ? true : undefined} onChange={(e) => setPassword(e.target.value)} data-testid="mot-de-passe-telechargement" autoFocus />
          {unlockError && (
            <span className="tl-field__error" role="alert" data-testid="erreur-mot-de-passe">
              {unlockError}
            </span>
          )}
        </form>
      </ConfirmDialog>

      <ConfirmDialog
        open={howTo !== null}
        title={t("howToTitle")}
        confirmLabel={t("downloadThis")}
        busy={unlocking}
        onClose={() => setHowTo(null)}
        onConfirm={() => {
          if (!howTo) return;
          const name = howTo.name;
          setHowTo(null);
          void download(name);
        }}
      >
        {howTo && (
          <div data-testid="aide-restaurer">
            <p>{t.rich("howToIntro", { date: fmtDate(howTo.at), b: (c) => <b>{c}</b> })}</p>
            <ol style={{ margin: "var(--space-3) 0 var(--space-3) var(--space-5)" }}>
              <li>{t("howToStep1")}</li>
              <li>{t("howToStep2")}</li>
              <li>{t("howToStep3")}</li>
            </ol>
            <div className="tl-row" style={{ gap: "var(--space-2)" }}>
              <span className="tl-mono">{howTo.name}</span>
              <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" onClick={() => void copyName(howTo.name)}>
                {t("copy")}
              </button>
            </div>
            <p className="tl-meta" style={{ marginTop: "var(--space-3)" }}>
              {t("howToCommand")}
            </p>
            <pre className="tl-mono tl-site-code" data-testid="commande-restaurer">{`docker compose stop portfolio
docker compose run --rm --no-deps --entrypoint /nodejs/bin/node portfolio \
  restore-backup.mjs /data/backup/${howTo.name} /data
docker compose up -d portfolio`}</pre>
            <p className="tl-meta">{t("howToFoot")}</p>
          </div>
        )}
      </ConfirmDialog>

      <section className="tl-section tl-site-block" aria-labelledby="sv-reglages">
        <div className="tl-section__head">
          <h2 className="tl-section__title" id="sv-reglages">
            {t("settingsTitle")}
          </h2>
        </div>
        <form
          className="tl-form"
          aria-label={t("settingsAria")}
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="tl-panel">
            {switchSetting("enabled", "reglage-actif", t("autoBackups"), t("autoBackupsToggle"))}
            {switchSetting("media", "reglage-medias", t("includeMedia"), t("includeMedia"), t("includeMediaHelp"))}
            {numberSetting("keep", "sv-keep", "reglage-garder", t("keepLabel"), t("unitBackups"), 1, 30, t("keepHelp", { days: String(status.settings.keepDays) }))}
            {numberSetting("quietMin", "sv-calme", "reglage-calme", t("quietLabel"), t("unitMin"), 1, 1440)}
            {numberSetting("maxHours", "sv-max", "reglage-delai", t("maxLabel"), t("unitH"), 1, 720)}
          </div>
          <SaveBar dirty={dirty} saving={saving} onSave={save} testId="enregistrer-reglages" />
        </form>
      </section>
    </>
  );
}
