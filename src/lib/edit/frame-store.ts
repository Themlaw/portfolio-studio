/**
 * Bibliothèque de cadres : lecture et écriture du réglage `frameLibrary`, où un cadre sert, corbeille (A4 : réglage à part
 * `frameTrash`, la bibliothèque garde sa forme d'avant), restauration et suppression définitive. Module SANS sharp ni svgo (le traitement des images est dans ./frames.ts) : le
 * worker (purge de la corbeille) et les tests Node le chargent tel quel.
 */
import { eq, sql } from "drizzle-orm";

import { getDb, getSqlite, schema } from "@/lib/db";
import { parseJson } from "@/lib/json";
import { getStorage } from "@/lib/storage";
import { FRAME_LIBRARY_KEY, FRAME_TRASH_KEY, readFrameLibrary, readFrameTrash, visitCustomFrames, type FrameEntry, type FrameTrash } from "@/themes/frame-library";

import { done, fail, type ActionResult } from "./result";

/* ---- Lecture directe (admin, sans cache) ---------------------------------------------------------------------------------------- */

const settingRow = (key: string) => parseJson(getDb().select().from(schema.settings).where(eq(schema.settings.key, key)).get()?.value);

export function readLibraryRow(): FrameEntry[] {
  return readFrameLibrary(settingRow(FRAME_LIBRARY_KEY));
}

/** Cadres à la corbeille : identifiant → date (ms). Lecture tolérante d'un ancien champ `deletedAt` (converti à la première écriture). */
export function readTrashRow(): FrameTrash {
  return readFrameTrash(settingRow(FRAME_TRASH_KEY), settingRow(FRAME_LIBRARY_KEY));
}

function putSetting(key: string, value: string | null): void {
  const db = getDb();
  if (value === null) db.delete(schema.settings).where(eq(schema.settings.key, key)).run();
  else db.insert(schema.settings).values({ key, value }).onConflictDoUpdate({ target: schema.settings.key, set: { value } }).run();
}

/**
 * Écrit la bibliothèque ET sa corbeille ensemble (à appeler dans une transaction) : la corbeille ne garde que les cadres présents ; la
 * bibliothèque est toujours réécrite sans ancien champ `deletedAt`. Sans cadre, plus de réglage.
 */
export function writeState(frames: FrameEntry[], trash: FrameTrash): void {
  putSetting(FRAME_LIBRARY_KEY, frames.length ? JSON.stringify({ frames }) : null);
  const ids = new Set(frames.map((e) => e.id));
  const kept = Object.fromEntries(Object.entries(trash).filter(([id]) => ids.has(id)));
  putSetting(FRAME_TRASH_KEY, Object.keys(kept).length ? JSON.stringify(kept) : null);
}

/** Écrit la bibliothèque seule (renommer, épaisseur, ajout) : la corbeille suit (identifiants disparus écartés). */
export function writeLibrary(frames: FrameEntry[]): void {
  writeState(frames, readTrashRow());
}

/**
 * Verrou du processus : import, suppression définitive et fichiers du kit passent l'un après l'autre (un fichier écrit par un import
 * n'est jamais effacé par une suppression qui passe au même moment). Sur `globalThis` : Next charge ce module plusieurs fois
 * (instrumentation du worker, routes).
 */
const LOCK_KEY = Symbol.for("pf.frameLock");
type LockHolder = { [LOCK_KEY]?: Promise<unknown> };
export function withFrameLock<T>(fn: () => Promise<T>): Promise<T> {
  const g = globalThis as LockHolder;
  const run = (g[LOCK_KEY] ?? Promise.resolve()).then(fn, fn);
  g[LOCK_KEY] = run.catch(() => {});
  return run;
}

/* ---- Où un cadre sert ------------------------------------------------------------------------------------------------------------ */

export type FrameUse = { pageId: number | null; pageTitle: string; count: number };

type Holder = { read: () => unknown; write: (v: unknown) => void; page: number | null; project?: number };

