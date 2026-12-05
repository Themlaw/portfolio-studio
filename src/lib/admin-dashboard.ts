/**
 * Lectures du tableau de bord qui n'existent pas ailleurs (lecture seule) : thème en ligne (modèle livré ou Mon thème),
 * liens partagés actifs, date de la dernière sauvegarde. Aucun composant n'importe Drizzle : tout passe par `lib/`.
 */
import { count, eq } from "drizzle-orm";

import { backupDir, listArchives } from "@/lib/backup/archive";
import { dataDir, getDb, schema } from "@/lib/db";
import { parseJson } from "@/lib/json";

export type LiveThemeInfo = { id: string; name: string; preset: boolean; mine: boolean; version: number; publishedVersion: number | null };

/** Ligne du thème actif (réglage `activeThemeId`), ou null s'il n'y en a pas. */
export function getLiveThemeInfo(): LiveThemeInfo | null {
  const db = getDb();
  const active = parseJson(db.select().from(schema.settings).where(eq(schema.settings.key, "activeThemeId")).get()?.value);
  if (typeof active !== "string") return null;
  const row = db.select().from(schema.themes).where(eq(schema.themes.id, active)).get();
  return row ? { id: row.id, name: row.name, preset: row.preset, mine: row.mine, version: row.version, publishedVersion: row.publishedVersion } : null;
}

/** Nombre de liens partagés actifs. */
export function countActiveShareLinks(): number {
  return getDb().select({ n: count() }).from(schema.shareLinks).where(eq(schema.shareLinks.enabled, true)).get()?.n ?? 0;
}

/** Date (ms) de la dernière sauvegarde écrite, ou null si aucune (ou dossier absent). */
export async function lastBackupAt(): Promise<number | null> {
  try {
    const list = await listArchives(backupDir(dataDir()));
    return list.length ? Math.max(...list.map((a) => a.mtimeMs)) : null;
  } catch {
    return null;
  }
}
