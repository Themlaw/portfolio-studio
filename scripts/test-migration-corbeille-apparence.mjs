#!/usr/bin/env node
/**
 * Test anti-perte de la corbeille des cadres et des polices (A4, lot R8). AUCUNE migration SQL, et AUCUN changement de forme des
 * réglages existants : `frameLibrary` et `fontLibrary` gardent leur forme d'avant ; la corbeille vit dans deux réglages À PART
 * (`frameTrash` : id → date ; `fontTrash` : famille → date) qu'une version plus ancienne ignore. Le test vérifie donc :
 *  1. toutes les migrations s'appliquent sur une base vide puis se rejouent sans effet (schéma, lignes, journal), et des réglages et
 *     lignes au format d'AVANT y restent identiques (ce groupe ne teste aucune migration de ce lot : il n'y en a pas) ;
 *  2. lecture tolérante : un réglage d'avant se lit à l'identique ; un ancien champ `deletedAt` (première forme de la corbeille,
 *     base de dev) est converti sans perdre d'entrée ;
 *  3. RETOUR ARRIÈRE : le lecteur de `main` (instantané du schéma d'avant, copié ici) relit un état écrit par cette version avec TOUS
 *     les cadres, corbeille comprise, et la même feuille CSS ; une réécriture par `main` ne perd donc rien. Quand git est disponible,
 *     le lecteur est le VRAI `src/themes/frame-library.ts` de la v1.5.0, dernière version sans corbeille des cadres (`git show v1.5.0`), et la copie recopiée ici est comparée à lui ;
 *     une base au format de la première corbeille (champ `deletedAt`) est convertie une seule fois au démarrage (idempotent) ;
 *  4. un cadre à la corbeille garde sa règle CSS mais n'est plus proposé ; vrai réimport du même dessin (SVG réel) : il ressort de la
 *     corbeille sous son ancien nom, sans doublon ;
 *  5. cadre posé dans un bloc, un brouillon de page (`pages.draft`) et un brouillon de planche (`projects.draft_layout`) : compté,
 *     repassé à « Aucun » partout par la suppression définitive ;
 *  6. concurrence : import et suppression définitive simultanés (les deux ordres) ne laissent jamais une entrée sans fichier ;
 *  7. polices : à la corbeille, jamais ramassées ni supprimées si utilisées (version publiée du thème, versions enregistrées, planches
 *     comprises), suppression définitive qui n'efface que les fichiers de la famille, entrées fantômes de `fontTrash` nettoyées ;
 *     une installation ne renvoie jamais une police à la corbeille ;
 *  8. suppression définitive, « Vider la corbeille » et purge à 30 jours : un cadre encore posé sur une image n'est jamais retiré par
 *     la purge ni par « Vider » (il reste à la corbeille, compté « conservé ») ; les fichiers du kit ne sont jamais effacés.
 * Le dossier temporaire est supprimé à la fin.
 * Usage : node --import tsx scripts/test-migration-corbeille-apparence.mjs   (inclus dans npm test)
 */
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";

import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const ROOT = new URL("..", import.meta.url).pathname;
const TMP = mkdtempSync(path.join(process.env.TEST_TMP ?? tmpdir(), "pf-migration-apparence-"));
let passed = 0;
process.on("exit", () => rmSync(TMP, { recursive: true, force: true }));
const test = async (name, fn) => {
  await fn();
  passed++;
  console.log(`PASS  ${name}`);
};

/* ---- Réglages au format d'AVANT ---------------------------------------------------------------------------------------------- */
const hash = (n) => n.toString(16).padStart(16, "0");
const frame = (id, n, extra = {}) => ({
  id,
  name: `Cadre ${id}`,
  image: { avif: `/media/kit/${hash(n)}.avif`, webp: `/media/kit/${hash(n + 1)}.webp`, w: 300, h: 200 },
  slice: [30, 30, 30, 30],
  thickness: 14,
  detected: true,
  createdAt: 1_700_000_000 + n,
  ...extra,
});
const OLD_FRAMES = { frames: [frame("passe-partout", 16), frame("bois", 32), { ...frame("filet", 48), image: { svg: `/media/kit/${hash(48)}.svg`, w: 100, h: 100 }, detected: false, thickness: 2 }] };
const face = (file, weight = 400, italic = false, subset = "latin") => ({ weight, italic, subset, file, range: "U+0000-00FF", bytes: 1000 });
const OLD_FONTS = { Inter: [face(`${hash(1)}.woff2`), face(`${hash(2)}.woff2`, 700)], Caveat: [face(`${hash(3)}.woff2`)], Lora: [face(`${hash(4)}.woff2`)] };

