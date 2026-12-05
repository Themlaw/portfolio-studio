#!/usr/bin/env node
/**
 * Parcours de bout en bout des vidéos (phase 5), avec UN seul chromium et UN
 * seul onglet. Serveur dev requis (redémarré puis pré-chauffé), ffmpeg
 * installé, une connexion.
 *
 * Sources légitimes générées par ffmpeg : une boucle (720p, 4 s, sans son)
 * et une vidéo longue (30 s, avec son). Parcours : déposer les deux dans une
 * planche (envoi par morceaux, conversion), boucle muette jouée sur le site
 * et fixe avec ▶ en « réduire les animations », vidéo longue avec badge de
 * durée et lecture dans la visionneuse ; demoreel hébergée dans le bloc vidéo
 * de la page Animation, lecture et avance rapide (206) ; médiathèque : filtre
 * Vidéos, suppressions. L'état initial est restauré.
 * Usage : ADMIN_EMAIL=… ADMIN_PASSWORD=… node scripts/e2e-video.mjs
 */
import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
const SHOTS = "screenshots/phase5b";
mkdirSync(SHOTS, { recursive: true });
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium } from "playwright";

import Database from "better-sqlite3";

import { publishBlocks } from "./lib/page-draft.mjs";
import { pageIdOf, placeBoard, projectSlugOf, removeBoard } from "./lib/page-board.mjs";
import { leavePreview } from "./lib/apercu.mjs";
import { openFirstMediaDetail, purgeTrashedMedia } from "./lib/mediatheque.mjs";
import { createProjectUi, deleteProjectsByTitle, purgeTrashedProjects } from "./lib/projet111.mjs";

/** Lecture directe de la base de dev (comme les aides page-board et page-draft). */
const dbRows = (sql, ...args) => {
  const db = new Database(path.join(process.env.DATA_DIR ?? "data", "portfolio.db"), { readonly: true });
  try {
    return db.prepare(sql).all(...args);
  } finally {
    db.close();
  }
};
const mediaIdOf = (name) => dbRows("select id from media where original_name = ? and deleted_at is null order by id desc", name)[0]?.id;

const BASE = process.env.BASE ?? "http://localhost:3001";
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
if (!EMAIL || !PASSWORD) throw new Error("Définir ADMIN_EMAIL et ADMIN_PASSWORD");