/** Tous les JSON qui peuvent porter un cadre : blocs publiés, brouillons de page, planches publiées et brouillons de planche. */
function holders(): { published: Holder[]; drafts: Holder[] } {
  const db = getDb();
  const published: Holder[] = [];
  const drafts: Holder[] = [];
  for (const b of db.select({ id: schema.blocks.id, pageId: schema.blocks.pageId, props: schema.blocks.props }).from(schema.blocks).all()) {
    if (!b.props.includes('"custom"')) continue;
    const tree = parseJson(b.props);
    published.push({ read: () => tree, write: (v) => db.update(schema.blocks).set({ props: JSON.stringify(v) }).where(eq(schema.blocks.id, b.id)).run(), page: b.pageId });
  }
  for (const p of db.select({ id: schema.pages.id, draft: schema.pages.draft }).from(schema.pages).all()) {
    if (!p.draft || !JSON.stringify(p.draft).includes('"custom"')) continue;
    const tree = p.draft;
    drafts.push({ read: () => tree, write: (v) => db.update(schema.pages).set({ draft: v as never, draftRev: sqlPlus1() }).where(eq(schema.pages.id, p.id)).run(), page: p.id });
  }
  for (const pr of db.select({ id: schema.projects.id, layout: schema.projects.layout, draftLayout: schema.projects.draftLayout, draftPage: schema.projects.draftLayoutPageId }).from(schema.projects).all()) {
    if (pr.layout && JSON.stringify(pr.layout).includes('"custom"')) {
      const tree = pr.layout;
      published.push({ read: () => tree, write: (v) => db.update(schema.projects).set({ layout: v as never }).where(eq(schema.projects.id, pr.id)).run(), page: null, project: pr.id });
    }
    if (pr.draftLayout && JSON.stringify(pr.draftLayout).includes('"custom"')) {
      const tree = pr.draftLayout;
      drafts.push({
        read: () => tree,
        write: (v) => {
          db.update(schema.projects).set({ draftLayout: v as never }).where(eq(schema.projects.id, pr.id)).run();
          if (pr.draftPage !== null) db.update(schema.pages).set({ draftRev: sqlPlus1() }).where(eq(schema.pages.id, pr.draftPage)).run();
        },
        page: pr.draftPage,
        project: pr.id,
      });
    }
  }
  return { published, drafts };
}

const sqlPlus1 = () => sql`${schema.pages.draftRev} + 1` as unknown as number;

/**
 * Images qui portent chaque cadre perso. Une page (ou une planche) compte pour sa version la plus fournie, publiée ou brouillon :
 * le même contenu n'est jamais compté deux fois.
 */
export function frameUseCounts(): Map<string, number> {
  const { published, drafts } = holders();
  const tally = (hs: Holder[]) => {
    const out = new Map<string, Map<string, number>>(); // lieu → cadre → images
    for (const h of hs) {
      const place = h.project !== undefined ? `p${h.project}` : `g${h.page}`;
      const here = out.get(place) ?? new Map<string, number>();
      visitCustomFrames(structuredClone(h.read()), (id) => (here.set(id, (here.get(id) ?? 0) + 1), false));
      out.set(place, here);
    }
    return out;
  };
  const a = tally(published);
  const b = tally(drafts);
  const total = new Map<string, number>();
  for (const place of new Set([...a.keys(), ...b.keys()])) {
    const ids = new Set([...(a.get(place)?.keys() ?? []), ...(b.get(place)?.keys() ?? [])]);
    for (const id of ids) total.set(id, (total.get(id) ?? 0) + Math.max(a.get(place)?.get(id) ?? 0, b.get(place)?.get(id) ?? 0));
  }
  return total;
}

/** Pages et planches touchées par un cadre (pour revalider le cache). */
export type FrameTouched = { pages: number[]; projects: number[] };

/** Cadre à la corbeille (restaurable). Les images qui le portent ne changent pas : il reste affiché là où il est posé. */
export function trashFrame(id: string): ActionResult<{ name: string; images: number }> {
  const entry = getSqlite()
    .transaction(() => {
      const library = readLibraryRow();
      const trash = readTrashRow();
      const found = library.find((e) => e.id === id);
      if (!found || Object.hasOwn(trash, id)) return null;
      writeState(library, { ...trash, [id]: Date.now() });
      return found;
    })
    .immediate();
  if (!entry) return fail("Ce cadre n'existe plus.");
  return done({ name: entry.name, images: frameUseCounts().get(id) ?? 0 });
}