/* ---- 1. Migrations : rejouées sans effet, réglages d'avant intacts ---------------------------------------------------------------- */
await test("migrations rejouées sans effet (aucune nouvelle migration dans ce lot) ; réglages et lignes d'avant intacts", () => {
  const file = path.join(TMP, "migrations.db");
  const sqlite = new Database(file);
  sqlite.pragma("journal_mode = WAL");
  const orm = drizzle(sqlite);
  migrate(orm, { migrationsFolder: path.join(ROOT, "drizzle") });
  const walCols = sqlite.prepare("pragma table_info(wallpapers)").all().map((c) => c.name);
  assert.ok(walCols.includes("deleted_at"), "wallpapers.deleted_at existe déjà (corbeille des papiers peints)");
  const settings = [
    ["frameLibrary", JSON.stringify(OLD_FRAMES)],
    ["fontLibrary", JSON.stringify(OLD_FONTS)],
    ["fontLeases", JSON.stringify({ Inter: 1_700_000_000_000 })],
  ];
  for (const [k, v] of settings) sqlite.prepare("insert into settings (key, value) values (?, ?)").run(k, v);
  sqlite.prepare("insert into media (key, original_name, mime, kind, size, status) values ('k1', 'a.png', 'image/png', 'image', 10, 'ready')").run();
  const mediaId = sqlite.prepare("select id from media").get().id;
  sqlite.prepare("insert into wallpapers (name, media_id, size, opacity) values ('Pois', ?, 300, 1)").run(mediaId);
  sqlite.prepare("insert into wallpapers (name, media_id, size, opacity, deleted_at) values ('Vieux', ?, 120, 0.5, 1700000000)").run(mediaId);
  const dump = () => ({
    schema: sqlite.prepare("select type, name, sql from sqlite_master where name not like 'sqlite_%' order by name").all(),
    tables: Object.fromEntries(
      sqlite
        .prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name <> '__drizzle_migrations' order by name")
        .all()
        .map(({ name }) => [name, sqlite.prepare(`select * from "${name}" order by rowid`).all()]),
    ),
    migrations: sqlite.prepare("select count(*) n from __drizzle_migrations").get().n,
  });
  const before = dump();
  migrate(orm, { migrationsFolder: path.join(ROOT, "drizzle") });
  assert.deepEqual(dump(), before, "second passage : schéma, lignes et journal inchangés");
  for (const [k, v] of settings) assert.equal(sqlite.prepare("select value from settings where key = ?").get(k).value, v, `réglage ${k} identique`);
  assert.equal(sqlite.prepare("select count(*) n from settings where key in ('fontTrash', 'frameTrash')").get().n, 0, "aucune corbeille inventée");
  sqlite.close();
});

/* ---- Base de l'application ---------------------------------------------------------------------------------------------------- */
const dir = mkdtempSync(path.join(TMP, "data-"));
process.env.DATA_DIR = dir;
const log = console.log;
console.log = () => {};
const { bootstrap } = await import("../src/lib/db/bootstrap.ts");
await bootstrap();
const { getDb, getSqlite, schema } = await import("../src/lib/db/index.ts");
const { eq } = await import("drizzle-orm");
const { getStorage } = await import("../src/lib/storage/index.ts");
const frames = await import("../src/lib/edit/frame-store.ts");
const fl = await import("../src/lib/fonts/library.ts");
const { collectFonts } = fl;
const { activeFrames, frameLibraryCss, readFrameLibrary, readFrameTrash, FRAME_LIBRARY_KEY, FRAME_TRASH_KEY } = await import("../src/themes/frame-library.ts");
// frames.ts importe « svgo/browser » (export ESM seul) : tsx le charge en CommonJS, on lui indique le fichier (comme test-cadres62).
const { registerHooks } = await import("node:module");
const svgoBrowser = new URL("../node_modules/svgo/dist/svgo.browser.js", import.meta.url).href;
registerHooks({ resolve: (spec, ctx, next) => (spec === "svgo/browser" ? { url: svgoBrowser, format: "module", shortCircuit: true } : next(spec, ctx)) });
const frameApi = await import("../src/lib/edit/frames.ts");
const { fontFaceCss, readLibrary } = await import("../src/lib/fonts/faces.ts");
const { purgeOne, emptyTrash, purgeTrash } = await import("../src/lib/edit/trash.ts");
const { getTrashSummary } = await import("../src/lib/admin.ts");
console.log = log;

const db = getDb();
const setSetting = (key, value) => db.insert(schema.settings).values({ key, value: JSON.stringify(value) }).onConflictDoUpdate({ target: schema.settings.key, set: { value: JSON.stringify(value) } }).run();
const getSetting = (key) => db.select().from(schema.settings).where(eq(schema.settings.key, key)).get()?.value;
const storage = getStorage();
const put = (key) => storage.put(key, Readable.from(Buffer.from(`fichier ${key}`)));
const hasKey = async (key) => Boolean(await storage.stat(key));
const fontsDir = path.join(dir, "fonts");
const putFont = (name) => {
  mkdirSync(fontsDir, { recursive: true });
  writeFileSync(path.join(fontsDir, name), "woff2-factice");
};
const DAY = 86_400_000;

/* ---- 2. Lecture tolérante --------------------------------------------------------------------------------------------------- */
await test("un réglage de cadres d'avant se lit à l'identique (aucune corbeille, tous actifs, même feuille CSS)", () => {
  const read = readFrameLibrary(OLD_FRAMES);
  assert.deepEqual(read, OLD_FRAMES.frames, "mêmes entrées, aucun champ ajouté");
  assert.deepEqual(readFrameTrash(undefined, OLD_FRAMES), {});
  assert.equal(activeFrames(read, {}).length, 3);
  assert.equal(frameLibraryCss(read), frameLibraryCss(OLD_FRAMES.frames), "feuille CSS inchangée");
});

await test("ancien champ deletedAt (première forme de la corbeille) : converti sans perdre d'entrée, rangé dans frameTrash à la première écriture", () => {
  const legacy = { frames: [{ ...OLD_FRAMES.frames[0], deletedAt: 1_800_000_000_000 }, OLD_FRAMES.frames[1], { ...OLD_FRAMES.frames[2], deletedAt: -5 }] };
  assert.deepEqual(readFrameLibrary(legacy).map((e) => e.id), ["passe-partout", "bois", "filet"], "toutes les entrées sont lues");
  assert.ok(readFrameLibrary(legacy).every((e) => !("deletedAt" in e)));
  assert.deepEqual(readFrameTrash(undefined, legacy), { "passe-partout": 1_800_000_000_000 }, "date illisible : cadre actif (jamais perdu)");
  assert.deepEqual(readFrameTrash({ bois: 5, fantome: 7 }, legacy), { "passe-partout": 1_800_000_000_000, bois: 5 }, "frameTrash complète, id inconnu écarté");
  setSetting(FRAME_LIBRARY_KEY, legacy);
  assert.deepEqual(Object.keys(frames.readTrashRow()), ["passe-partout"]);
  assert.equal(frameApi.renameFrame("bois", "Bois clair").ok, true, "une première écriture quelconque convertit");
  const stored = JSON.parse(getSetting(FRAME_LIBRARY_KEY));
  assert.ok(stored.frames.every((e) => !("deletedAt" in e)), "bibliothèque réécrite sans deletedAt");
  assert.equal(stored.frames.length, 3, "aucune entrée perdue");
  assert.deepEqual(JSON.parse(getSetting(FRAME_TRASH_KEY)), { "passe-partout": 1_800_000_000_000 });
});

