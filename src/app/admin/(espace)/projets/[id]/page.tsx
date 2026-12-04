import Link from "next/link";
import { notFound } from "next/navigation";

import ProjectEditor from "@/components/admin/ProjectEditor";
import { getProjectForEdit, legacyFeaturedPages, listMediaForAdmin } from "@/lib/admin";
import { findProjectReferences } from "@/lib/references";
import { requireAdmin } from "@/lib/auth/guard";
import { getAdminT } from "@/i18n/admin-server";

import "../../../tl-contenu.css";

export async function generateMetadata() {
  return { title: (await getAdminT("projects"))("editMeta") };
}

export default async function ProjectEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const t = await getAdminT("projects");
  const { id } = await params;
  const project = /^\d+$/.test(id) ? getProjectForEdit(Number(id)) : null;
  if (!project) notFound();
  // Un projet n'est visible que si une page l'affiche (bloc « Projet ») : on le dit tant que ce n'est pas le cas.
  const shown = findProjectReferences(project.slug).some((u) => u.kind === "block");
  const subtitle = [project.context.fr, project.year].filter(Boolean).join(" · ");
  return (
    <>
      <header className="tl-pagehead">
        <div className="tl-pagehead__text">
          <p className="tl-crumb">
            <Link className="tl-link" href="/admin/projets">
              <svg className="tl-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
              {t("backToProjects")}
            </Link>
          </p>
          <h1 className="tl-pagehead__title">{project.title.fr.trim() || t("untitled")}</h1>
          {subtitle && <p className="tl-pagehead__intro">{subtitle}</p>}
        </div>
        <div className="tl-pagehead__actions">
          <Link className="tl-btn" href="/fr" target="_blank" rel="noopener">
            {t("viewOnSite")}{" "}
            <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M14 4h6v6" />
              <path d="M20 4l-9 9" />
              <path d="M18 14v6H4V6h6" />
            </svg>
          </Link>
        </div>
      </header>
      <div className="tl-stack">
        {!shown && (
          <div className="tl-banner tl-banner--warn" role="status" data-testid="project-not-shown">
            <div className="tl-banner__body">
              <p>
                {t("notShown")} <Link className="tl-link" href="/admin/pages">{t("notShownLink")}</Link>
              </p>
            </div>
          </div>
        )}
        {project.pendingDrafts > 0 && (
          // Cet écran montre (et modifie) la planche publiée ; l'éditeur visuel
          // garde ses changements en brouillon jusqu'à « Publier ».
          <div className="tl-banner tl-banner--info" role="status">
            <div className="tl-banner__body">
              <b>{t("pendingDrafts", { count: project.pendingDrafts })}</b>
              <p>{t("pendingDraftsHelp")}</p>
            </div>
          </div>
        )}
        {project.textHeldBy && (
          <div className="tl-banner tl-banner--warn" role="status">
            <div className="tl-banner__body">
              <p>{t("textHeld", { page: project.textHeldBy })}</p>
            </div>
          </div>
        )}
        {/* Un PDF (bloc CV) ne se place pas dans une planche. */}
        <ProjectEditor project={project} library={listMediaForAdmin().filter((m) => m.kind !== "pdf")} legacyFeatured={legacyFeaturedPages()} />
      </div>
    </>
  );
}
