/**
 * Polices Google téléchargées UNE fois par le serveur et servies par le site
 * (`/fonts/<empreinte>.woff2`, src/app/fonts/[file]/route.ts) : le navigateur
 * des visiteurs ne contacte jamais Google (RGPD), la CSP ne change pas.
 *
 * - Famille : uniquement du catalogue embarqué (src/themes/google-fonts.json) ;
 *   hôtes fixes (fonts.googleapis.com pour la feuille, fonts.gstatic.com pour
 *   les fichiers), jamais une adresse venue du client ; redirections refusées.
 * - Sous-ensembles latin + latin-ext, woff2 seulement (signature contrôlée),
 *   un style (graisse × italique) à la fois : celui que l'artiste applique.
 * - Bornes : FONT_LIMITS (familles, styles, taille d'un fichier et du total).
 * - Fichiers dans le volume de données (<DATA_DIR>/fonts), nommés par leur
 *   empreinte ; liste dans le réglage `fontLibrary`.
 * - Délai de grâce : une police choisie dans l'éditeur n'est citée par aucun
 *   brouillon avant la prochaine sauvegarde automatique ; chaque installation
 *   (ou re-choix) la « loue » FONT_GRACE_MS (réglage `fontLeases`) et le
 *   ramasse-miettes ne la retire pas pendant ce délai. Passé le délai, une
 *   police toujours inutilisée redevient récupérable : pas d'impasse de quota.
 * Toute erreur réseau donne un message clair et rien n'est enregistré.
 */
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { eq } from "drizzle-orm";

import { googleFamily, nearestWeight } from "@/themes/google-fonts";

import { dataDir, getDb, getSqlite, schema } from "../db";
import { done, fail, type ActionResult } from "../edit/result";
import { parseJson } from "../json";
import { FONT_FILE, FONT_LIMITS, googleCssUrl, hasFace, libraryFiles, parseGoogleCss, readLibrary, SUBSETS, unusedFamilies, type Face, type FontLibrary } from "./faces";
import { fontUsage } from "./usage";

/** Navigateur récent : Google ne sert le woff2 qu'à un agent qui le comprend. */
const UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
const TIMEOUT_MS = 12_000;
/** Délai pendant lequel une police tout juste choisie échappe au ramasse-miettes. */
export const FONT_GRACE_MS = 30 * 60_000;

export function fontsDir(): string {
  return path.join(/* turbopackIgnore: true */ dataDir(), "fonts");
}

export function readFontLibrary(): FontLibrary {
  return readLibrary(parseJson(getDb().select().from(schema.settings).where(eq(schema.settings.key, "fontLibrary")).get()?.value));
}

function writeLibrary(lib: FontLibrary): void {
  const v = JSON.stringify(lib);
  getDb().insert(schema.settings).values({ key: "fontLibrary", value: v }).onConflictDoUpdate({ target: schema.settings.key, set: { value: v } }).run();
}

type Leases = Record<string, number>;

/** Baux : famille → date (ms) de la dernière installation ou du dernier choix dans l'éditeur. */
function readLeases(): Leases {
  const raw = parseJson(getDb().select().from(schema.settings).where(eq(schema.settings.key, "fontLeases")).get()?.value);
  const out: Leases = {};
  if (raw && typeof raw === "object") for (const [k, v] of Object.entries(raw)) if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  return out;
}

function writeLeases(leases: Leases): void {
  const v = JSON.stringify(leases);
  getDb().insert(schema.settings).values({ key: "fontLeases", value: v }).onConflictDoUpdate({ target: schema.settings.key, set: { value: v } }).run();
}

/**
 * Corbeille des polices (A4) : réglage `fontTrash`, famille → date (ms) de la mise à la corbeille. La bibliothèque `fontLibrary` ne
 * change pas de forme (un réglage d'avant se lit à l'identique : aucune famille à la corbeille) ; une police à la corbeille reste
 * dans la bibliothèque, donc continue d'être servie au site public et n'est jamais ramassée, mais n'est plus proposée au choix.
 */
export type FontTrash = Record<string, number>;

