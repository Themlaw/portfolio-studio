/** Sections de l'écran Réglages (une par adresse : `/admin/reglages?section=…`). Module sans balisage, utilisable côté serveur. */
export const SETTINGS_SECTIONS = ["identite", "reseaux", "partage", "protection", "avance"] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];
