"use server";

/** Messages du formulaire de contact : lu, suppression (un, avec annulation, ou tous). */
import { z } from "zod";

import { assertAdmin } from "@/lib/auth/guard";
import { getDb, schema } from "@/lib/db";
import { done, fail, type ActionResult } from "@/lib/edit/result";
import { and, eq, isNull } from "drizzle-orm";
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

/** Ligne d'un message telle qu'elle était, rendue au client pour que « Annuler » la réinsère à l'identique. */
export type MessageSnapshot = {
  id: number;
  pageId: number | null;
  blockId: number | null;
  subject: string;
  fields: string;
  replyTo: string | null;
  ipHash: string;
  createdAt: number;
  readAt: number | null;
};

/** Suppression directe (pas de confirmation) : renvoie la ligne supprimée pour l'annulation de 10 s (restoreMessageAction). */
export const deleteMessageAction = audited("deleteMessageAction", async function deleteMessageAction(id: unknown): Promise<ActionResult<{ snapshot: MessageSnapshot | null }>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return fail(t("unknownMessage"));
  const db = getDb();
  const row = db.select().from(schema.messages).where(eq(schema.messages.id, parsed.data)).get();
  db.delete(schema.messages).where(eq(schema.messages.id, parsed.data)).run();
  const snapshot: MessageSnapshot | null = row
    ? { id: row.id, pageId: row.pageId, blockId: row.blockId, subject: row.subject, fields: row.fields, replyTo: row.replyTo, ipHash: row.ipHash, createdAt: Math.floor(row.createdAt.getTime() / 1000), readAt: row.readAt ? Math.floor(row.readAt.getTime() / 1000) : null }
    : null;
  return done({ snapshot });
});

const snapshotSchema = z.object({
  id: idSchema,
  pageId: idSchema.nullable(),
  blockId: z.number().int().nullable(),
  subject: z.string().max(1000),
  fields: z.string().max(200_000),
  replyTo: z.string().max(500).nullable(),
  ipHash: z.string().max(200),
  createdAt: z.number().int().nonnegative(),
  readAt: z.number().int().nonnegative().nullable(),
});

/** « Annuler » après une suppression : réinsère la ligne supprimée, même numéro, mêmes valeurs. Sans effet si le numéro existe déjà. */
export const restoreMessageAction = audited("restoreMessageAction", async function restoreMessageAction(snapshot: unknown): Promise<ActionResult<null>> {
  await assertAdmin();
  const t = adminT("actions");
  const parsed = snapshotSchema.safeParse(snapshot);
  if (!parsed.success) return fail(t("unknownMessage"));
  const m = parsed.data;
  const db = getDb();
  // La page d'origine a pu disparaître entre-temps : la clé étrangère se vide comme elle le ferait (on delete set null).
  const pageId = m.pageId !== null && db.select({ id: schema.pages.id }).from(schema.pages).where(eq(schema.pages.id, m.pageId)).get() ? m.pageId : null;
  db.insert(schema.messages)
    .values({ id: m.id, pageId, blockId: m.blockId, subject: m.subject, fields: m.fields, replyTo: m.replyTo, ipHash: m.ipHash, createdAt: new Date(m.createdAt * 1000), readAt: m.readAt === null ? null : new Date(m.readAt * 1000) })
    .onConflictDoNothing()
    .run();
  return done(null);
});

export const deleteAllMessagesAction = audited("deleteAllMessagesAction", async function deleteAllMessagesAction(confirm: unknown): Promise<ActionResult<{ deleted: number }>> {
  await assertAdmin();
  const t = adminT("actions");
  if (confirm !== "tout") return fail(t("missingConfirmation"));
  const res = getDb().delete(schema.messages).run();
  return done({ deleted: res.changes });
});