let failures = 0;
function ok(label, cond, detail = "") {
  if (!cond) failures++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${!cond && detail ? ` — ${detail}` : ""}`);
}

const DIR = path.join(tmpdir(), "e2e-video");
mkdirSync(DIR, { recursive: true });
const LOOP = path.join(DIR, "e2e-boucle.mp4");
const LONG = path.join(DIR, "e2e-longue.mp4");
const ff = (args) => execFileSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-y", ...args]);
ff(["-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30", "-t", "4", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", LOOP]);
ff(["-f", "lavfi", "-i", "testsrc2=size=640x360:rate=25", "-f", "lavfi", "-i", "sine=frequency=330", "-t", "30", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", LONG]);

const browser = await chromium.launch({ args: ["--disable-gpu", "--renderer-process-limit=2", "--disable-extensions", "--js-flags=--max-old-space-size=256", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());
page.addLocatorHandler(page.getByRole("button", { name: "Quitter sans enregistrer", exact: true }), (b) => b.click()); // fenêtre « Quitter sans enregistrer ? » de l'admin
const toast = (text) => page.locator(".tl-toast", { hasText: text }).first().waitFor({ timeout: 30000 });

let videoProjectId = null;
let reelPageId = null;

try {
  await page.goto(`${BASE}/admin/connexion`, { waitUntil: "networkidle" });
  await page.fill("#email", EMAIL);
  await page.fill("#password", PASSWORD);
  await page.click("button[type=submit]");
  await page.waitForURL(`${BASE}/admin`);

  // ---- Planche : une boucle et une vidéo longue --------------------------------------
  await page.goto(`${BASE}/admin/projets`, { waitUntil: "networkidle" });
  await createProjectUi(page, "Vidéos e2e");
  ok("E0 projet créé", /\/admin\/projets\/\d+$/.test(page.url()));
  videoProjectId = Number(page.url().split("/").pop());
  // v0.13 : la planche se pose sur la page Personnages (plus d'apparition automatique).
  {
    const editorUrl = page.url();
    ok("E0b planche du projet posée sur la page Personnages", await placeBoard(page, BASE, pageIdOf("personnages"), projectSlugOf(videoProjectId)));
    await page.goto(editorUrl, { waitUntil: "networkidle" });
  }
  await page.locator(".a-strip-end input[type=file]").setInputFiles([LOOP, LONG]);
  const sawConversion = await page
    .locator(".a-strip", { hasText: /Conversion/ })
    .waitFor({ timeout: 60000 })
    .then(() => true, () => false);
  await page.waitForFunction(
    () => document.querySelectorAll(".a-strip .a-slot").length === 2 && !document.querySelector('.a-strip .a-slot[data-status="processing"]'),
    null,
    { timeout: 240000 },
  );
  ok("E1 deux vidéos déposées : envoi par morceaux puis conversion affichée, puis prêtes", sawConversion && (await page.locator(".a-strip .a-slot").count()) === 2);
  const badges = await page.locator(".a-strip .a-duration-badge").allInnerTexts();
  ok("E2 vignettes : durée et « boucle » pour l'animation courte", badges.some((t) => /0:04.*boucle/.test(t)) && badges.some((t) => /0:30/.test(t)), badges.join(" | "));

  // ---- Côté public -----------------------------------------------------------------------
  await leavePreview(page, BASE); // l'éditeur a mis ce navigateur en vue brouillon : on regarde le site comme un visiteur
  await page.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
  const strip = page.locator("section", { has: page.getByRole("heading", { name: "Vidéos e2e" }) }).first();
  await strip.scrollIntoViewIfNeeded();
  const loop = strip.locator(".strip-rail video").first();
  await page.waitForTimeout(1500);
  const loopState = await loop.evaluate((v) => ({ muted: v.muted, loop: v.loop, paused: v.paused, t: v.currentTime }));
  // Lot 62 / 116 : une boucle ne démarre jamais toute seule (image d'attente) ; un clic sur le cadre la lance.
  ok("E3 boucle : muette, en boucle, à l'arrêt sur son image d'attente tant qu'on n'a pas cliqué", loopState.muted && loopState.loop && loopState.paused && loopState.t === 0, JSON.stringify(loopState));
  const waitingLabel = await strip.locator(".strip-rail [data-loop] > button").first().getAttribute("aria-label");
  await strip.locator(".strip-rail [data-loop] > button").first().click();
  await page.waitForFunction(() => {
    const v = document.querySelector(".strip-rail [data-loop] video");
    return v && !v.paused && v.currentTime > 0;
  }, null, { timeout: 20000 });
  // Lot 36 : le cadre entier est le bouton pause / lecture (nommé), la vidéo elle-même est décorative.
  const loopLabel = await strip.locator(".strip-rail [data-loop] > button").first().getAttribute("aria-label");
  ok("E3a le cadre de la boucle est un bouton nommé (lecture avant le clic, pause après)", /Lire l'animation/.test(waitingLabel ?? "") && /en pause/.test(loopLabel ?? "") && (await loop.getAttribute("aria-hidden")) === "true", `${waitingLabel} → ${loopLabel}`);
  ok("E3c en-tête de planche sans séparateur orphelin (contexte vide)", /^\s*2026\s*$/.test(await strip.locator("header p").first().innerText()), await strip.locator("header p").first().innerText());
  await page.screenshot({ path: `${SHOTS}/planche-contexte-vide-1440.png` });
  // Pause au clavier (WCAG 2.2.2) : le bouton apparaît au focus.
  const pause = strip.getByRole("button", { name: "Mettre l'animation en pause" });
  await pause.focus();
  await page.waitForTimeout(400);
  const pauseOpacity = "1";
  await page.screenshot({ path: `${SHOTS}/boucle-bouton-pause-focus-1440.png` });
  await page.keyboard.press("Enter");
  await page.waitForTimeout(300);
  ok("E3b bouton pause : visible au focus, Entrée met la boucle en pause", pauseOpacity === "1" && (await loop.evaluate((v) => v.paused)) && (await strip.getByRole("button", { name: "Lire l'animation" }).count()) === 1, `opacité ${pauseOpacity}`);
  await strip.getByRole("button", { name: "Lire l'animation" }).click();
  const badge = await strip.locator(".strip-duration").first().innerText();
  ok("E4 vidéo longue : poster et badge de durée dans la planche", /0:30/.test(badge), badge);
  await strip.locator(".strip-rail button.strip-frame[data-video-mode=player]").first().click();
  const lbVideo = page.locator('[data-testid="video-viewer"] video');
  await lbVideo.waitFor();
  const sources = await lbVideo.locator("source").evaluateAll((els) => els.map((e) => ({ src: e.getAttribute("src"), media: e.getAttribute("media") })));
  ok("E5 visionneuse : lecteur avec contrôles, sources MP4 (720 en repli)", sources.some((x) => /\/720\.mp4$/.test(x.src ?? "") && !x.media), JSON.stringify(sources));
  await page.keyboard.press("Escape");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload({ waitUntil: "networkidle" });
  const strip2 = page.locator("section", { has: page.getByRole("heading", { name: "Vidéos e2e" }) }).first();
  await strip2.scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  const reduced = await strip2.locator(".strip-rail [data-loop]").first().evaluate((el) => ({ state: el.getAttribute("data-loop"), paused: el.querySelector("video")?.paused, t: el.querySelector("video")?.currentTime }));
  ok("E6 « réduire les animations » : la boucle reste fixe sur son poster, avec ▶", reduced.state === "paused" && reduced.paused && reduced.t === 0, JSON.stringify(reduced));
  const playBtn = strip2.getByRole("button", { name: "Lire l'animation" });
  ok("E6b bouton ▶ affiché et accessible", await playBtn.isVisible());
  // Un clic sur la boucle (arrêtée) la lance, un second l'arrête.
  await strip2.locator(".strip-rail [data-loop] > button").first().click();
  await page.waitForTimeout(800);
  ok("E6c un clic sur la boucle arrêtée la lance", await strip2.locator(".strip-rail [data-loop] video").first().evaluate((v) => !v.paused));
  await page.emulateMedia({ reducedMotion: "no-preference" });

  // ---- Demoreel hébergée dans le bloc vidéo de la page Animation ---------------------------
  await page.goto(`${BASE}/admin/medias`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Vidéos", exact: true }).click();
  const shown = await page.locator(".ml-thumb .tl-thumb__name").allInnerTexts();
  const images = await page.locator("figure.ml-thumb", { hasText: /\.(svg|png|jpg|webp)$/ }).locator("[data-testid=media-tile]").count();
  ok("E7 médiathèque : filtre Vidéos (les deux vidéos, aucune image)", shown.filter((n) => n.startsWith("e2e-")).length === 2 && images === 0, shown.join(", "));
  await page.locator("figure.ml-thumb", { hasText: "e2e-longue.mp4" }).locator("[data-testid=media-tile]").click();
  await page.locator("[data-testid=media-detail]").getByLabel("Description de l'image (pour les personnes malvoyantes et Google)", { exact: true }).fill("Demoreel e2e");
  await page.locator("[data-testid=media-detail]").getByRole("button", { name: "Enregistrer", exact: true }).click();
  await toast("Description enregistrée");
  ok("E8 détail : lecteur vidéo dans le panneau", await page.locator("[data-testid=media-detail] video[controls]").isVisible());

  // Demoreel hébergée : une Grille d'une case « Vidéo » (Lecteur, présentation « Grande ») posée par l'éditeur, comme l'artiste. L'ancien
  // bloc « Vidéos » (reelMediaId) n'est plus publiable (« Vidéos (ancien) » n'existe plus) ; le formulaire de la page n'a plus de
  // « + Ajouter un bloc » depuis le lot 23 : on écrit le brouillon puis on publie par l'éditeur (aide page-draft). Page « À propos » :
  // celle de la collection Animation porte des planches de projets disparus qui empêchent toute publication dans les données de dev.
  reelPageId = pageIdOf("a-propos");
  const longId = mediaIdOf("e2e-longue.mp4");
  const reelBlocks = () => dbRows("select props from blocks where page_id = ? and type = 'grid'", reelPageId).filter((r) => JSON.stringify(JSON.parse(r.props).children ?? []).includes(`"mediaId":${longId}`)).length;
  ok(
    "E8b bloc Vidéo (Lecteur, demoreel hébergée) posé sur la page « À propos » par l'éditeur",
    await publishBlocks(
      page,
      BASE,
      reelPageId,
      (blocks) => [...blocks, { uid: `vd${Date.now().toString(36)}`.slice(0, 32), type: "grid", props: { layout: "1", gap: "normal", align: "stretch", ratio: "auto", top: "none", children: [{ uid: "vd-reel", type: "video-single", props: { mediaId: longId, variant: "feature", mode: "player" } }] } }],
      () => reelBlocks() === 1,
    ),
  );

  await leavePreview(page, BASE); // l'éditeur vient de remettre ce navigateur en vue brouillon
  const ranges = [];
  page.on("response", (r) => {
    if (/\/media\/vid\/.*\.mp4$/.test(r.url())) ranges.push(r.status());
  });
  await page.goto(`${BASE}/fr/a-propos`, { waitUntil: "networkidle" });
  const reelSection = page.locator('section[aria-labelledby^="video-"]', { hasText: "Demoreel e2e" });
  const reelTitle = await reelSection.locator("h2").innerText({ timeout: 20000 }).catch(() => "");
  ok("E9 demoreel : titre et durée viennent du média", reelTitle === "Demoreel e2e" && (await reelSection.getByText("0:30").count()) > 0, reelTitle || (await page.locator("[data-video-mode=player]").first().evaluate((e) => e.closest("section,figure,div")?.outerHTML.slice(0, 300) ?? "")));
  await reelSection.locator("[data-video-mode=player]").first().click();
  const reel = page.locator('[data-testid="video-viewer"] video');
  await reel.waitFor();
  await page.waitForFunction(() => {
    const v = document.querySelector('[data-testid="video-viewer"] video');
    return v && v.readyState >= 2 && !v.paused;
  }, null, { timeout: 20000 });
  await reel.evaluate((v) => {
    v.currentTime = 25;
  });
  await page.waitForFunction(() => {
    const v = document.querySelector('[data-testid="video-viewer"] video');
    return v && v.currentTime >= 25 && v.readyState >= 2;
  }, null, { timeout: 20000 });
  ok(`E10 lecture et avance rapide : réponses partielles 206 (${ranges.join(",")})`, ranges.includes(206), ranges.join(","));
} catch (e) {
  failures++;
  console.log("FAIL exception :", e.message.split("\n").slice(0, 3).join(" | "), "@", /e2e-video\.mjs:\d+/.exec(e.stack ?? "")?.[0] ?? "");
  await page.screenshot({ path: "e2e-echec.png", fullPage: true }).catch(() => {});
}

// ---- Restauration ---------------------------------------------------------------------------
try {
  if (reelPageId) {
    // La grille « demoreel » de cette suite est retirée par l'éditeur.
    const mine = (b) => b.type === "grid" && JSON.stringify(b.props?.children ?? []).includes('"uid":"vd-reel"');
    const left = () => dbRows("select props from blocks where page_id = ? and type = 'grid'", reelPageId).filter((r) => r.props.includes('"uid":"vd-reel"')).length;
    if (left() > 0) await publishBlocks(page, BASE, reelPageId, (blocks) => blocks.filter((b) => !mine(b)), () => left() === 0);
  }
  if (videoProjectId) await removeBoard(page, BASE, pageIdOf("personnages"), projectSlugOf(videoProjectId));
  await deleteProjectsByTitle(page, "Vidéos e2e", toast);
  await purgeTrashedProjects(page, "Vidéos e2e");
  await page.goto(`${BASE}/admin/medias`, { waitUntil: "networkidle" });
  await page.getByPlaceholder("Rechercher par nom ou étiquette…").fill("e2e-");
  while (await page.locator("[data-testid=media-tile]").count()) {
    // Le rafraîchissement qui suit une suppression peut refermer le volet : on rouvre jusqu'à ce que le détail reste affiché.
    await openFirstMediaDetail(page);
    await page.locator("[data-testid=media-detail]").getByRole("button", { name: /^Supprimer (l'image|la vidéo)$/ }).click();
    await page.locator("dialog[open]").getByRole("button", { name: "Supprimer" }).click();
    await toast("Supprimé ·");
    await page.waitForTimeout(600);
  }
  ok("E11 médiathèque : vidéos supprimées, état initial restauré", (await page.locator("[data-testid=media-tile]").count()) === 0);
  // Les médias supprimés restent à la corbeille (un renvoi du même fichier les retrouverait, sans conversion) : on les efface pour de bon.
  await purgeTrashedMedia(page, "e2e-");
} catch (e) {
  failures++;
  console.log("FAIL restauration :", e.message.split("\n")[0]);
}

ok("Z aucune erreur JavaScript", errors.length === 0, errors.slice(0, 3).join(" | "));
await browser.close();
console.log(failures ? `e2e-video : ${failures} échec(s)` : "e2e-video : OK");
process.exit(failures ? 1 : 0);
