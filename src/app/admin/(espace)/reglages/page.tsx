import PageHeader from "@/components/admin/PageHeader";
import Diagnostic from "@/components/admin/Diagnostic";
import ProtectionForm from "@/components/admin/ProtectionForm";
import SeoForm from "@/components/admin/SeoForm";
import SettingsForm from "@/components/admin/SettingsForm";
import { SettingsNav } from "@/components/admin/SettingsParts";
import { SETTINGS_SECTIONS, type SettingsSection } from "@/components/admin/settings-sections";
import { getFaviconForAdmin, getSeoForAdmin, getSettingsForAdmin, listMediaForAdmin, siteDraftHolder } from "@/lib/admin";
import { BLOCKED_AGENTS } from "@/lib/protection/bots";
import { readStoredProtection } from "@/lib/protection/store";
import { siteNameFor } from "@/lib/site-schema";
import { getPublishedTheme } from "@/lib/theme";
import { requireAdmin } from "@/lib/auth/guard";
import { getAdminT } from "@/i18n/admin-server";

import "@/app/admin/tl-site.css";

export async function generateMetadata() {
  return { title: (await getAdminT("settings"))("title") };
}

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ section?: string }> }) {
  await requireAdmin();
  const t = await getAdminT("settings");
  const raw = (await searchParams).section;
  const section: SettingsSection = (SETTINGS_SECTIONS as readonly string[]).includes(raw ?? "") ? (raw as SettingsSection) : "identite";
  const settings = getSettingsForAdmin(true);
  const siteName = siteNameFor(settings.site.name, "fr");
  const labels = Object.fromEntries(SETTINGS_SECTIONS.map((s) => [s, t(`nav.${s}`)])) as Record<SettingsSection, string>;
  return (
    <>
      <PageHeader
        title={t("title")}
        intro={t("intro")}
        action={
          <a className="tl-btn" href="/" target="_blank" rel="noopener">
            {t("viewSite")}
            <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 4h6v6" />
              <path d="M20 4l-9 9" />
              <path d="M18 14v6H4V6h6" />
            </svg>
          </a>
        }
      />
      <div className="tl-split tl-split--aside">
        <SettingsNav current={section} labels={labels} label={t("sectionsLabel")} />
        <div>
          {(section === "identite" || section === "reseaux") && <SettingsForm initial={settings} pending={siteDraftHolder()} section={section} />}
          {section === "partage" && (
            <SeoForm
              initial={getSeoForAdmin()}
              media={listMediaForAdmin().filter((m) => m.kind === "image")}
              siteName={siteName}
              favicon={getFaviconForAdmin()}
              themeId={(await getPublishedTheme()).id}
            />
          )}
          {section === "protection" && <ProtectionForm initial={readStoredProtection()} bots={[...BLOCKED_AGENTS]} siteName={siteName} />}
          {section === "avance" && (
            <>
              <div className="tl-section__head tl-site-head">
                <h2 className="tl-section__title">{t("nav.avance")}</h2>
                <p className="tl-section__help">{t("advancedHelp")}</p>
              </div>
              <Diagnostic />
            </>
          )}
        </div>
      </div>
    </>
  );
}
