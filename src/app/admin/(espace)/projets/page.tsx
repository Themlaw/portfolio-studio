import { redirect } from "next/navigation";

import ProjectsManager from "@/components/admin/ProjectsManager";
import { getTrashSummary, legacyFeaturedPages, listProjectsForAdmin } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/guard";
import { getAdminT } from "@/i18n/admin-server";

import "../../tl-contenu.css";

export async function generateMetadata() {
  return { title: (await getAdminT("projects"))("title") };
}

/** Liste des projets : ordre sur le site, création, suppression. L'écran d'UN projet est /admin/projets/<id>. */
export default async function ProjectsPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  await requireAdmin();
  // Plus d'onglet « Corbeille » ici : la corbeille est une page unique.
  if ((await searchParams).vue === "corbeille") redirect("/admin/corbeille");
  const summary = getTrashSummary();
  return <ProjectsManager projects={listProjectsForAdmin()} trashed={[]} view="liste" showFeatured={legacyFeaturedPages().length > 0} summary={summary} trashCount={summary.projects} />;
}