export function restoreFrame(id: string): ActionResult<{ name: string }> {
  const entry = getSqlite()
    .transaction(() => {
      const library = readLibraryRow();
      const { [id]: at, ...rest } = readTrashRow();
      const found = library.find((e) => e.id === id);
      if (!found || at === undefined) return null;
      writeState(library, rest);
      return found;
    })
    .immediate();
  return entry ? done({ name: entry.name }) : fail("Ce cadre n'est pas dans la corbeille.");
}

/** Un chemin /media/kit/… est-il cité par un thème (en cours, publié, versions) ou par un cadre de la bibliothèque ? */
function kitPathInUse(file: string): boolean {
  const sqlite = getSqlite();
  const like = `%${file}%`;
  if (sqlite.prepare("select 1 from themes where data like ? or live_data like ? limit 1").get(like, like)) return true;
  if (sqlite.prepare("select 1 from theme_versions where data like ? limit 1").get(like)) return true;
  return readLibraryRow().some((e) => Object.values(e.image).some((v) => v === file));
}

/**
 * Suppression DÉFINITIVE d'un cadre À LA CORBEILLE : les images qui le portent repassent à « Aucun » (publié, brouillons, planches), il
 * quitte la bibliothèque, puis ses fichiers sont effacés (sauf ceux qu'un thème ou un autre cadre cite : partagés par hash avec le kit).
 * Lecture, contrôle et écriture dans UNE transaction ; le tout sous le verrou des cadres (un import ne réécrit pas une liste périmée).
 */
export function purgeFrame(id: string): Promise<ActionResult<{ name: string; images: number; touched: FrameTouched }>> {
  return withFrameLock(async () => {
    const touched: FrameTouched = { pages: [], projects: [] };
    const outcome = getSqlite()
      .transaction((): { entry: FrameEntry; images: number } | { error: string } => {
        const library = readLibraryRow();
        const trash = readTrashRow();
        const entry = library.find((e) => e.id === id);
        if (!entry) return { error: "Ce cadre n'existe plus." };
        if (!Object.hasOwn(trash, id)) return { error: "Ce cadre n'est pas dans la corbeille." };
        const images = frameUseCounts().get(id) ?? 0;
        const { published, drafts } = holders();
        for (const h of [...published, ...drafts]) {
          const tree = h.read();
          const r = visitCustomFrames(tree, (x) => x === id);
          if (!r.changed) continue;
          h.write(tree);
          if (h.page !== null) touched.pages.push(h.page);
          if (h.project !== undefined) touched.projects.push(h.project);
        }
        const { [id]: _gone, ...rest } = trash;
        writeState(library.filter((e) => e.id !== id), rest);
        return { entry, images };
      })
      .immediate();
    if ("error" in outcome) return fail(outcome.error);
    const { entry, images } = outcome;
    const storage = getStorage();
    for (const file of new Set([entry.image.svg, entry.image.avif, entry.image.webp])) {
      // Relu après le retrait de l'entrée : un autre cadre (même fichier) ou un thème qui le cite le garde.
      if (!file || !file.startsWith("/media/kit/") || kitPathInUse(file)) continue;
      await storage.delete(file.slice("/media/".length)).catch((e) => console.error(`[cadres] suppression de ${file} impossible`, e));
    }
    return done({ name: entry.name, images, touched });
  });
}

/** Cadres à la corbeille depuis plus de `maxAgeMs` (0 = tous) : suppression définitive. */
export async function purgeTrashedFrames(maxAgeMs: number, now = Date.now()): Promise<{ purged: number; touched: FrameTouched }> {
  const touched: FrameTouched = { pages: [], projects: [] };
  let purged = 0;
  for (const [id, at] of Object.entries(readTrashRow())) {
    if (now - at < maxAgeMs) continue;
    const r = await purgeFrame(id);
    if (!r.ok) continue;
    purged++;
    touched.pages.push(...r.data.touched.pages);
    touched.projects.push(...r.data.touched.projects);
  }
  return { purged, touched };
}
