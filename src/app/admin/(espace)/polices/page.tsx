import FontLibraryPanel from "@/components/admin/FontLibraryPanel";
import PageHead from "@/components/admin/PageHead";
import { getAdminT } from "@/i18n/admin-server";
import { requireAdmin } from "@/lib/auth/guard";
import { fontLibraryRows } from "@/lib/fonts/library";

export async function generateMetadata() {
  return { title: (await getAdminT("fonts"))("pageTitle") };
}

/** Polices téléchargées par le site (même panneau que dans Réglages, en attendant de n'en garder qu'un). */
export default async function FontsPage() {
  await requireAdmin();
  const t = await getAdminT("fonts");
  const fonts = fontLibraryRows();
  return (
    <>
      <PageHead title={t("pageTitle")} intro={t("pageIntro")} />
      <FontLibraryPanel rows={fonts.rows} total={fonts.total} limits={{ families: fonts.limits.families, totalBytes: fonts.limits.totalBytes }} />
    </>
  );
}
