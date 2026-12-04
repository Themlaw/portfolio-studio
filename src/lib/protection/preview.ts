/** Aperçu de partage (lot 140) : dimensions et adresse, module pur (les robots d'aperçu lisent og:image:width / height). */
import { signPreview } from "./pass";

export const OG_WIDTH = 1200;
export const OG_HEIGHT = 630;

/** Dimensions de l'aperçu d'une image de `width × height` : tient dans 1200 × 630, jamais agrandie. */
export function previewSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, OG_WIDTH / Math.max(1, width), OG_HEIGHT / Math.max(1, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Adresse signée de l'aperçu d'un média (relative : metadataBase la rend absolue). */
export function previewUrl(mediaId: number): string {
  return `/og/${mediaId}-${signPreview(mediaId)}.jpg`;
}
