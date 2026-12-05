/**
 * Bibliothèque de cadres (lot 74), lectures de l'admin : les cadres importés, avec combien d'images les portent, et le « Cadre du
 * thème » (le cadre dessiné dans le kit du thème en ligne), listé avec eux sans rien perdre. Écritures : src/lib/edit/frames.ts.
 */
import { getLiveTheme } from "@/lib/admin";
import { frameUseCounts, readLibraryRow, readTrashRow } from "@/lib/edit/frames";
import { frameWidths, type FrameEntry } from "@/themes/frame-library";

export type AdminFrame = FrameEntry & { uses: number; widths: [number, number, number, number]; /** Date (ms) de la mise à la corbeille, absente = cadre actif. */ deletedAt?: number };

/** Cadres de la bibliothèque (hors corbeille) ; `trashed` : ceux de la corbeille, le plus récent d'abord. */
export function listFramesForAdmin(trashed = false): AdminFrame[] {
  const uses = frameUseCounts();
  const trash = readTrashRow();
  const rows: AdminFrame[] = readLibraryRow()
    .filter((e) => Object.hasOwn(trash, e.id) === trashed)
    .map((e) => ({ ...e, uses: uses.get(e.id) ?? 0, widths: frameWidths(e), ...(Object.hasOwn(trash, e.id) ? { deletedAt: trash[e.id] } : {}) }));
  return trashed ? rows.sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0)) : rows;
}

export type ThemeFrameInfo = { thumb: string; w: number; h: number; slice: [number, number, number, number]; /** Écran du kit du thème en ligne. */ kitHref: string } | null;

/** Le cadre du kit du thème en ligne, ou null si le thème n'en dessine pas. */
export function themeFrameInfo(): ThemeFrameInfo {
  const theme = getLiveTheme();
  const f = theme?.assets?.kit?.frame;
  if (!theme || !f) return null;
  return { kitHref: `/admin/themes/${encodeURIComponent(theme.id)}/kit`, thumb: f.image.svg ?? f.image.webp ?? "", w: f.image.w, h: f.image.h, slice: f.slice as [number, number, number, number] };
}