export function readFontTrash(): FontTrash {
  const raw = parseJson(getDb().select().from(schema.settings).where(eq(schema.settings.key, "fontTrash")).get()?.value);
  const out: FontTrash = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) for (const [k, v] of Object.entries(raw)) if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
  return out;
}

function writeFontTrash(trash: FontTrash): void {
  if (!Object.keys(trash).length) {
    getDb().delete(schema.settings).where(eq(schema.settings.key, "fontTrash")).run();
    return;
  }
  const v = JSON.stringify(trash);
  getDb().insert(schema.settings).values({ key: "fontTrash", value: v }).onConflictDoUpdate({ target: schema.settings.key, set: { value: v } }).run();
}

/** Nombre de polices à la corbeille (celles qui sont encore dans la bibliothèque). */
export function trashedFontCount(): number {
  const lib = readFontLibrary();
  return Object.keys(readFontTrash()).filter((f) => Object.hasOwn(lib, f)).length;
}

/** Polices proposées au choix (éditeur, thème) : la bibliothèque sans celles qui sont à la corbeille. */
export function activeFontLibrary(): FontLibrary {
  const trash = readFontTrash();
  return Object.fromEntries(Object.entries(readFontLibrary()).filter(([family]) => !Object.hasOwn(trash, family)));
}

/** Familles dont le bail court encore (un bail daté du futur n'est pas un bail : ignoré, donc oublié). */
function leasedFamilies(leases: Leases): string[] {
  const now = Date.now();
  return Object.keys(leases).filter((f) => {
    const age = now - leases[f];
    return age >= 0 && age < FONT_GRACE_MS;
  });
}

/** À appeler dans une transaction : (re)loue une famille et oublie les baux échus. */
function lease(family: string): void {
  const leases = readLeases();
  const live = Object.fromEntries(leasedFamilies(leases).map((f) => [f, leases[f]]));
  live[family] = Date.now();
  writeLeases(live);
  // Re-choisie dans l'éditeur : une police à la corbeille revient d'elle-même.
  const trash = readFontTrash();
  if (Object.hasOwn(trash, family)) {
    delete trash[family];
    writeFontTrash(trash);
  }
}

/** Lit au plus `max` octets d'une réponse (coupée au-delà : erreur). */
async function readCapped(res: Response, max: number): Promise<Buffer> {
  const declared = Number(res.headers.get("content-length") ?? "0");
  if (declared > max) throw new Error("fichier trop gros");
  const reader = res.body?.getReader();
  if (!reader) throw new Error("réponse vide");
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done: end, value } = await reader.read();
    if (end) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new Error("fichier trop gros");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

