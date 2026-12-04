/** Écriture du réglage « Protection des images » (admin, lot 140). */
import { getDb, schema } from "@/lib/db";
import { ProtectionSchema } from "@/lib/protection/settings";
import { resetProtectionCache } from "@/lib/protection/store";

import { done, fail, zodFieldErrors, type ActionResult } from "./result";

export function saveProtection(input: unknown): ActionResult<null> {
  const parsed = ProtectionSchema.safeParse(input);
  if (!parsed.success) return fail("Certains réglages sont invalides : corrige les champs signalés.", zodFieldErrors(parsed.error.issues));
  const json = JSON.stringify(parsed.data);
  getDb()
    .insert(schema.settings)
    .values({ key: "protection", value: json })
    .onConflictDoUpdate({ target: schema.settings.key, set: { value: json } })
    .run();
  // Le proxy et la route des médias lisent ce réglage à chaque requête : la suivante voit déjà le nouveau.
  resetProtectionCache();
  return done(null);
}
