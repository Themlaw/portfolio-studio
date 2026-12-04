/**
 * Lecture SYNCHRONE du réglage `protection` pour le proxy et la route des médias (lot 140) : ils le lisent à chaque requête.
 *
 * Petit cache en mémoire, sur `globalThis` (le proxy et les routes peuvent être des modules distincts d'un même processus),
 * invalidé à l'enregistrement (`resetProtectionCache`) et, par sécurité, périmé après quelques secondes. Le rendu des pages passe, lui,
 * par `getProtection()` (src/lib/settings.ts, cache étiqueté « settings »).
 */
import { eq } from "drizzle-orm";

import { getDb, schema } from "@/lib/db";
import { parseJson } from "@/lib/json";

import { DEFAULT_PROTECTION, parseProtection, type Protection } from "./settings";

const TTL_MS = 10_000;

type Memo = { value: Protection; at: number } | null;
const holder = ((globalThis as { __protectionMemo?: { memo: Memo } }).__protectionMemo ??= { memo: null });

/** Réglage de protection tel qu'il est enregistré (défaut « Renforcé » si absent), lu en base. */
export function readStoredProtection(): Protection {
  try {
    const row = getDb().select().from(schema.settings).where(eq(schema.settings.key, "protection")).get();
    return parseProtection(row ? parseJson(row.value) : undefined);
  } catch (error) {
    console.error("[protection] lecture du réglage impossible, niveau Renforcé utilisé", error);
    return { ...DEFAULT_PROTECTION };
  }
}

export function readProtection(): Protection {
  const memo = holder.memo;
  if (memo && Date.now() - memo.at < TTL_MS) return memo.value;
  const value = readStoredProtection();
  holder.memo = { value, at: Date.now() };
  return value;
}

/** À appeler après chaque enregistrement : la requête suivante relit la base. */
export function resetProtectionCache(): void {
  holder.memo = null;
}