async function get(url: string, max: number, accept: string): Promise<Buffer> {
  const res = await fetch(url, { headers: { "user-agent": UA, accept }, redirect: "error", signal: AbortSignal.timeout(TIMEOUT_MS), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return readCapped(res, max);
}

const isWoff2 = (b: Buffer) => b.length > 48 && b.subarray(0, 4).toString("latin1") === "wOF2";

/** Range un fichier par son empreinte ; `created` : il n'existait pas (à retirer si l'installation échoue). */
async function store(bytes: Buffer, dir = fontsDir()): Promise<{ file: string; created: boolean }> {
  const file = `${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.woff2`;
  await mkdir(dir, { recursive: true });
  const target = path.join(/* turbopackIgnore: true */ dir, file);
  try {
    await stat(target);
    return { file, created: false };
  } catch {
    const tmp = `${target}.${process.pid}.tmp`;
    await writeFile(tmp, bytes);
    await rename(tmp, target);
    return { file, created: true };
  }
}

/**
 * Verrou du processus : installations, ramasse-miettes et suppressions de
 * polices passent l'une après l'autre (un fichier écrit par une installation
 * en cours n'est jamais pris pour un orphelin, deux installations ne
 * dépassent jamais ensemble les bornes). La bibliothèque elle-même s'écrit
 * dans une transaction IMMEDIATE (relue et revérifiée au moment d'écrire).
 * Le verrou est sur `globalThis` : Next charge ce module plusieurs fois (instrumentation du worker, routes), une variable de module
 * ne verrouillerait pas la purge du worker contre une installation lancée par une route.
 */
const LOCK_KEY = Symbol.for("pf.fontLock");
type LockHolder = { [LOCK_KEY]?: Promise<unknown> };
function withFontLock<T>(fn: () => Promise<T>): Promise<T> {
  const g = globalThis as LockHolder;
  const run = (g[LOCK_KEY] ?? Promise.resolve()).then(fn, fn);
  g[LOCK_KEY] = run.catch(() => {});
  return run;
}

/** Efface les fichiers donnés, sauf ceux que la bibliothèque cite encore (même empreinte partagée). Rien d'autre n'est touché. */
async function removeFiles(files: Iterable<string>, lib: FontLibrary): Promise<number> {
  const keep = libraryFiles(lib);
  let n = 0;
  for (const name of new Set(files)) {
    if (!FONT_FILE.test(name) || keep.has(name)) continue;
    await rm(path.join(/* turbopackIgnore: true */ fontsDir(), name), { force: true });
    n++;
  }
  return n;
}

/** Fichiers .woff2 du dossier que la bibliothèque ne cite plus : supprimés. */
async function removeOrphanFiles(lib: FontLibrary): Promise<number> {
  const keep = libraryFiles(lib);
  let names: string[] = [];
  try {
    names = await readdir(fontsDir());
  } catch {
    return 0;
  }
  let n = 0;
  for (const name of names) {
    if (!FONT_FILE.test(name) || keep.has(name)) continue;
    await rm(path.join(/* turbopackIgnore: true */ fontsDir(), name), { force: true });
    n++;
  }
  return n;
}

/** Retire de la bibliothèque les familles qu'aucun style n'utilise (hors `keep`), puis leurs fichiers. */
async function collectUnlocked(keep: string[] = []): Promise<{ removed: string[]; files: number; library: FontLibrary }> {
  const used = [...fontUsage().keys()];
  const sqlite = getSqlite();
  const { removed, library } = sqlite
    .transaction(() => {
      const lib = readFontLibrary();
      const leases = readLeases();
      const held = leasedFamilies(leases);
      const gone = unusedFamilies(lib, used, [...keep, ...held, ...Object.keys(readFontTrash())]);
      for (const f of gone) delete lib[f];
      if (gone.length) writeLibrary(lib);
      // Baux échus ou sans police : oubliés.
      const live = Object.fromEntries(held.filter((f) => Object.hasOwn(lib, f)).map((f) => [f, leases[f]]));
      if (Object.keys(live).length !== Object.keys(leases).length) writeLeases(live);
      return { removed: gone, library: lib };
    })
    .immediate();
  const files = await removeOrphanFiles(library);
  if (removed.length) console.log(`[fonts] polices inutilisées retirées : ${removed.join(", ")} (${files} fichier(s))`);
  return { removed, files, library };
}

/** Ramasse-miettes des polices (après une publication, ou à la demande). */
export function collectFonts(keep: string[] = []): Promise<{ removed: string[]; files: number; library: FontLibrary }> {
  return withFontLock(() => collectUnlocked(keep));
}

export type FontRow = { family: string; styles: number; bytes: number; uses: string[]; deletedAt?: number };

function rowsOf(lib: FontLibrary, trash: FontTrash, usage: Map<string, string[]>): FontRow[] {
  return Object.entries(lib).map(([family, faces]) => ({
    family,
    styles: new Set(faces.map((f) => `${f.weight}${f.italic ? "i" : ""}`)).size,
    bytes: faces.reduce((n, f) => n + f.bytes, 0),
    uses: usage.get(family) ?? [],
    ...(Object.hasOwn(trash, family) ? { deletedAt: trash[family] } : {}),
  }));
}

/** Écran « Polices téléchargées » : familles actives, poids, usages. `total` compte aussi la corbeille (leurs fichiers sont là). */
export function fontLibraryRows(): { rows: FontRow[]; total: number; limits: typeof FONT_LIMITS; trashed: number } {
  const all = rowsOf(readFontLibrary(), readFontTrash(), fontUsage());
  const rows = all.filter((r) => r.deletedAt === undefined);
  return { rows, total: all.reduce((n, r) => n + r.bytes, 0), limits: FONT_LIMITS, trashed: all.length - rows.length };
}

/** Polices à la corbeille (écran Corbeille), la plus récente d'abord. */
export function trashedFontRows(): FontRow[] {
  return rowsOf(readFontLibrary(), readFontTrash(), fontUsage())
    .filter((r) => r.deletedAt !== undefined)
    .sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
}

/** Met une police à la corbeille (restaurable). Refusée si un style l'utilise : elle serait encore en service. */
export function trashFont(familyIn: unknown): Promise<ActionResult<{ family: string }>> {
  return withFontLock(async () => {
    const family = typeof familyIn === "string" ? familyIn.slice(0, 80) : "";
    const uses = fontUsage().get(family) ?? [];
    if (uses.length) return fail(`« ${family} » est utilisée (${uses.slice(0, 3).join(", ")}) : retire-la de ces styles d'abord.`);
    const ok = getSqlite()
      .transaction(() => {
        if (!Object.hasOwn(readFontLibrary(), family)) return false;
        const trash = readFontTrash();
        if (!Object.hasOwn(trash, family)) {
          trash[family] = Date.now();
          writeFontTrash(trash);
        }
        return true;
      })
      .immediate();
    return ok ? done({ family }) : fail("Cette police n'est plus dans la bibliothèque.");
  });
}

/** Sort une police de la corbeille. */
export function restoreFont(familyIn: unknown): Promise<ActionResult<{ family: string }>> {
  return withFontLock(async () => {
    const family = typeof familyIn === "string" ? familyIn.slice(0, 80) : "";
    const ok = getSqlite()
      .transaction(() => {
        const trash = readFontTrash();
        if (!Object.hasOwn(trash, family) || !Object.hasOwn(readFontLibrary(), family)) return false;
        delete trash[family];
        writeFontTrash(trash);
        return true;
      })
      .immediate();
    return ok ? done({ family }) : fail("Cette police n'est pas dans la corbeille.");
  });
}

/**
 * Supprime pour de bon une police À LA CORBEILLE (fichiers compris) : refusée si elle n'y est pas, ou si un style l'utilise
 * (cas d'une police re-citée depuis sa mise à la corbeille : elle est alors encore en service, elle reste là).
 */
export function deleteFont(familyIn: unknown): Promise<ActionResult<{ library: FontLibrary }>> {
  return withFontLock(async () => {
    const family = typeof familyIn === "string" ? familyIn.slice(0, 80) : "";
    const uses = fontUsage().get(family) ?? [];
    if (uses.length) return fail(`« ${family} » est utilisée (${uses.slice(0, 3).join(", ")}) : retire-la de ces styles d'abord.`);
    const sqlite = getSqlite();
    let files: string[] = [];
    const outcome = sqlite
      .transaction((): { library: FontLibrary } | { error: string } => {
        const lib = readFontLibrary();
        if (!Object.hasOwn(lib, family)) return { error: "Cette police n'est plus dans la bibliothèque." };
        const trash = readFontTrash();
        if (!Object.hasOwn(trash, family)) return { error: "Cette police n'est pas dans la corbeille." };
        files = lib[family].map((f) => f.file);
        delete lib[family];
        delete trash[family];
        writeLibrary(lib);
        writeFontTrash(trash);
        return { library: lib };
      })
      .immediate();
    if ("error" in outcome) return fail(outcome.error);
    sqlite
      .transaction(() => {
        const { [family]: _gone, ...rest } = readLeases();
        writeLeases(rest);
      })
      .immediate();
    // Seulement les fichiers de la famille retirée : un fichier tout juste téléchargé par une installation (pas encore dans la bibliothèque) n'est jamais balayé.
    await removeFiles(files, outcome.library);
    return done({ library: outcome.library });
  });
}

/** Toutes les polices à la corbeille depuis plus de `maxAgeMs` (0 = toutes) : suppression définitive. Rend les familles retirées. */
export async function purgeTrashedFonts(maxAgeMs: number, now = Date.now()): Promise<{ purged: string[]; kept: string[] }> {
  const purged: string[] = [];
  const kept: string[] = [];
  const lib = readFontLibrary();
  const trash = readFontTrash();
  // Entrées fantômes (famille absente de la bibliothèque : retour arrière, ramasse-miettes, restauration) : nettoyées, jamais comptées.
  const ghosts = Object.keys(trash).filter((f) => !Object.hasOwn(lib, f));
  if (ghosts.length) {
    await withFontLock(async () => {
      getSqlite()
        .transaction(() => {
          const current = readFontTrash();
          const present = readFontLibrary();
          let changed = false;
          for (const f of Object.keys(current)) {
            if (Object.hasOwn(present, f)) continue;
            delete current[f];
            changed = true;
          }
          if (changed) writeFontTrash(current);
        })
        .immediate();
    });
  }
  for (const [family, at] of Object.entries(trash)) {
    if (!Object.hasOwn(lib, family) || now - at < maxAgeMs) continue;
    const r = await deleteFont(family);
    (r.ok ? purged : kept).push(family);
  }
  return { purged, kept };
}

/** Message quand la place est prise par des polices toutes utilisées. */
function fullMessage(what: string): string {
  const usage = fontUsage();
  const list = Object.keys(readFontLibrary())
    .map((f) => `${f} (${(usage.get(f) ?? []).slice(0, 2).join(", ")})`)
    .slice(0, 6)
    .join(" ; ");
  return `${what}, et toutes servent encore (ou viennent d'être choisies) : ${list}. Remplace une de ces polices dans tes styles (ou dans les brouillons), ou supprime définitivement celles de la Corbeille, puis réessaie ; la page Polices montre où chacune est utilisée.`;
}

export type InstallResult = { family: string; weight: number; italic: boolean; library: FontLibrary; installed: boolean };

/**
 * Télécharge un style d'une famille (s'il manque) : feuille css2, puis les
 * fichiers latin et latin-ext. Rien n'est enregistré si un fichier échoue.
 */
export function installGoogleFont(familyIn: unknown, weightIn: unknown, italicIn: unknown): Promise<ActionResult<InstallResult>> {
  return withFontLock(() => installUnlocked(familyIn, weightIn, italicIn));
}

async function installUnlocked(familyIn: unknown, weightIn: unknown, italicIn: unknown): Promise<ActionResult<InstallResult>> {
  const g = typeof familyIn === "string" ? googleFamily(familyIn) : undefined;
  if (!g) return fail("Police inconnue : choisis-la dans le catalogue.");
  const italic = italicIn === true && g.italics.length > 0;
  const weight = nearestWeight(g, typeof weightIn === "number" && Number.isFinite(weightIn) ? weightIn : 400, italic);
  let lib = readFontLibrary();
  if (hasFace(lib, g.family, weight, italic)) {
    // Re-choix d'une police déjà là : le bail repart (elle n'est pas encore dans un brouillon).
    getSqlite().transaction(() => lease(g.family)).immediate();
    return done({ family: g.family, weight, italic, library: activeFontLibrary(), installed: false });
  }
  // Quota : seules les polices utilisées comptent ; les autres sont retirées d'abord.
  if (!lib[g.family] && Object.keys(lib).length >= FONT_LIMITS.families) {
    lib = (await collectUnlocked([g.family])).library;
    if (Object.keys(lib).length >= FONT_LIMITS.families) return fail(fullMessage(`${FONT_LIMITS.families} polices téléchargées au plus`));
  }
  const styles = new Set((lib[g.family] ?? []).map((f) => `${f.weight}${f.italic ? "i" : ""}`));
  if (styles.size >= FONT_LIMITS.facesPerFamily) return fail(`${FONT_LIMITS.facesPerFamily} styles au plus par police.`);

  const created: string[] = [];
  const cleanup = () => Promise.all(created.map((f) => rm(path.join(/* turbopackIgnore: true */ fontsDir(), f), { force: true })));
  let faces: Face[];
  try {
    const css = (await get(googleCssUrl(g.family, weight, italic), FONT_LIMITS.cssBytes, "text/css,*/*;q=0.1")).toString("utf8");
    const wanted = parseGoogleCss(css).filter((f) => (SUBSETS as readonly string[]).includes(f.subset) && f.weight === weight && f.italic === italic);
    if (!wanted.some((f) => f.subset === "latin")) throw new Error("sous-ensemble latin absent");
    faces = [];
    for (const f of wanted) {
      const bytes = await get(f.url, FONT_LIMITS.fileBytes, "font/woff2,*/*;q=0.1");
      if (!isWoff2(bytes)) throw new Error("fichier woff2 invalide");
      const stored = await store(bytes);
      if (stored.created) created.push(stored.file);
      faces.push({ weight, italic, subset: f.subset as Face["subset"], file: stored.file, range: f.range, bytes: bytes.length });
    }
  } catch (error) {
    await cleanup();
    console.error(`[fonts] « ${g.family} » ${weight}${italic ? " italique" : ""} : ${(error as Error).message}`);
    return fail(`Impossible de télécharger « ${g.family} » (réseau ou Google Fonts indisponible). La police n'est pas appliquée : réessaie plus tard.`);
  }
  const added = faces.reduce((n, f) => n + f.bytes, 0);
  const size = (l: FontLibrary) => Object.values(l).flat().reduce((n, f) => n + f.bytes, 0);
  // Place pleine : polices inutilisées retirées, puis nouvelle vérification.
  if (size(readFontLibrary()) + added > FONT_LIMITS.totalBytes) await collectUnlocked([g.family]);
  // Écriture : relue et revérifiée dans la même transaction.
  const sqlite = getSqlite();
  const outcome = sqlite
    .transaction((): { library: FontLibrary } | { refused: string } => {
      const current = readFontLibrary();
      if (hasFace(current, g.family, weight, italic)) {
        lease(g.family);
        return { library: current };
      }
      if (!current[g.family] && Object.keys(current).length >= FONT_LIMITS.families) return { refused: "families" };
      if (size(current) + added > FONT_LIMITS.totalBytes) return { refused: "bytes" };
      current[g.family] = [...(current[g.family] ?? []), ...faces];
      writeLibrary(current);
      lease(g.family);
      return { library: current };
    })
    .immediate();
  if ("refused" in outcome) {
    await cleanup();
    return fail(fullMessage(outcome.refused === "families" ? `${FONT_LIMITS.families} polices téléchargées au plus` : "Place réservée aux polices pleine"));
  }
  return done({ family: g.family, weight, italic, library: activeFontLibrary(), installed: true });
}

/** Fichier d'une police téléchargée (nom contrôlé), ou null. */
export async function readFontFile(file: string): Promise<Buffer | null> {
  if (!FONT_FILE.test(file)) return null;
  try {
    return await readFile(path.join(/* turbopackIgnore: true */ fontsDir(), file));
  } catch {
    return null;
  }
}

/**
 * Aperçu d'une famille dans le menu des polices (admin) : sous-ensemble
 * minuscule limité aux lettres de son nom (`text=`), téléchargé par le
 * serveur et gardé en cache disque. null si indisponible.
 */
export async function previewFont(familyIn: string): Promise<Buffer | null> {
  const g = googleFamily(familyIn);
  if (!g) return null;
  const dir = path.join(/* turbopackIgnore: true */ fontsDir(), "preview");
  const key = createHash("sha256").update(g.family).digest("hex").slice(0, 16);
  const cachedFile = path.join(/* turbopackIgnore: true */ dir, `${key}.woff2`);
  try {
    return await readFile(cachedFile);
  } catch {}
  try {
    const weight = nearestWeight(g, 400, false);
    const css = (await get(googleCssUrl(g.family, weight, false, `${g.family}Aa`), FONT_LIMITS.cssBytes, "text/css,*/*;q=0.1")).toString("utf8");
    const face = parseGoogleCss(css)[0];
    if (!face) return null;
    const bytes = await get(face.url, 200_000, "font/woff2,*/*;q=0.1");
    if (!isWoff2(bytes)) return null;
    await mkdir(dir, { recursive: true });
    const tmp = `${cachedFile}.${process.pid}.tmp`;
    await writeFile(tmp, bytes);
    await rename(tmp, cachedFile);
    return bytes;
  } catch (error) {
    console.error(`[fonts] aperçu « ${g.family} » : ${(error as Error).message}`);
    return null;
  }
}
