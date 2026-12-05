"use server";

/** Messages du formulaire de contact : lu, suppression (un, avec annulation, ou tous). */
import { z } from "zod";

import { assertAdmin } from "@/lib/auth/guard";
import { getDb, schema } from "@/lib/db";
import { done, fail, type ActionResult } from "@/lib/edit/result";
import { and, eq, isNull } from "drizzle-orm";
import { issueRestoreToken, checkRestoreToken, reinsertMessage } from "@/lib/messages-restore";
import { audited } from "@/lib/journal/audit";
import { adminT } from "@/i18n/admin-msg";

const idSchema = z.number().int().positive();

/** Ouverture d'un message = lu. Ne touche qu'à `read_at` ; un message déjà lu garde sa date de première lecture. */
export const markMessageReadAction = audited("markMessageReadAction", async function markMessageReadAction(id: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return fail(t("unknownMessage"));
  getDb()
    .update(schema.messages)
    .set({ readAt: new Date() })
    .where(and(eq(schema.messages.id, parsed.data), isNull(schema.messages.readAt)))
    .run();
  return done(null);
});

/** « Tout marquer comme lu » : les messages non lus reçoivent la date du jour, les autres ne changent pas. */
export const markAllMessagesReadAction = audited("markAllMessagesReadAction", async function markAllMessagesReadAction(): Promise<ActionResult<{ marked: number }>> {
  await assertAdmin();
  const res = getDb().update(schema.messages).set({ readAt: new Date() }).where(isNull(schema.messages.readAt)).run();
  return done({ marked: res.changes });
});

/**
 * Suppression directe (pas de confirmation). Rend un jeton d'annulation signé par le serveur (instantané de la ligne + date de
 * suppression, src/lib/messages-restore.ts) pour le « Annuler » du toast.
 */
export const deleteMessageAction = audited("deleteMessageAction", async function deleteMessageAction(id: unknown): Promise<ActionResult<{ token: string | null }>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return fail(t("unknownMessage"));
  const db = getDb();
  const row = db.select().from(schema.messages).where(eq(schema.messages.id, parsed.data)).get();
  db.delete(schema.messages).where(eq(schema.messages.id, parsed.data)).run();
  return done({ token: row ? issueRestoreToken(row) : null });
});

/** « Annuler » après une suppression : ne reçoit que le jeton signé, de moins de 5 minutes ; échoue si le numéro existe déjà. */
export const restoreMessageAction = audited("restoreMessageAction", async function restoreMessageAction(token: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const failure = fail(adminT("messages")("restoreFailed"));
  const checked = checkRestoreToken(token);
  if (!checked.ok) return failure;
  return reinsertMessage(getDb(), checked.row) === 1 ? done(null) : failure;
});

export const deleteAllMessagesAction = audited("deleteAllMessagesAction", async function deleteAllMessagesAction(confirm: unknown): Promise<ActionResult<{ deleted: number }>> {
  await assertAdmin();
  const t = adminT("actions");
  if (confirm !== "tout") return fail(t("missingConfirmation"));
  const res = getDb().delete(schema.messages).run();
  return done({ deleted: res.changes });
});