await test("un réglage de polices d'avant se lit à l'identique ; sans fontTrash tout est actif", () => {
  setSetting("fontLibrary", OLD_FONTS);
  assert.deepEqual(readLibrary(JSON.parse(getSetting("fontLibrary"))), OLD_FONTS);
  assert.deepEqual(fl.readFontLibrary(), OLD_FONTS);
  assert.deepEqual(fl.readFontTrash(), {});
  assert.deepEqual(fl.activeFontLibrary(), OLD_FONTS);
  assert.equal(fl.fontLibraryRows().rows.length, 3);
  assert.equal(fl.fontLibraryRows().trashed, 0);
  assert.equal(fl.trashedFontCount(), 0);
});

/* ---- 3. Cadres -------------------------------------------------------------------------------------------------------------- */
/* ---- Retour arrière : le lecteur de main ------------------------------------------------------------------------------------ */
/** Instantané du schéma d'une entrée de cadre et du lecteur de `main` (v1.5.0), copiés tels quels : ils ne doivent JAMAIS suivre le code actuel. */
const { z } = await import("zod");
const kitPath = (ext) => z.string().regex(new RegExp(`^/media/kit/[0-9a-f]{16}\\.${ext}$`), "chemin de cadre invalide");
const side = z.number().int().min(1).max(2400);
const MainEntry = z.strictObject({
  id: z.string().min(1).max(80).regex(/^[a-z0-9-]+$/),
  name: z.string().trim().min(1).max(60),
  image: z.strictObject({ svg: kitPath("svg").optional(), avif: kitPath("avif").optional(), webp: kitPath("webp").optional(), w: z.number().int().min(3).max(4096), h: z.number().int().min(3).max(4096) }),
  slice: z.tuple([side, side, side, side]),
  thickness: z.number().min(2).max(80),
  detected: z.boolean(),
  createdAt: z.number().int().nonnegative(),
});
const mainReadCopy = (raw) => {
  const lib = z.strictObject({ frames: z.array(z.unknown()) }).safeParse(raw);
  if (!lib.success) return [];
  const seen = new Set();
  const out = [];
  for (const e of lib.data.frames) {
    const p = MainEntry.safeParse(e);
    if (!p.success || seen.has(p.data.id) || (!p.data.image.svg && !(p.data.image.avif && p.data.image.webp))) continue;
    seen.add(p.data.id);
    out.push(p.data);
  }
  return out;
};
/** Le vrai lecteur de `main` (git show), s'il est disponible ; sinon la copie ci-dessus. */
const loadMainReader = async () => {
  try {
    const { execFileSync } = await import("node:child_process");
    const src = execFileSync("git", ["show", "v1.5.0:src/themes/frame-library.ts"], { cwd: ROOT, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" });
    // Sous node_modules/.cache : `zod` se résout depuis là ; supprimé aussitôt chargé.
    const dirCache = path.join(ROOT, "node_modules", ".cache");
    mkdirSync(dirCache, { recursive: true });
    const file = path.join(dirCache, `pf-main-frame-library-${process.pid}.ts`);
    writeFileSync(file, src);
    try {
      return (await import(file)).readFrameLibrary;
    } finally {
      rmSync(file, { force: true });
    }
  } catch {
    return null;
  }
};
const realMainRead = await loadMainReader();
const mainRead = realMainRead ?? mainReadCopy;
console.log(realMainRead ? "(lecteur de la v1.5.0 : git show v1.5.0:src/themes/frame-library.ts)" : "(git indisponible : lecteur de main = copie du test)");

await test("le lecteur de main recopié ici est fidèle au vrai (git show main), quand git est disponible", () => {
  if (!realMainRead) return;
  const samples = [
    OLD_FRAMES,
    { frames: [{ ...OLD_FRAMES.frames[0], deletedAt: 5 }, OLD_FRAMES.frames[1]] },
    { frames: [OLD_FRAMES.frames[0], { ...OLD_FRAMES.frames[1], id: OLD_FRAMES.frames[0].id }, { ...OLD_FRAMES.frames[2], thickness: 500 }, 3, null] },
    { frames: [{ ...OLD_FRAMES.frames[0], image: { w: 100, h: 100 } }] },
    { frames: [], extra: 1 },
    null,
  ];
  for (const raw of samples) assert.deepEqual(mainReadCopy(raw), realMainRead(raw));
});

await test("RETOUR ARRIÈRE : le lecteur de main relit tous les cadres d'un état écrit ici (corbeille comprise), même CSS ; lecteur réel de main", () => {
  setSetting(FRAME_LIBRARY_KEY, OLD_FRAMES);
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
  assert.equal(frames.trashFrame("bois").ok, true);
  assert.equal(frameApi.renameFrame("filet", "Filet fin").ok, true);
  assert.equal(frameApi.setFrameThickness("passe-partout", 20).ok, true);
  const raw = JSON.parse(getSetting(FRAME_LIBRARY_KEY));
  const seen = mainRead(raw);
  assert.deepEqual(seen.map((e) => e.id), ["passe-partout", "bois", "filet"], "main voit les trois cadres, « bois » compris");
  assert.deepEqual(seen, readFrameLibrary(raw), "même lecture que la version actuelle");
  assert.equal(frameLibraryCss(seen), frameLibraryCss(frames.readLibraryRow()), "même feuille CSS : le cadre à la corbeille garde sa règle");
  assert.ok(raw.frames.every((e) => Object.keys(e).sort().join() === Object.keys(MainEntry.shape).sort().join()), "aucun champ nouveau dans les entrées");
  assert.ok(raw.frames.every((e) => !("deletedAt" in e)));
  // Le réglage de corbeille est ignoré par main : tout redevient actif, rien n'est perdu.
  assert.deepEqual(Object.keys(JSON.parse(getSetting(FRAME_TRASH_KEY))), ["bois"]);
  // Et l'état d'avant se lit à l'identique ici (sens inverse).
  setSetting(FRAME_LIBRARY_KEY, OLD_FRAMES);
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
  assert.deepEqual(frames.readLibraryRow(), mainRead(OLD_FRAMES));
  assert.deepEqual(frames.readTrashRow(), {});
});

/* ---- 4. Cadres : corbeille, vrai réimport ------------------------------------------------------------------------------------ */
const SVG = (color, n = 100) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}"><path fill="${color}" fill-rule="evenodd" d="M0 0h${n}v${n}H0z M12 12v${n - 24}h${n - 24}V12z"/></svg>`;
const importSvg = (svg, filename) => {
  const tmpPath = path.join(TMP, `${filename}-${Math.random().toString(16).slice(2)}.svg`);
  writeFileSync(tmpPath, svg);
  const buf = Buffer.from(svg);
  return frameApi.importFrame({ tmpPath, size: buf.length, head: new Uint8Array(buf.subarray(0, 64)), filename });
};
const hasFile = async (image) => Boolean(await storage.stat((image.svg ?? image.webp).slice("/media/".length)));

await test("cadre : corbeille (CSS gardé, plus proposé), restauration", async () => {
  setSetting(FRAME_LIBRARY_KEY, OLD_FRAMES);
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
  const before = frameLibraryCss(frames.readLibraryRow());
  const t = frames.trashFrame("bois");
  assert.equal(t.ok, true);
  const after = frames.readLibraryRow();
  assert.equal(after.length, 3, "toujours dans la bibliothèque");
  assert.deepEqual(after, OLD_FRAMES.frames, "entrées inchangées");
  assert.ok(frames.readTrashRow().bois > 0);
  assert.equal(frameLibraryCss(after), before, "règle CSS gardée : ce qui porte ce cadre continue de s'afficher");
  assert.deepEqual(activeFrames(after, frames.readTrashRow()).map((e) => e.id), ["passe-partout", "filet"], "plus proposé au choix");
  assert.equal(frames.trashFrame("bois").ok, false, "déjà à la corbeille");
  assert.equal(frames.restoreFrame("passe-partout").ok, false, "pas à la corbeille");
  assert.equal(frames.restoreFrame("bois").ok, true);
  assert.deepEqual(frames.readLibraryRow(), OLD_FRAMES.frames, "restauré : identique à l'original");
  assert.deepEqual(frames.readTrashRow(), {});
  assert.equal(getSetting(FRAME_TRASH_KEY), undefined, "plus de réglage vide");
});

await test("cadre : vrai réimport du même dessin (SVG) — sorti de la corbeille sous son ancien nom, sans doublon ; un autre dessin est ajouté", async () => {
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_LIBRARY_KEY)).run();
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
  const a = await importSvg(SVG("#112233"), "Bois sculpté");
  assert.equal(a.ok, true, a.ok ? "" : a.message);
  assert.equal(a.data.reused, false);
  const id = a.data.entry.id;
  assert.equal(frames.trashFrame(id).ok, true);
  const again = await importSvg(SVG("#112233"), "Autre nom");
  assert.equal(again.ok && again.data.reused, true, "même dessin : réutilisé");
  assert.equal(again.data.entry.name, "Bois sculpté", "ancien nom gardé");
  assert.deepEqual(frames.readTrashRow(), {}, "sorti de la corbeille");
  assert.equal(frames.readLibraryRow().length, 1, "aucun doublon");
  assert.equal((await importSvg(SVG("#112233"), "Encore")).data.reused, true, "déjà actif : réutilisé tel quel");
  const b = await importSvg(SVG("#445566", 120), "Bleu");
  assert.equal(b.ok && b.data.reused, false);
  assert.equal(frames.readLibraryRow().length, 2);
  assert.ok(await hasFile(a.data.entry.image) && (await hasFile(b.data.entry.image)));
});

