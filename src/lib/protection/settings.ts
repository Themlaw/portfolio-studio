/**
 * Protection des images (lot 140) : réglage `protection` (table `settings`), module PUR (aucun accès base, utilisable côté client).
 *
 * Valeur absente ou corrompue = niveau « Renforcé » (tout activé) : un site sans réglage enregistré est protégé.
 * Quatre niveaux : trois préréglages et « Personnalisé » (tout autre mélange de réglages).
 */
import { z } from "zod";

export const MAX_WIDTHS = [1200, 1600, 2400] as const;
export type MaxWidth = (typeof MAX_WIDTHS)[number];

export const ProtectionSchema = z.strictObject({
  /** Robots d'entraînement et de collecte déclarés : refusés (robots.txt et blocage serveur). */
  blockAiBots: z.boolean(),
  /** Images exclues des moteurs de recherche d'images. */
  noImageSearch: z.boolean(),
  /** Réservation des droits de fouille de textes et de données (TDM). */
  tdmReservation: z.boolean(),
  /** Les images ne s'ouvrent que pour un visiteur passé par une page du site. */
  visitorPass: z.boolean(),
  /** Images par minute et par adresse IP ; 0 = pas de limite. */
  rateLimit: z.number().int().min(0).max(100_000),
  /** Taille maximale servie au public (côté le plus long, en pixels). */
  maxWidth: z.union([z.literal(1200), z.literal(1600), z.literal(2400)]),
  /** Pas de clic droit, de glisser ni d'appui long sur les images du site public. */
  noRightClick: z.boolean(),
  /** Affichage des images depuis d'autres sites. */
  allowEmbedding: z.boolean(),
  /** Ligne « Tous droits réservés » en pied de page. */
  rightsNotice: z.boolean(),
});
export type Protection = z.infer<typeof ProtectionSchema>;

export const LEVELS = ["open", "standard", "reinforced"] as const;
export type Preset = (typeof LEVELS)[number];
export type Level = Preset | "custom";

export const PRESETS: Record<Preset, Protection> = {
  open: { blockAiBots: false, noImageSearch: false, tdmReservation: false, visitorPass: false, rateLimit: 0, maxWidth: 2400, noRightClick: false, allowEmbedding: true, rightsNotice: false },
  standard: { blockAiBots: true, noImageSearch: true, tdmReservation: true, visitorPass: false, rateLimit: 600, maxWidth: 2400, noRightClick: false, allowEmbedding: false, rightsNotice: false },
  reinforced: { blockAiBots: true, noImageSearch: true, tdmReservation: true, visitorPass: true, rateLimit: 240, maxWidth: 1600, noRightClick: true, allowEmbedding: false, rightsNotice: true },
};

export const DEFAULT_PROTECTION: Protection = PRESETS.reinforced;

/** Lecture tolérante : champ par champ, un champ absent ou invalide prend la valeur du niveau « Renforcé ». */
export function parseProtection(raw: unknown): Protection {
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return { ...DEFAULT_PROTECTION };
  const whole = ProtectionSchema.safeParse(raw);
  if (whole.success) return whole.data;
  const out: Record<string, unknown> = { ...DEFAULT_PROTECTION };
  const shape = ProtectionSchema.shape;
  for (const key of Object.keys(shape) as (keyof Protection)[]) {
    const value = (raw as Record<string, unknown>)[key];
    if (value !== undefined && shape[key].safeParse(value).success) out[key] = value;
  }
  return out as Protection;
}

/** Niveau correspondant au réglage : un préréglage exact, sinon « Personnalisé ». */
export function levelOf(p: Protection): Level {
  for (const level of LEVELS) {
    const preset = PRESETS[level];
    if ((Object.keys(preset) as (keyof Protection)[]).every((k) => preset[k] === p[k])) return level;
  }
  return "custom";
}

/** Plus grande taille servie au public pour ce réglage. */
export const publicMaxOf = (p: Protection): number => p.maxWidth;
