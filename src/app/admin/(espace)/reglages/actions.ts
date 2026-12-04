"use server";

/** Server action des réglages : assertAdmin + zod (https seulement) + étiquette « settings ». */
import { assertAdmin } from "@/lib/auth/guard";
import { readStoredSeo, saveFavicon, saveSeo } from "@/lib/edit/seo";
import { saveProtection } from "@/lib/edit/protection";
import { saveSettings } from "@/lib/edit/settings";
import { deleteFont } from "@/lib/fonts/library";
import { done, fail, type ActionResult } from "@/lib/edit/result";
import { buildFavicons, previewIcon, type FaviconPreview } from "@/lib/favicon";
import { planIcon } from "@/lib/favicon-plan";
import { FaviconInputSchema } from "@/lib/favicon-spec";
import { getSite } from "@/lib/settings";
import { getPublishedTheme } from "@/lib/theme";
import { revalidateMedia, revalidateProjects, revalidateSettings, revalidateTheme } from "@/lib/revalidate";
import { revalidatePath } from "next/cache";
import { audited } from "@/lib/journal/audit";
import { adminT } from "@/i18n/admin-msg";

export const saveSettingsAction = audited("saveSettingsAction", async function saveSettingsAction(input: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const t = adminT("actions");
  const result = saveSettings(input);
  if (result.ok) revalidateSettings();
  return result;
});

/** Partage et moteurs de recherche (lot 52) : description du site, image de partage, icône de l'onglet. */
export const saveSeoAction = audited("saveSeoAction", async function saveSeoAction(input: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const t = adminT("actions");
  const result = await saveSeo(input);
  if (result.ok) revalidateSettings();
  return result;
});

/**
 * Protection des images (lot 140) : niveau et réglages détaillés. L'effet est immédiat : le proxy et la route des médias relisent le réglage
 * (cache mémoire vidé à l'enregistrement) ; les pages déjà fabriquées (taille maximale des images, mention des droits, clic droit, balises)
 * sont refaites : étiquettes des réglages, des médias et des projets, et tout le site.
 */
export const saveProtectionAction = audited("saveProtectionAction", async function saveProtectionAction(input: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const result = saveProtection(input);
  if (result.ok) {
    revalidateSettings();
    revalidateMedia();
    revalidateProjects();
    revalidatePath("/", "layout");
  }
  return result;
});

/** Icône de l'onglet (lot 83) : un seul réglage de site, enregistré depuis Réglages ET depuis l'étape « Logo » de l'éditeur de thème. */
export const saveFaviconAction = audited("saveFaviconAction", async function saveFaviconAction(input: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const t = adminT("actions");
  const result = await saveFavicon(input);
  if (result.ok) {
    revalidateSettings();
    revalidateTheme();
  }
  return result;
});

/** Aperçu de l'icône pour un réglage pas encore enregistré (thème en ligne) : onglet clair et sombre, écran d'accueil, avertissements. */
export async function previewFaviconAction(input: unknown): Promise<ActionResult<FaviconPreview>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = FaviconInputSchema.safeParse(input);
  if (!parsed.success) return fail(t("invalidSetting"));
  const { mode, mediaId, mono, crop } = parsed.data;
  const seo = readStoredSeo();
  let favicon = seo.favicon;
  if (mode === "image") {
    if (mediaId === null) return fail(t("chooseImageFirst"));
    const built = await buildFavicons(mediaId, crop);
    if (!built.ok) return fail(built.message);
    favicon = { mediaId, dir: built.dir };
  }
  const site = await getSite("fr");
  const plan = planIcon({ ...seo, favicon, faviconMode: { mode, mono, crop } }, await getPublishedTheme(), site.name);
  const preview = await previewIcon(plan);
  return "message" in preview ? fail(preview.message) : done(preview);
}

/** Supprime une police téléchargée inutilisée (Réglages → Polices téléchargées). */
export const deleteFontAction = audited("deleteFontAction", async function deleteFontAction(family: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const t = adminT("actions");
  const result = await deleteFont(family);
  if (!result.ok) return result;
  revalidateSettings();
  return { ok: true, data: null };
});