await test("cadre : suppression définitive refusée hors corbeille ; garde les fichiers du kit, repasse les images à « Aucun », garde un fichier cité par un thème", async () => {
  setSetting(FRAME_LIBRARY_KEY, OLD_FRAMES);
  for (const e of OLD_FRAMES.frames) for (const f of Object.values(e.image)) if (typeof f === "string") await put(f.slice("/media/".length));
  // Une page publiée dont un bloc porte le cadre « bois », et un thème qui cite le webp de « filet »... (svg).
  const page = db.insert(schema.pages).values({ slug: "essai", title: { fr: "Essai", en: "Test" } }).returning().get();
  db.insert(schema.blocks).values({ pageId: page.id, type: "image", position: 0, props: JSON.stringify({ look: { frame: { kind: "custom", id: "bois" } } }) }).run();
  const r0 = await purgeOne("frame", "bois");
  assert.equal(r0.ok, false, "pas à la corbeille : refusée");
  assert.equal(frames.frameUseCounts().get("bois"), 1);
  frames.trashFrame("bois");
  frames.trashFrame("filet");
  getSqlite().prepare("insert into themes (id, name, data) values ('t', 'T', ?)").run(JSON.stringify({ kit: { frame: `/media/kit/${hash(48)}.svg` } }));
  const r1 = await purgeOne("frame", "bois");
  assert.equal(r1.ok, true);
  assert.deepEqual(r1.touched.pages, [page.id]);
  assert.equal(frames.readLibraryRow().some((e) => e.id === "bois"), false);
  assert.equal(await hasKey(`kit/${hash(32)}.avif`), true, "fichier AVIF gardé sur disque (comme main : jamais effacé, évite la course avec le kit)");
  assert.equal(await hasKey(`kit/${hash(33)}.webp`), true, "fichier WebP gardé sur disque");
  assert.deepEqual(JSON.parse(db.select().from(schema.blocks).where(eq(schema.blocks.pageId, page.id)).get().props), { look: { frame: { kind: "none" } } }, "l'image repasse à « Aucun »");
  const r2 = await purgeOne("frame", "filet");
  assert.equal(r2.ok, true);
  assert.equal(await hasKey(`kit/${hash(48)}.svg`), true, "fichier du kit : gardé");
  assert.equal(await hasKey(`kit/${hash(16)}.avif`), true, "cadre resté dans la bibliothèque : fichiers intacts");
  assert.equal((await purgeOne("frame", "bois")).ok, false, "déjà parti");
});

