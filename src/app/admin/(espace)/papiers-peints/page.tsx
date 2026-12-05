import PageHead from "@/components/admin/PageHead";
import WallpaperLibrary from "@/components/admin/WallpaperLibrary";
import { getCardWallpaperSetting, wallpaperUseCounts } from "@/lib/admin";
import { listWallpapersForAdmin } from "@/lib/wallpapers";
import { requireAdmin } from "@/lib/auth/guard";
import { getAdminT } from "@/i18n/admin-server";

import "@/app/admin/tl-apparence.css";

export async function generateMetadata() {
  return { title: (await getAdminT("themePages"))("wallpapers.title") };
}

export default async function WallpapersPage() {
  await requireAdmin();
  const t = await getAdminT("themePages");
  const tt = await getAdminT("trash");
  const trashed = listWallpapersForAdmin(true).length;
  return (
    <>
      <PageHead
        title={t("wallpapers.title")}
        intro={t("wallpapers.intro")}
        trash={{ href: "/admin/corbeille", label: trashed ? tt("linkCount", { count: trashed }) : tt("link") }}
      />
      <WallpaperLibrary initial={listWallpapersForAdmin()} counts={wallpaperUseCounts()} cards={getCardWallpaperSetting()} />
    </>
  );
}
