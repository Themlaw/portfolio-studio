#!/usr/bin/env node
/**
 * Test anti-perte de la corbeille des cadres et des polices (A4, lot R8). AUCUNE migration SQL : les cadres vivent dans le réglage
 * JSON `frameLibrary` (champ `deletedAt` optionnel par entrée) et les polices dans `fontLibrary` (inchangé) + un réglage
 * `fontTrash` (famille → date). Le test vérifie donc :
 *  1. toutes les migrations s'appliquent sur une base vide puis se rejouent sans effet, et un réglage au format d'AVANT
 *     (frameLibrary sans deletedAt, fontLibrary sans fontTrash, lignes de `wallpapers` existantes) y reste identique ;
 *  2. lecture tolérante : un réglage d'avant se lit à l'identique (mêmes entrées, même feuille CSS, tout « actif ») ;
 *  3. un cadre à la corbeille garde sa règle CSS (ce qui le porte continue de s'afficher) mais n'est plus proposé au choix ;
 *  4. une police à la corbeille reste dans `fontLibrary` (donc servie au site), n'est jamais ramassée (`collectFonts`, délai de
 *     grâce échu), n'est plus proposée à l'éditeur ; restaurée ou re-choisie elle revient ;
 *  5. suppression définitive : refusée hors corbeille, efface la police ou le cadre ET ses fichiers (sauf fichier cité par un
 *     thème), les images qui portaient le cadre repassent à « Aucun » ; « Vider la corbeille » et la purge à 30 jours idem.
 * Usage : node --import tsx scripts/test-migration-corbeille-apparence.mjs   (inclus dans npm test)
 */
import assert from "node:assert/strict";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";

import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const ROOT = new URL("..", import.meta.url).pathname;
const TMP = mkdtempSync(path.join(process.env.TEST_TMP ?? tmpdir(), "pf-migration-apparence-"));
let passed = 0;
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
await test("migrations : base vide → toutes appliquées ; réglages d'avant et lignes existantes intacts ; second passage sans effet", () => {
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
  assert.equal(sqlite.prepare("select count(*) n from settings where key in ('fontTrash')").get().n, 0, "aucune corbeille de polices inventée");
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
const { activeFrames, frameLibraryCss, readFrameLibrary, FRAME_LIBRARY_KEY } = await import("../src/themes/frame-library.ts");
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
await test("un réglage de cadres d'avant se lit à l'identique (sans deletedAt, tous actifs, même feuille CSS)", () => {
  const read = readFrameLibrary(OLD_FRAMES);
  assert.deepEqual(read, OLD_FRAMES.frames, "mêmes entrées, aucun champ ajouté");
  assert.ok(read.every((e) => !("deletedAt" in e)));
  assert.equal(activeFrames(read).length, 3);
  assert.equal(frameLibraryCss(read), frameLibraryCss(OLD_FRAMES.frames), "feuille CSS inchangée");
  assert.deepEqual(readFrameLibrary({ frames: [{ ...OLD_FRAMES.frames[0], deletedAt: -5 }, OLD_FRAMES.frames[1]] }).map((e) => e.id), ["bois"], "date illisible : entrée ignorée, comme toute entrée invalide");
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
await test("cadre : corbeille (CSS gardé, plus proposé), restauration, doublon réimporté", async () => {
  setSetting(FRAME_LIBRARY_KEY, OLD_FRAMES);
  const before = frameLibraryCss(frames.readLibraryRow());
  const t = frames.trashFrame("bois");
  assert.equal(t.ok, true);
  const after = frames.readLibraryRow();
  assert.equal(after.length, 3, "toujours dans la bibliothèque");
  assert.ok(after.find((e) => e.id === "bois").deletedAt > 0);
  assert.equal(frameLibraryCss(after), before, "règle CSS gardée : ce qui porte ce cadre continue de s'afficher");
  assert.deepEqual(activeFrames(after).map((e) => e.id), ["passe-partout", "filet"], "plus proposé au choix");
  assert.equal(frames.trashFrame("bois").ok, false, "déjà à la corbeille");
  assert.equal(frames.restoreFrame("passe-partout").ok, false, "pas à la corbeille");
  assert.equal(frames.restoreFrame("bois").ok, true);
  assert.deepEqual(frames.readLibraryRow(), OLD_FRAMES.frames, "restauré : identique à l'original (champ retiré)");
});

await test("cadre : suppression définitive refusée hors corbeille ; efface fichiers, repasse les images à « Aucun », garde un fichier cité par un thème", async () => {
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
  assert.equal(await hasKey(`kit/${hash(32)}.avif`), false, "fichier AVIF effacé");
  assert.equal(await hasKey(`kit/${hash(33)}.webp`), false, "fichier WebP effacé");
  assert.deepEqual(JSON.parse(db.select().from(schema.blocks).where(eq(schema.blocks.pageId, page.id)).get().props), { look: { frame: { kind: "none" } } }, "l'image repasse à « Aucun »");
  const r2 = await purgeOne("frame", "filet");
  assert.equal(r2.ok, true);
  assert.equal(await hasKey(`kit/${hash(48)}.svg`), true, "fichier encore cité par un thème : gardé");
  assert.equal(await hasKey(`kit/${hash(16)}.avif`), true, "cadre resté dans la bibliothèque : fichiers intacts");
  assert.equal((await purgeOne("frame", "bois")).ok, false, "déjà parti");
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
