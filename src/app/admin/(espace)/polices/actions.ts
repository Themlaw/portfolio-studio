"use server";

/**
 * Server actions des polices téléchargées (A4) : mettre une police à la corbeille (restaurable 30 jours, elle reste servie au site tant
 * qu'elle n'est pas supprimée pour de bon) et la restaurer. La suppression définitive passe par la Corbeille
 * (`purgeTrashItemAction`). Chacune : `await assertAdmin()`, famille validée, cache invalidé.
 */
import { assertAdmin } from "@/lib/auth/guard";
import { fail, type ActionResult } from "@/lib/edit/result";
import { restoreFont, trashFont } from "@/lib/fonts/library";
import { audited } from "@/lib/journal/audit";
import { revalidateSettings } from "@/lib/revalidate";
import { adminT } from "@/i18n/admin-msg";

const family = (v: unknown) => (typeof v === "string" && v.length > 0 && v.length <= 80 ? v : null);

/** Mise à la corbeille d'une police qu'aucun style n'utilise. */
export const trashFontAction = audited("trashFontAction", async function trashFontAction(name: unknown): Promise<ActionResult<{ family: string }>> {
  await assertAdmin();
  const t = adminT("actions");
  const f = family(name);
  if (!f) return fail(t("invalidRequest"));
  const result = await trashFont(f);
  if (result.ok) revalidateSettings();
  return result;
});

export const restoreFontAction = audited("restoreFontAction", async function restoreFontAction(name: unknown): Promise<ActionResult<{ family: string }>> {
  await assertAdmin();
  const t = adminT("actions");
  const f = family(name);
  if (!f) return fail(t("invalidRequest"));
  const result = await restoreFont(f);
  if (result.ok) revalidateSettings();
  return result;
});
