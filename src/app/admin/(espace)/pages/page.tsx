import { redirect } from "next/navigation";

import PagesManager from "@/components/admin/PagesManager";
import { getTrashSummary, listPagesForAdmin } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/guard";
import { getAdminT } from "@/i18n/admin-server";

import "../../tl-contenu.css";

export async function generateMetadata() {
  return { title: (await getAdminT("pagesMgr"))("title") };
}

export default async function PagesPage({ searchParams }: { searchParams: Promise<{ vue?: string }> }) {
  await requireAdmin();
  // Plus d'onglet « Corbeille » ici : la corbeille est une page unique.
  if ((await searchParams).vue === "corbeille") redirect("/admin/corbeille");
  const summary = getTrashSummary();
  return <PagesManager pages={listPagesForAdmin()} trashed={[]} view="liste" summary={summary} trashCount={summary.pages} />;
}