await test("cadre posé dans un bloc, un brouillon de page et un brouillon de planche : compté ; la suppression définitive repasse tout à « Aucun »", async () => {
  setSetting(FRAME_LIBRARY_KEY, OLD_FRAMES);
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
  for (const f of Object.values(OLD_FRAMES.frames[1].image)) if (typeof f === "string") await put(f.slice("/media/".length));
  const tag = (id) => ({ look: { frame: { kind: "custom", id } } });
  const page = db.insert(schema.pages).values({ slug: { fr: "brouillon", en: "draft" }, title: { fr: "Brouillon", en: "Draft" } }).returning().get();
  db.update(schema.pages).set({ draft: { blocks: [{ type: "image", props: tag("bois") }, { type: "image", props: tag("bois") }] }, draftRev: 1 }).where(eq(schema.pages.id, page.id)).run();
  const project = db.insert(schema.projects).values({ slug: "planche", title: { fr: "Planche", en: "Board" }, context: { fr: "", en: "" }, description: { fr: "", en: "" }, year: "2026", position: 0 }).returning().get();
  db.update(schema.projects).set({ draftLayout: [{ kind: "image", frame: { kind: "custom", id: "bois" } }], draftLayoutPageId: page.id }).where(eq(schema.projects.id, project.id)).run();
  assert.equal(frames.frameUseCounts().get("bois"), 3, "2 images du brouillon de page + 1 de la planche");
  frames.trashFrame("bois");
  const r = await purgeOne("frame", "bois");
  assert.equal(r.ok, true);
  assert.ok(r.touched.pages.includes(page.id) && r.touched.projects.includes(project.id));
  const p = db.select().from(schema.pages).where(eq(schema.pages.id, page.id)).get();
  assert.deepEqual(p.draft.blocks.map((b) => b.props.look.frame), [{ kind: "none" }, { kind: "none" }], "brouillon de page");
  assert.equal(p.draftRev, 3, "version de brouillon augmentée (une seule fois par écriture)");
  assert.deepEqual(db.select().from(schema.projects).where(eq(schema.projects.id, project.id)).get().draftLayout, [{ kind: "image", frame: { kind: "none" } }], "brouillon de planche");
  assert.equal(frames.frameUseCounts().get("bois"), undefined);
});

await test("concurrence : import et suppression définitive simultanés — jamais une entrée sans fichier (les deux ordres)", async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const check = async (label) => {
    for (const e of frames.readLibraryRow()) assert.equal(await hasFile(e.image), true, `${label} : « ${e.id} » a son fichier`);
  };
  // Effacement ralenti (disque lent) : l'import passe en plein milieu de la suppression, comme dans un vrai serveur chargé.
  const realDelete = storage.delete.bind(storage);
  storage.delete = async (key) => (await wait(80), realDelete(key));
  // Cas 1 : réimport du même dessin pendant la suppression définitive de sa copie à la corbeille.
  for (const delay of [0, 1, 5, 15, 40]) {
    db.delete(schema.settings).where(eq(schema.settings.key, FRAME_LIBRARY_KEY)).run();
    db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
    const a = await importSvg(SVG("#aa0000"), "Rouge");
    frames.trashFrame(a.data.entry.id);
    const [imp] = await Promise.all([importSvg(SVG("#aa0000"), "Rouge"), wait(delay).then(() => purgeOne("frame", a.data.entry.id))]);
    assert.equal(imp.ok, true);
    await check(`cas 1 (+${delay} ms)`);
    assert.equal(frames.readLibraryRow().length, 1, "une seule entrée au final");
    assert.deepEqual(Object.keys(frames.readTrashRow()).filter((id) => !frames.readLibraryRow().some((e) => e.id === id)), []);
  }
  // Cas 2 : import d'un AUTRE cadre pendant la suppression définitive d'un cadre à la corbeille.
  for (const delay of [0, 1, 5, 15, 40]) {
    db.delete(schema.settings).where(eq(schema.settings.key, FRAME_LIBRARY_KEY)).run();
    db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
    const a = await importSvg(SVG("#00aa00"), "Vert");
    frames.trashFrame(a.data.entry.id);
    const [imp] = await Promise.all([importSvg(SVG("#0000aa"), "Bleu"), wait(delay).then(() => purgeOne("frame", a.data.entry.id))]);
    assert.equal(imp.ok, true);
    await check(`cas 2 (+${delay} ms)`);
    assert.deepEqual(frames.readLibraryRow().map((e) => e.name), ["Bleu"], "le cadre supprimé ne ressuscite pas");
    assert.deepEqual(frames.readTrashRow(), {}, "rien à la corbeille");
  }
  storage.delete = realDelete;
});

