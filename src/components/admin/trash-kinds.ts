/** Types d'éléments de la corbeille unique (module neutre : lu côté serveur et côté client). */
export const TRASH_KINDS = ["page", "project", "media", "wallpaper", "frame", "font"] as const;
export type TrashKind = (typeof TRASH_KINDS)[number];
