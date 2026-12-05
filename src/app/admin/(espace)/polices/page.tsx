import FontLibraryPanel from "@/components/admin/FontLibraryPanel";
import PageHead from "@/components/admin/PageHead";
import { getAdminT } from "@/i18n/admin-server";
import { requireAdmin } from "@/lib/auth/guard";
import { fontLibraryRows } from "@/lib/fonts/library";

import "@/app/admin/tl-apparence.css";

export async function generateMetadata() {
  return { title: (await getAdminT("fonts"))("pageTitle") };
}

/** Polices téléchargées par le site : où chacune sert, ce qu'elle pèse, lesquelles retirer (A4 : vers la Corbeille). */
export default async function FontsPage() {
  await requireAdmin();
  const t = await getAdminT("fonts");
  const tt = await getAdminT("trash");
  const fonts = fontLibraryRows();
  return (
    <>
      <PageHead
        title={t("pageTitle")}
        intro={t("pageIntro")}
        trash={{ href: "/admin/corbeille", label: fonts.trashed ? tt("linkCount", { count: fonts.trashed }) : tt("link") }}
      />
      <FontLibraryPanel rows={fonts.rows} total={fonts.total} limits={{ families: fonts.limits.families, totalBytes: fonts.limits.totalBytes }} />
    </>
  );
}
