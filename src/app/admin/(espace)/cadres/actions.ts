"use server";

/**
 * Server actions de la bibliothèque de cadres (lot 74) : renommer, régler l'épaisseur, où un cadre sert, mettre à la corbeille, restaurer (la suppression définitive est dans la Corbeille). L'import passe par
 * POST /admin/api/cadres (envoi de fichier). Chacune : `await assertAdmin()`, identifiants et charges validés, cache invalidé.
 */
import { z } from "zod";

import { assertAdmin } from "@/lib/auth/guard";
import { frameUseCounts, renameFrame, restoreFrame, setFrameThickness, trashFrame } from "@/lib/edit/frames";
import { fail, type ActionResult } from "@/lib/edit/result";
import { listFramesForAdmin, type AdminFrame } from "@/lib/frames";
import { revalidateFrames } from "@/lib/revalidate";
import { audited } from "@/lib/journal/audit";
import { adminT } from "@/i18n/admin-msg";

const Id = z.string().min(1).max(80).regex(/^[a-z0-9-]+$/);

export const renameFrameAction = audited("renameFrameAction", async function renameFrameAction(id: unknown, name: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = Id.safeParse(id);
  if (!parsed.success) return fail(t("unknownFrame"));
  const r = renameFrame(parsed.data, name);
  if (r.ok) revalidateFrames();
  return r;
});

export const setFrameThicknessAction = audited("setFrameThicknessAction", async function setFrameThicknessAction(id: unknown, value: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = Id.safeParse(id);
  if (!parsed.success) return fail(t("unknownFrame"));
  const r = setFrameThickness(parsed.data, value);
  if (r.ok) revalidateFrames();
  return r;
});

/** Combien d'images portent ce cadre (avertissement avant de le supprimer). */
export async function frameUsesAction(id: unknown): Promise<ActionResult<{ images: number }>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = Id.safeParse(id);
  if (!parsed.success) return fail(t("unknownFrame"));
  return { ok: true, data: { images: frameUseCounts().get(parsed.data) ?? 0 } };
}

/** Supprimer = mettre à la corbeille (restaurable 30 jours) ; les images qui portent le cadre le gardent, il n'est plus proposé au choix. */
export const trashFrameAction = audited("trashFrameAction", async function trashFrameAction(id: unknown): Promise<ActionResult<{ name: string; images: number }>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = Id.safeParse(id);
  if (!parsed.success) return fail(t("unknownFrame"));
  const r = trashFrame(parsed.data);
  if (r.ok) revalidateFrames();
  return r;
});

export const restoreFrameAction = audited("restoreFrameAction", async function restoreFrameAction(id: unknown): Promise<ActionResult<{ name: string }>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = Id.safeParse(id);
  if (!parsed.success) return fail(t("unknownFrame"));
  const r = restoreFrame(parsed.data);
  if (r.ok) revalidateFrames();
  return r;
});

export async function listFramesAction(): Promise<ActionResult<AdminFrame[]>> {
  await assertAdmin();
  const t = adminT("actions");
  return { ok: true, data: listFramesForAdmin() };
}
