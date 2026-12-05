import TrashCenter, { type TrashRow } from "@/components/admin/TrashCenter";
import { TRASH_KINDS, type TrashKind } from "@/components/admin/trash-kinds";
import { getAdminT } from "@/i18n/admin-server";
import { getTrashSummary, listTrashedMedia, listTrashedPages, listTrashedProjects } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/guard";
import { listFramesForAdmin } from "@/lib/frames";
import { trashedFontRows } from "@/lib/fonts/library";
import { listWallpapersForAdmin } from "@/lib/wallpapers";
import { frameThumb } from "@/themes/frame-library";
import "@/app/admin/tl-contenu.css";
import "@/app/admin/tl-site.css";

export async function generateMetadata() {
  return { title: (await getAdminT("trash"))("pageTitle") };
}

/**
 * Corbeille unique : pages, projets, médias, papiers peints, cadres et polices à la corbeille, dans un seul tableau.
 * Les écrans Pages, Projets et Médiathèque n'ont plus qu'un lien « Corbeille · n » (`?vue=corbeille` y redirige ici).
 * Filtre par type : `?type=page|project|media|wallpaper|frame|font`.
 */
export default async function TrashPage({ searchParams }: { searchParams: Promise<{ type?: string }> }) {
  await requireAdmin();
  const q = (await searchParams).type;
  const initialType: TrashKind | "all" = (TRASH_KINDS as readonly string[]).includes(q ?? "") ? (q as TrashKind) : "all";
  const rows: TrashRow[] = [
    ...listTrashedPages().map((p): TrashRow => ({ kind: "page", id: p.id, name: p.title, thumb: null, deletedAt: p.deletedAt, slugs: p.slug, blocks: p.blocks, hasDraft: p.hasDraft })),
    ...listTrashedProjects().map((p): TrashRow => ({ kind: "project", id: p.id, name: p.title, thumb: p.thumb, deletedAt: p.deletedAt, context: p.context, year: p.year, images: p.slots - p.empty, slots: p.slots })),
    ...listTrashedMedia().map((m): TrashRow => ({ kind: "media", id: m.id, name: m.name, thumb: m.thumb, deletedAt: m.deletedAt, mediaKind: m.kind, bytes: m.size })),
    ...listWallpapersForAdmin(true).map((w): TrashRow => ({ kind: "wallpaper", id: w.id, name: w.name, thumb: w.thumb, deletedAt: w.deletedAt, tile: w.size })),
    ...listFramesForAdmin(true).map((f): TrashRow => ({ kind: "frame", id: f.id, name: f.name, thumb: frameThumb(f), deletedAt: f.deletedAt ?? null, uses: f.uses })),
    ...trashedFontRows().map((f): TrashRow => ({ kind: "font", id: f.family, name: f.family, thumb: null, deletedAt: f.deletedAt ?? null, styles: f.styles })),
  ].sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
  return <TrashCenter rows={rows} summary={getTrashSummary()} initialType={initialType} />;
}
