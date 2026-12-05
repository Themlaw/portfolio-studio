"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { errorAt } from "@/app/admin/_fields";
import { saveSettingsAction } from "@/app/admin/(espace)/reglages/actions";
import type { AdminSettings } from "@/lib/admin";

import { clone, SaveBar, same, toast, useUnsavedGuard } from "./editing";
import SocialsEditor from "./SocialsEditor";
import { LangSetting, Setting } from "./SettingsParts";

/** Les réglages du site enregistrés ensemble, présentés en deux sections : « Identité » et « Réseaux » (une barre d'enregistrement chacune). */
export default function SettingsForm({ initial, pending, section }: { initial: AdminSettings; pending: { pageId: number; pageTitle: string } | null; section: "identite" | "reseaux" }) {
  const router = useRouter();
  const t = useTranslations("settings");
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(() => clone(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const dirty = !same(value, saved);

  const site = value.site;
  const setSite = (patch: Partial<AdminSettings["site"]>) => setValue((v) => ({ ...v, site: { ...v.site, ...patch } }));

  /** Enregistre et dit si c'est fait (aussi appelé par « Enregistrer et quitter »). */
  const persist = async (): Promise<boolean> => {
    const result = await saveSettingsAction(value);
    if (!result.ok) {
      setError(result.message);
      setErrors(result.fieldErrors ?? {});
      return false;
    }
    setError(null);
    setErrors({});
    setSaved(clone(value));
    toast(t("saved"));
    // Hors de la transition : l'état « Enregistré » s'affiche sans attendre le rafraîchissement.
    setTimeout(() => router.refresh(), 0);
    return true;
  };
  const save = () =>
    start(async () => {
      await persist();
    });
  useUnsavedGuard(dirty, undefined, { object: t(`nav.${section}`), save: persist });

  return (
    <>
      {pending && (
        <div className="tl-banner tl-banner--info" role="status" data-testid="site-draft-notice">
          <div className="tl-banner__body">
            <p>
              <b>{t("draftPending")}</b>
              {t("draftBody")}
            </p>
          </div>
          <Link className="tl-btn tl-btn--sm" href={`/admin/pages/${pending.pageId}/editer`}>
            {t("openEditor")}
          </Link>
        </div>
      )}
      <div className="tl-section__head tl-site-head">
        <h2 className="tl-section__title">{t(`nav.${section}`)}</h2>
        <p className="tl-section__help">{section === "identite" ? t("identityHelp") : t("socialsHelp")}</p>
      </div>
      <form
        className="tl-form"
        aria-label={t(`nav.${section}`)}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="tl-stack" style={{ gap: "var(--space-4)" }}>
          {section === "identite" ? (
            <div className="tl-panel">
              <LangSetting label={t("siteName")} help={t("siteNameHelp")} value={site.name} onChange={(name) => setSite({ name })} error={errorAt(errors, "site.name")} testId="settings-name" />
              <Setting label={t("contact")} help={t("contactHelp")} htmlFor="settings-email" error={errorAt(errors, "site.email")}>
                <input id="settings-email" className="tl-input" type="email" value={site.email} aria-invalid={errorAt(errors, "site.email") ? true : undefined} onChange={(e) => setSite({ email: e.target.value })} />
              </Setting>
              <LangSetting label={t("role")} help={t("roleHelp")} value={site.role} onChange={(role) => setSite({ role })} error={errorAt(errors, "site.role")} />
              <LangSetting label={t("credit")} help={t("creditHelp")} value={site.credit} onChange={(credit) => setSite({ credit })} error={errorAt(errors, "site.credit")} />
            </div>
          ) : (
            <>
              <SocialsEditor
                items={value.socials}
                onChange={(socials) => setValue((v) => ({ ...v, socials }))}
                errors={Object.fromEntries(Object.entries(errors).filter(([k]) => k.startsWith("socials.")).map(([k, m]) => [k.slice("socials.".length), m]))}
                error={errors.socials}
              />
              <div className="tl-panel">
                <Setting label={t("headerSocials")} help={t("headerSocialsHelp")} labelId="header-socials-label">
                  <label className="tl-switch">
                    <input type="checkbox" role="switch" aria-labelledby="header-socials-label" checked={Boolean(site.headerSocials)} onChange={(e) => setSite({ headerSocials: e.target.checked })} />
                    <span>{t("headerSocialsToggle")}</span>
                  </label>
                </Setting>
              </div>
            </>
          )}
          <SaveBar dirty={dirty} saving={saving} onSave={save} error={error} />
        </div>
      </form>
    </>
  );
}
