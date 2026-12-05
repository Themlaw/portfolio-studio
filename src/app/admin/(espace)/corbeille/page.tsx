import MediaLibrary from "@/components/admin/MediaLibrary";
import PageHead from "@/components/admin/PageHead";
import TrashAppearance from "@/components/admin/TrashAppearance";
import PagesManager from "@/components/admin/PagesManager";
import ProjectsManager from "@/components/admin/ProjectsManager";
import { getAdminT } from "@/i18n/admin-server";
import { getTrashSummary, legacyFeaturedPages, listMediaForAdmin, listPagesForAdmin, listProjectsForAdmin, listTrashedMedia, listTrashedPages, listTrashedProjects } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/guard";
import { listFramesForAdmin } from "@/lib/frames";
import { trashedFontRows } from "@/lib/fonts/library";
import { listWallpapersForAdmin } from "@/lib/wallpapers";
import "@/app/admin/tl-apparence.css";
import { TRASH_DAYS } from "@/lib/trash";

/** Vue « corbeille » des gestionnaires (valeur de l'API, pas un texte affiché). */
const TRASH_VIEW = "corbeille" as const;

export async function generateMetadata() {
  return { title: (await getAdminT("trash"))("pageTitle") };
}

/** Corbeille : pages, projets, médias, papiers peints, cadres et polices supprimés (vues existantes, l'une sous l'autre ; la page unique viendra avec le lot Corbeille). */
export default async function TrashPage() {
  await requireAdmin();
  const t = await getAdminT("trash");
  const summary = getTrashSummary();
  return (
    <>
      <PageHead title={t("pageTitle")} intro={t("pageIntro", { days: TRASH_DAYS })} />
      <section className="tl-section" aria-labelledby="tr-pages">
        <div className="tl-section__head">
          <h2 className="tl-section__title" id="tr-pages">{t("sectionPages")}</h2>
        </div>
        <PagesManager pages={listPagesForAdmin()} trashed={listTrashedPages()} view={TRASH_VIEW} summary={summary} />
      </section>
      <section className="tl-section" aria-labelledby="tr-projects">
        <div className="tl-section__head">
          <h2 className="tl-section__title" id="tr-projects">{t("sectionProjects")}</h2>
        </div>
        <ProjectsManager projects={listProjectsForAdmin()} trashed={listTrashedProjects()} view={TRASH_VIEW} showFeatured={legacyFeaturedPages().length > 0} summary={summary} />
      </section>
      <section className="tl-section" aria-labelledby="tr-media">
        <div className="tl-section__head">
          <h2 className="tl-section__title" id="tr-media">{t("sectionMedia")}</h2>
        </div>
        <MediaLibrary initial={listMediaForAdmin()} trashed={listTrashedMedia()} summary={summary} usage={{ used: "", quota: null, ratio: null }} trashOnly />
      </section>
      {/* Papiers peints, cadres, polices (A4) : une section par type, seulement s'il y en a. */}
      <TrashAppearance wallpapers={listWallpapersForAdmin(true)} frames={listFramesForAdmin(true)} fonts={trashedFontRows()} />
    </>
  );
}
