"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import Link from "next/link";

import { errorAt } from "@/app/admin/_fields";
import { saveSeoAction } from "@/app/admin/(espace)/reglages/actions";
import type { AdminMediaRow } from "@/lib/admin";
import type { FaviconInput } from "@/lib/favicon-spec";
import { monoLetters } from "@/lib/favicon-spec";
import type { SeoInput } from "@/lib/seo-schema";

import { ImageSetting, LangSetting, Setting } from "./SettingsParts";
import { clone, SaveBar, same, toast, useUnsavedGuard } from "./editing";

/**
 * « Partage et moteurs de recherche » (lot 52) : la description du site, l'image qui s'affiche quand on colle ton lien
 * (réseaux, messageries) et l'icône de l'onglet. Un enregistrement met en ligne aussitôt, comme le reste des réglages.
 */
export default function SeoForm({
  initial,
  media,
  siteName,
  favicon,
  themeId,
}: {
  initial: SeoInput;
  media: AdminMediaRow[];
  siteName: string;
  /** Icône de l'onglet (lot 83) : le même réglage que dans l'étape « Logo » de l'éditeur de thème. */
  favicon: FaviconInput;
  /** Thème en ligne : l'icône se règle dans son étape « Logo ». */
  themeId: string;
}) {
  const router = useRouter();
  const t = useTranslations("seo");
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(() => clone(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const dirty = !same(value, saved);
  const share = media.find((m) => m.id === value.shareImage);

  /** Enregistre et dit si c'est fait (aussi appelé par « Enregistrer et quitter »). */
  const persist = async (): Promise<boolean> => {
    const result = await saveSeoAction(value);
    if (!result.ok) {
      setError(result.message);
      setErrors(result.fieldErrors ?? {});
      return false;
    }
    setError(null);
    setErrors({});
    setSaved(clone(value));
    toast(t("saved"));
    setTimeout(() => router.refresh(), 0);
    return true;
  };
  const save = () =>
    start(async () => {
      await persist();
    });
  useUnsavedGuard(dirty, undefined, { object: t("shareTitle"), save: persist });

  const iconImage = media.find((m) => m.id === favicon.mediaId);
  const iconSummary =
    favicon.mode === "image" ? t("iconImage", { name: iconImage?.name ?? "" }) : favicon.mode === "kit" ? t("iconKit") : t("iconAuto");
  const letters = monoLetters(favicon.mono, siteName);

  return (
    <>
      <div className="tl-section__head tl-site-head">
        <h2 className="tl-section__title">{t("sectionTitle")}</h2>
        <p className="tl-section__help">{t("shareIntro")}</p>
      </div>
      <div className="tl-stack" style={{ gap: "var(--space-5)" }}>
        <form
          className="tl-form"
          aria-label={t("shareTitle")}
          data-testid="seo-form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="tl-stack" style={{ gap: "var(--space-4)" }}>
            <div className="tl-panel">
              <LangSetting label={t("description")} help={t("descriptionHelp")} value={value.description} onChange={(description) => setValue((v) => ({ ...v, description }))} error={errorAt(errors, "description")} multiline testId="seo-description" />
              <ImageSetting label={t("shareImage")} help={t("shareImageHelp")} value={value.shareImage} media={media} onChange={(v) => setValue((s) => ({ ...s, shareImage: v }))} error={errors.shareImage} />
              <Setting label={t("previewLabel")} labelId="share-preview-label">
                <div className="tl-stack" style={{ gap: "var(--space-2)" }} data-testid="share-preview">
                  <p style={{ fontWeight: 600 }}>{t("previewTitle")}</p>
                  <div className="tl-panel tl-site-card" aria-labelledby="share-preview-label">
                    <div className="tl-panel__body tl-stack" style={{ gap: "var(--space-2)" }}>
                      <span className="tl-site-card__art">
                        {share?.preview ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={share.preview} alt="" />
                        ) : (
                          <span className="tl-meta">{t("noImage")}</span>
                        )}
                      </span>
                      <b>{siteName}</b>
                      <span className="tl-meta">{value.description.fr || t("addDescription")}</span>
                    </div>
                  </div>
                </div>
              </Setting>
            </div>
            <SaveBar dirty={dirty} saving={saving} onSave={save} error={error} />
          </div>
        </form>
        <section className="tl-panel" aria-labelledby="s-icone" data-testid="seo-icon">
          <div className="tl-panel__head">
            <h3 className="tl-panel__title" id="s-icone">
              {t("iconTitle")}
            </h3>
            <Link className="tl-btn tl-btn--sm" href={`/admin/themes/${themeId}?etape=logo`} data-testid="seo-icon-edit">
              {t("iconEdit")}
            </Link>
          </div>
          <div className="tl-panel__body tl-row" style={{ gap: "var(--space-5)" }}>
            <span className="tl-site-tab" aria-hidden="true">
              <span className="tl-site-tab__dot">{letters}</span>
              <span className="tl-meta">{siteName}</span>
            </span>
            <span className="tl-meta">{iconSummary}</span>
          </div>
        </section>
      </div>
    </>
  );
}