/* ---- 4. Polices ------------------------------------------------------------------------------------------------------------- */
await test("police : corbeille (reste servie, jamais ramassée, plus proposée), restauration, re-choix", async () => {
  setSetting("fontLibrary", OLD_FONTS);
  for (const faces of Object.values(OLD_FONTS)) for (const f of faces) putFont(f.file);
  const css = fontFaceCss(fl.readFontLibrary());
  const t = await fl.trashFont("Caveat");
  assert.equal(t.ok, true);
  assert.ok(fl.readFontTrash().Caveat > 0);
  assert.deepEqual(fl.readFontLibrary(), OLD_FONTS, "fontLibrary inchangée");
  assert.equal(fontFaceCss(fl.readFontLibrary()), css, "feuille @font-face inchangée : toujours servie au site");
  assert.deepEqual(Object.keys(fl.activeFontLibrary()), ["Inter", "Lora"], "plus proposée à l'éditeur");
  assert.equal(fl.fontLibraryRows().trashed, 1);
  assert.deepEqual(fl.trashedFontRows().map((r) => r.family), ["Caveat"]);
  // Ramasse-miettes : Caveat et Lora sont inutilisées ; bail échu (aucun bail). Seule Lora peut partir.
  const gc = await collectFonts();
  assert.deepEqual(gc.removed.sort(), ["Inter", "Lora"], "inutilisées non ramassées : seulement celles qui ne sont PAS à la corbeille");
  assert.ok(Object.hasOwn(fl.readFontLibrary(), "Caveat"), "police à la corbeille encore dans la bibliothèque");
  assert.ok(existsSync(path.join(fontsDir, OLD_FONTS.Caveat[0].file)), "fichier gardé");
  assert.equal((await fl.restoreFont("Caveat")).ok, true);
  assert.deepEqual(fl.readFontTrash(), {});
  assert.equal(getSetting("fontTrash"), undefined, "plus de réglage vide");
  assert.equal((await fl.restoreFont("Caveat")).ok, false, "pas à la corbeille");
  assert.equal((await fl.trashFont("Absente")).ok, false);
  // Re-choisie dans l'éditeur (style déjà téléchargé : aucun réseau) : elle sort d'elle-même de la corbeille.
  setSetting("fontLibrary", OLD_FONTS);
  await fl.trashFont("Caveat");
  const again = await fl.installGoogleFont("Caveat", 400, false);
  assert.equal(again.ok && again.data.installed, false);
  assert.deepEqual(fl.readFontTrash(), {}, "re-choix : plus à la corbeille");
  // Une installation ne renvoie pas à l'éditeur les AUTRES polices à la corbeille (sinon elles réapparaîtraient dans la liste).
  await fl.trashFont("Lora");
  const other = await fl.installGoogleFont("Caveat", 400, false);
  assert.ok(other.ok);
  assert.deepEqual(Object.keys(other.data.library).sort(), ["Caveat", "Inter"], "« Lora » (à la corbeille) n'est pas renvoyée");
  assert.deepEqual(Object.keys(fl.readFontTrash()), ["Lora"], "toujours à la corbeille");
  assert.equal((await fl.restoreFont("Lora")).ok, true);
});

await test("police : suppression définitive refusée hors corbeille ; refusée si utilisée ; efface la famille et ses fichiers", async () => {
  setSetting("fontLibrary", OLD_FONTS);
  for (const faces of Object.values(OLD_FONTS)) for (const f of faces) putFont(f.file);
  assert.equal((await purgeOne("font", "Lora")).ok, false, "hors corbeille : refusée");
  // Inter utilisée par les styles du site : refus de la mise à la corbeille.
  setSetting("styles", { title: "g:Inter" });
  const used = await fl.trashFont("Inter");
  assert.equal(used.ok, false);
  assert.match(used.message, /utilisée/);
  db.delete(schema.settings).where(eq(schema.settings.key, "styles")).run();
  await fl.trashFont("Lora");
  // Re-citée depuis sa mise à la corbeille : la suppression définitive est refusée (encore en service).
  setSetting("styles", { title: "g:Lora" });
  assert.equal((await purgeOne("font", "Lora")).ok, false);
  assert.ok(Object.hasOwn(fl.readFontLibrary(), "Lora"));
  db.delete(schema.settings).where(eq(schema.settings.key, "styles")).run();
  const r = await purgeOne("font", "Lora");
  assert.equal(r.ok, true);
  assert.equal(Object.hasOwn(fl.readFontLibrary(), "Lora"), false);
  assert.deepEqual(fl.readFontTrash(), {});
  assert.equal(existsSync(path.join(fontsDir, OLD_FONTS.Lora[0].file)), false, "fichier effacé");
  assert.ok(existsSync(path.join(fontsDir, OLD_FONTS.Inter[0].file)), "les autres polices gardent leurs fichiers");
});

