/**
 * Annulation de la suppression d'un message (décision A3) : la suppression rend un instantané SIGNÉ par le serveur
 * (HMAC-SHA256, clé dérivée du secret avec l'étiquette « message-restore », comme les jetons de contact-guard) ; le rétablissement
 * ne reçoit que ce jeton. Le client ne peut donc ni inventer un message, ni changer un champ, ni rétablir au-delà de 5 minutes.
 * Logique sans accès à Next (la base est passée en paramètre) : lue par l'action et par les tests Node.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

import { eq } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";

import { derived } from "./contact-guard";
import * as schema from "./db/schema";
import { messages, pages } from "./db/schema";

/** Délai pour annuler : le toast reste 10 s mais se met en pause au survol. */
export const RESTORE_WINDOW_MS = 5 * 60_000;

export type MessageRow = typeof messages.$inferSelect;
type Frozen = Omit<MessageRow, "createdAt" | "readAt"> & { createdAt: number; readAt: number | null };
type Payload = { v: 1; at: number; m: Frozen };

const sign = (body: string) => createHmac("sha256", derived("message-restore")).update(body).digest("base64url");

/** Jeton d'annulation : `<instantané en base64url>.<signature>`, avec la date de suppression. */
export function issueRestoreToken(row: MessageRow, now = Date.now()): string {
  const m: Frozen = { ...row, createdAt: row.createdAt.getTime(), readAt: row.readAt ? row.readAt.getTime() : null };
  const body = Buffer.from(JSON.stringify({ v: 1, at: now, m } satisfies Payload)).toString("base64url");
  return `${body}.${sign(body)}`;
}

export type RestoreCheck = { ok: true; row: MessageRow } | { ok: false; reason: "invalid" | "expired" };

/** Vérifie la signature (temps constant), puis l'âge ; la ligne rendue vient du jeton vérifié. */
export function checkRestoreToken(token: unknown, now = Date.now()): RestoreCheck {
  if (typeof token !== "string" || token.length > 400_000) return { ok: false, reason: "invalid" };
  const parts = token.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]{43}$/.test(parts[1])) return { ok: false, reason: "invalid" };
  const expected = Buffer.from(sign(parts[0]));
  const given = Buffer.from(parts[1]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "invalid" };
  let p: Payload;
  try {
    p = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as Payload;
  } catch {
    return { ok: false, reason: "invalid" };
  }
  if (p?.v !== 1 || !Number.isFinite(p.at) || !p.m) return { ok: false, reason: "invalid" };
  if (p.at > now + 60_000 || now - p.at > RESTORE_WINDOW_MS) return { ok: false, reason: "expired" };
  return { ok: true, row: { ...p.m, createdAt: new Date(p.m.createdAt), readAt: p.m.readAt === null ? null : new Date(p.m.readAt) } };
}

/**
 * Réinsère la ligne (même id, mêmes valeurs). La page d'origine a pu disparaître : `page_id` se vide, comme avec la clé étrangère.
 * Rend le nombre de lignes insérées : 0 si ce numéro existe déjà (double annulation).
 */
export function reinsertMessage(db: BetterSQLite3Database<typeof schema>, row: MessageRow): number {
  const pageId = row.pageId !== null && db.select({ id: pages.id }).from(pages).where(eq(pages.id, row.pageId)).get() ? row.pageId : null;
  return db.insert(messages).values({ ...row, pageId }).onConflictDoNothing().run().changes;
}
