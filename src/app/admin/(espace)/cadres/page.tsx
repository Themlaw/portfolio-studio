import FrameLibrary from "@/components/admin/FrameLibrary";
import PageHead from "@/components/admin/PageHead";
import PhotoFrameSetting from "@/components/admin/PhotoFrameSetting";
import { getThemeFrameAllSetting } from "@/lib/edit/frame-all";
import { listFramesForAdmin, themeFrameInfo } from "@/lib/frames";
import { requireAdmin } from "@/lib/auth/guard";
import { getAdminT } from "@/i18n/admin-server";

import "@/app/admin/tl-apparence.css";

export async function generateMetadata() {
  return { title: (await getAdminT("themePages"))("frames.title") };
}

/** Bibliothèque de cadres (lot 74), sœur de « Papiers peints » : mêmes composants, mêmes gestes. */
export default async function FramesPage() {
  await requireAdmin();
  const t = await getAdminT("themePages");
  const tt = await getAdminT("trash");
  const theme = themeFrameInfo();
  const trashed = listFramesForAdmin(true).length;
  return (
    <>
      <PageHead
        title={t("frames.title")}
        intro={t("frames.intro")}
        trash={{ href: "/admin/corbeille", label: trashed ? tt("linkCount", { count: trashed }) : tt("link") }}
      />
      <div className="tl-stack">
        {/* Décision B : le réglage « cadre du thème sur toutes les photos » vit aussi ici (seulement si le thème dessine un cadre). */}
        {theme && <PhotoFrameSetting initial={getThemeFrameAllSetting()} />}
        <FrameLibrary initial={listFramesForAdmin()} theme={theme} />
      </div>
    </>
  );
}