await test("police : utilisée seulement par la version publiée d'un thème, une version enregistrée ou une planche → ni corbeille ni suppression", async () => {
  setSetting("fontLibrary", OLD_FONTS);
  for (const faces of Object.values(OLD_FONTS)) for (const f of faces) putFont(f.file);
  db.delete(schema.settings).where(eq(schema.settings.key, "fontTrash")).run();
  const sqlite = getSqlite();
  sqlite.prepare("insert into themes (id, name, data, live_data) values ('t2', 'T2', ?, ?)").run(JSON.stringify({ font: "g:Caveat" }), JSON.stringify({ font: "g:Lora" }));
  const none = (family) => fl.fontLibraryRows().rows.find((r) => r.family === family);
  assert.match((await fl.trashFont("Lora")).message, /utilisée/, "version publiée du thème (live_data)");
  sqlite.prepare("update themes set live_data = null where id = 't2'").run();
  sqlite.prepare("insert into theme_versions (theme_id, n, data, source, summary) values ('t2', 1, ?, 'editor', 'v1')").run(JSON.stringify({ font: "g:Lora" }));
  assert.match((await fl.trashFont("Lora")).message, /utilisée/, "version enregistrée du thème");
  sqlite.prepare("delete from theme_versions").run();
  const pr = db.select().from(schema.projects).get();
  sqlite.prepare("update projects set layout = ? where id = ?").run(JSON.stringify([{ kind: "text", font: "g:Lora" }]), pr.id);
  assert.match((await fl.trashFont("Lora")).message, /utilisée/, "planche publiée");
  sqlite.prepare("update projects set layout = null, draft_layout = ? where id = ?").run(JSON.stringify([{ kind: "text", font: "g:Lora" }]), pr.id);
  assert.match((await fl.trashFont("Lora")).message, /utilisée/, "brouillon de planche");
  sqlite.prepare("update projects set draft_layout = null where id = ?").run(pr.id);
  // Mise à la corbeille faite, PUIS la version publiée cite la police : la suppression définitive est refusée, le fichier reste.
  assert.equal((await fl.trashFont("Lora")).ok, true);
  sqlite.prepare("update themes set live_data = ? where id = 't2'").run(JSON.stringify({ font: "g:Lora" }));
  assert.equal((await purgeOne("font", "Lora")).ok, false, "encore servie aux visiteurs");
  assert.ok(existsSync(path.join(fontsDir, OLD_FONTS.Lora[0].file)));
  sqlite.prepare("delete from themes where id = 't2'").run();
  assert.ok(none("Inter"));
  await fl.restoreFont("Lora");
});

await test("police : la suppression définitive n'efface que les fichiers de la famille (un fichier tout juste téléchargé, pas encore listé, survit)", async () => {
  setSetting("fontLibrary", OLD_FONTS);
  for (const faces of Object.values(OLD_FONTS)) for (const f of faces) putFont(f.file);
  const fresh = `${hash(999)}.woff2`;
  putFont(fresh); // fichier d'une installation en cours : écrit, bibliothèque pas encore mise à jour
  await fl.trashFont("Caveat");
  assert.equal((await fl.deleteFont("Caveat")).ok, true);
  assert.equal(existsSync(path.join(fontsDir, OLD_FONTS.Caveat[0].file)), false, "fichier de la famille effacé");
  assert.equal(existsSync(path.join(fontsDir, fresh)), true, "fichier d'une installation en cours non balayé");
  // Le verrou est unique pour tout le processus (module rechargé = même verrou).
  const key = Symbol.for("pf.fontLock");
  assert.ok(globalThis[key] instanceof Promise, "verrou sur globalThis");
  rmSync(path.join(fontsDir, fresh), { force: true });
});

await test("police : entrées fantômes de fontTrash (famille absente de la bibliothèque) nettoyées, jamais comptées ni gardées par la purge", async () => {
  setSetting("fontLibrary", OLD_FONTS);
  for (const faces of Object.values(OLD_FONTS)) for (const f of faces) putFont(f.file);
  setSetting("fontTrash", { Fantome: 1_000, Autre: 2_000, Caveat: 3_000 });
  assert.equal(fl.trashedFontCount(), 1, "résumé : seulement Caveat");
  const r = await fl.purgeTrashedFonts(0);
  assert.deepEqual(r, { purged: ["Caveat"], kept: [] }, "les fantômes ne sont ni purgés ni « gardées »");
  assert.equal(getSetting("fontTrash"), undefined, "réglage nettoyé");
  // Réinstallée depuis : elle ne revient pas « à la corbeille depuis plus de 30 jours ».
  setSetting("fontTrash", { Fantome: 1_000 });
  await fl.purgeTrashedFonts(30 * DAY);
  assert.equal(getSetting("fontTrash"), undefined);
});

/* ---- Cadre encore utilisé : la purge ne le retire jamais ; conversion unique au démarrage -------------------------------------- */
await test("purge à 30 jours et « Vider » : un cadre encore posé sur une image reste à la corbeille (conservé), un cadre libre part", async () => {
  setSetting(FRAME_LIBRARY_KEY, OLD_FRAMES);
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
  for (const e of OLD_FRAMES.frames) for (const f of Object.values(e.image)) if (typeof f === "string") await put(f.slice("/media/".length));
  const page = db.insert(schema.pages).values({ slug: { fr: "usage", en: "usage" }, title: { fr: "Usage", en: "Usage" } }).returning().get();
  const props = JSON.stringify({ look: { frame: { kind: "custom", id: "bois" } } });
  const blockId = db.insert(schema.blocks).values({ pageId: page.id, type: "image", position: 0, props }).returning().get().id;
  // « bois » à la corbeille depuis 40 jours, puis reposé sur une image (retour arrière puis nouvelle mise à jour, page restaurée…).
  setSetting(FRAME_TRASH_KEY, { bois: Date.now() - 40 * DAY, filet: Date.now() - 40 * DAY });
  const r = await frames.purgeTrashedFrames(30 * DAY);
  assert.equal(r.purged, 1, "« filet », libre, est supprimé");
  assert.equal(r.kept, 1, "« bois » est conservé");
  assert.deepEqual(r.touched, { pages: [], projects: [] });
  assert.deepEqual(frames.readLibraryRow().map((e) => e.id), ["passe-partout", "bois"]);
  assert.ok(frames.readTrashRow().bois, "« bois » reste à la corbeille");
  assert.equal(db.select().from(schema.blocks).where(eq(schema.blocks.id, blockId)).get().props, props, "le bloc publié garde son cadre");
  assert.equal(await hasKey(`kit/${hash(32)}.avif`), true, "fichier intact");
  // Même chose par la purge du worker complète et par « Vider la corbeille » (qui compte les cadres conservés).
  const job = await purgeTrash(Date.now() + 31 * DAY);
  assert.equal(job.frames, 0);
  assert.equal(db.select().from(schema.blocks).where(eq(schema.blocks.id, blockId)).get().props, props);
  const rep = await emptyTrash();
  assert.equal(rep.frames, 0);
  assert.equal(rep.kept >= 1, true, "« bois » compte parmi les éléments conservés");
  assert.equal(db.select().from(schema.blocks).where(eq(schema.blocks.id, blockId)).get().props, props);
  // L'image libère le cadre : la purge suivante le supprime.
  db.update(schema.blocks).set({ props: JSON.stringify({ look: { frame: { kind: "none" } } }) }).where(eq(schema.blocks.id, blockId)).run();
  assert.equal((await emptyTrash()).frames, 1);
  assert.deepEqual(frames.readLibraryRow().map((e) => e.id), ["passe-partout"]);
  db.delete(schema.blocks).where(eq(schema.blocks.id, blockId)).run();
  db.delete(schema.pages).where(eq(schema.pages.id, page.id)).run();
});

await test("conversion unique au démarrage : un champ deletedAt passe dans frameTrash, la bibliothèque reprend la forme d'avant (main la relit en entier), idempotent", () => {
  const at = 1_800_000_000_000;
  setSetting(FRAME_LIBRARY_KEY, { frames: [OLD_FRAMES.frames[0], { ...OLD_FRAMES.frames[1], deletedAt: at }, OLD_FRAMES.frames[2], { id: "invalide" }] });
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
  // Avant : main lirait « bois » comme invalide (schéma strict) et le perdrait à sa prochaine écriture.
  assert.deepEqual(mainRead(JSON.parse(getSetting(FRAME_LIBRARY_KEY))).map((e) => e.id), ["passe-partout", "filet"]);
  assert.equal(frames.convertFrameTrash(), 1);
  const raw = JSON.parse(getSetting(FRAME_LIBRARY_KEY));
  assert.deepEqual(mainRead(raw).map((e) => e.id), ["passe-partout", "bois", "filet"], "main relit les trois cadres");
  assert.ok(raw.frames.every((e) => !("deletedAt" in e)));
  assert.equal(raw.frames.length, 4, "même une entrée invalide n'est pas perdue à la conversion");
  assert.deepEqual(JSON.parse(getSetting(FRAME_TRASH_KEY)), { bois: at });
  assert.deepEqual(frames.readTrashRow(), { bois: at });
  const snapshot = [getSetting(FRAME_LIBRARY_KEY), getSetting(FRAME_TRASH_KEY)];
  assert.equal(frames.convertFrameTrash(), 0, "seconde passe : rien à faire");
  assert.deepEqual([getSetting(FRAME_LIBRARY_KEY), getSetting(FRAME_TRASH_KEY)], snapshot, "réglages identiques");
  // Sans réglage, ou au format d'avant : rien ne bouge.
  setSetting(FRAME_LIBRARY_KEY, OLD_FRAMES);
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_TRASH_KEY)).run();
  assert.equal(frames.convertFrameTrash(), 0);
  assert.deepEqual(JSON.parse(getSetting(FRAME_LIBRARY_KEY)), OLD_FRAMES);
  assert.equal(getSetting(FRAME_TRASH_KEY), undefined);
  db.delete(schema.settings).where(eq(schema.settings.key, FRAME_LIBRARY_KEY)).run();
  assert.equal(frames.convertFrameTrash(), 0);
});

/* ---- 5. Vider la corbeille, purge à 30 jours, résumé ------------------------------------------------------------------------- */
await test("« Vider la corbeille » et la purge à 30 jours : cadres et polices, résumé de la corbeille", async () => {
  setSetting(FRAME_LIBRARY_KEY, OLD_FRAMES);
  setSetting("fontLibrary", OLD_FONTS);
  for (const faces of Object.values(OLD_FONTS)) for (const f of faces) putFont(f.file);
  for (const e of OLD_FRAMES.frames) for (const f of Object.values(e.image)) if (typeof f === "string") await put(f.slice("/media/".length));
  frames.trashFrame("passe-partout");
  await fl.trashFont("Caveat");
  const sum = getTrashSummary();
  assert.equal(sum.frames, 1);
  assert.equal(sum.fonts, 1);
  assert.equal(sum.total, sum.pages + sum.projects + sum.media + sum.wallpapers + sum.frames + sum.fonts);
  // Pas encore 30 jours : la purge automatique n'y touche pas.
  const early = await purgeTrash();
  assert.equal(early.frames + early.fonts, 0);
  // 31 jours plus tard : partis.
  const later = await purgeTrash(Date.now() + 31 * DAY);
  assert.equal(later.frames, 1);
  assert.equal(later.fonts, 1);
  assert.deepEqual(frames.readLibraryRow().map((e) => e.id).sort(), ["bois", "filet"].sort());
  assert.equal(Object.hasOwn(fl.readFontLibrary(), "Caveat"), false);
  // Vider : tout ce qui est encore à la corbeille.
  frames.trashFrame("bois");
  await fl.trashFont("Lora");
  const rep = await emptyTrash();
  assert.equal(rep.frames, 1);
  assert.equal(rep.fonts, 1);
  assert.equal(rep.kept, 0);
  assert.deepEqual(frames.readLibraryRow().map((e) => e.id), ["filet"], "un cadre actif n'est jamais vidé");
  assert.deepEqual(Object.keys(fl.readFontLibrary()), ["Inter"], "une police active n'est jamais vidée");
  assert.equal(getTrashSummary().total, 0);
});

console.log(`\n${passed} groupes de tests passés.`);
