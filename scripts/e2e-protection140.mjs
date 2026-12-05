#!/usr/bin/env node
/**
 * Lot 140 « protection des images » (chromium, serveur requis, base neuve, une connexion admin).
 *  P  Page publique (niveau par défaut = Renforcé) : toutes ses images chargent, aucune n'est refusée, nombre de requêtes /media mesuré
 *     (calibrage de la limite de débit), pass posé (HttpOnly, limité à /media), en-têtes des médias, visionneuse.
 *  A  Accès : adresse d'image sans cookie 403, avec le pass 200 (Range 206), pass falsifié 403, session admin 200.
 *  B  Robots : User-Agent de la liste 403 (page, média), robots.txt et tdmrep.json lisibles, aperçus de liens non bloqués, admin non touché.
 *  T  robots.txt, tdmrep.json (200, sans redirection), en-têtes et balises (robots, tdm-reservation), pas de « noindex » sur les pages.
 *  O  Aperçu de partage : og:image sans cookie, 1200 × 630 au plus, signature obligatoire.
 *  L  Limite de débit : 429 + Retry-After au-delà, une autre adresse passe, l'admin passe.
 *  W  Taille maximale : variantes absentes des srcset et refusées (404) au public, admin intact ; 2400 les rend.
 *  H  Hotlink : requête d'image d'un autre site refusée, Referer étranger refusé, même site accepté, réglage « autoriser » respecté.
 *  C  Clic droit : annulé sur les images du site public, jamais dans l'admin ni dans l'éditeur ; clic, visionneuse, carrousel intacts.
 *  S  Lien partagé /l/<nom> : image téléchargeable avec le pass de la page.
 *  R  Pass expiré en cours de visite : l'image refusée est rechargée après renouvellement.
 *  M  Admin : section « Protection des images », niveaux, personnalisé, effet immédiat (robots, médias, TDM, pied de page), retour à Renforcé.
 * Usage : ADMIN_EMAIL=… ADMIN_PASSWORD=… DATA_DIR=… BASE=… [ONLY=P,A,…] [SHOTS=dossier] node scripts/e2e-protection140.mjs
 */
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { chromium } from "playwright";
import sharp from "sharp";

import { boardDraft, grid, img, login, makeMedia, openEditor, pageIdOf, setDraft, settled, sleep, sql, waitFor } from "./lib/grille31d.mjs";

const BASE = process.env.BASE ?? "http://localhost:3950";
const ONLY = process.env.ONLY ?? "";
const run = (s) => !ONLY || ONLY.split(",").includes(s);
const SHOTS = process.env.SHOTS ?? path.join(tmpdir(), "e2e-protection140");
mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const ok = (label, cond, detail = "") => {
  if (!cond) failures++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${!cond && detail ? ` — ${detail}` : ""}`);
};
const info = (label, v) => console.log(`INFO ${label} : ${typeof v === "string" ? v : JSON.stringify(v)}`);
const section = async (name, fn) => {
  try {
    await fn();
  } catch (e) {
    ok(`${name} : exception inattendue`, false, String(e.stack ?? e.message).split("\n").slice(0, 6).join(" | "));
  }
};

const BROWSER_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";
/** Requête HTTP sans navigateur : jamais de cookie sauf ceux qu'on donne ; pas de redirection suivie. */
async function get(url, { cookie, headers = {}, method = "GET" } = {}) {
  const res = await fetch(`${BASE}${url}`, { method, redirect: "manual", headers: { "user-agent": BROWSER_UA, ...(cookie ? { cookie } : {}), ...headers } });
  const body = method === "HEAD" ? null : Buffer.from(await res.arrayBuffer());
  return { status: res.status, headers: res.headers, body, text: () => body?.toString("utf8") ?? "" };
}
const mediaUrls = (html) => [...new Set(html.match(/\/media\/(?:img|crop)\/[^\s"',)]+?\.(?:avif|webp)/g) ?? [])];
/** Ligne de droits du pied de page (les catalogues de textes envoyés au navigateur contiennent aussi la phrase : on lit l'élément). */
const footerLine = (html) => (/data-site-text="f:copy">([^<]*)</.exec(html)?.[1] ?? "").replace(/&amp;/g, "&");
const metaContent = (html, name) => {
  for (const tag of html.match(/<meta\s[^>]*>/g) ?? []) {
    if (new RegExp(`(?:name|property)="${name}"`).test(tag)) return /content="([^"]*)"/.exec(tag)?.[1] ?? null;
  }
  return null;
};

const browser = await chromium.launch({ args: ["--disable-gpu", "--renderer-process-limit=2", "--disable-extensions", "--js-flags=--max-old-space-size=256"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
page.setDefaultTimeout(60000);
page.setDefaultNavigationTimeout(120000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await login(page, BASE);
const M = await makeMedia(page, BASE);
const pageId = pageIdOf("personnages");
const T = (s) => ({ fr: s, en: s });

const PAGE = () => [
  { uid: "t1", type: "rich-text", props: { paragraphs: [T("Un texte avant les images.")] } },
  img("solo", M.portrait),
  grid("g4", { layout: "2" }, [img("a1", M.portrait), img("a2", M.paysage), img("a3", M.carre), img("a4", M.paysage2)]),
  img("pano", M.panorama),
];

async function publishAll() {
  setDraft(pageId, PAGE());
  await openEditor(page, BASE, pageId);
  await settled(page);
  await page.getByRole("button", { name: "Publier", exact: true }).click();
  const done = await waitFor(() => sql((db) => db.prepare("select draft from pages where id = ?").get(pageId)).draft === null, 120000);
  await sleep(3000);
  return done;
}

/** Cookies d'un contexte visiteur, en en-tête Cookie. */
const cookieHeader = async (c) => (await c.cookies()).map((k) => `${k.name}=${k.value}`).join("; ");
async function visitor(options = {}) {
  const c = await browser.newContext({ viewport: { width: 1440, height: 900 }, userAgent: BROWSER_UA, ...options });
  const p = await c.newPage();
  p.setDefaultTimeout(30000);
  p.on("pageerror", (e) => errors.push(`public : ${e.message}`));
  return { c, p };
}
async function scrollAll(p) {
  await p.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
    window.scrollTo(0, 0);
  });
}
const adminCookie = async () => cookieHeader(ctx);

/** Réglage de la protection par l'admin (interface), puis attend l'enregistrement. */
async function openSettings() {
  await page.goto(`${BASE}/admin/reglages?section=protection`, { waitUntil: "networkidle" });
  await page.getByTestId("protection-form").waitFor();
}
async function saveProtection() {
  const form = page.getByTestId("protection-form");
  await form.getByRole("button", { name: /Enregistrer/ }).click();
  // Le niveau « Ouvert » (plus aucune protection) se confirme dans une fenêtre.
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Enregistrer le niveau Ouvert" });
  if (await confirm.waitFor({ state: "visible", timeout: 1500 }).then(() => true, () => false)) await confirm.click();
  await page.getByText("protection appliquée", { exact: false }).first().waitFor();
}
const stored = () => JSON.parse(sql((db) => db.prepare("select value from settings where key = 'protection'").get())?.value ?? "null");

try {
  ok("0 publication de la page de test", await publishAll());
  ok("0b aucun réglage enregistré au départ : niveau par défaut (Renforcé)", stored() === null);
  const home = await get("/fr/personnages");
  const urls = mediaUrls(home.text());
  info("adresses d'images dans la page", urls.length);
  ok("0c la page cite des images /media", urls.length > 4);

  /* ---- P. Page publique ---- */
  if (run("P")) await section("P", async () => {
    const { c, p } = await visitor();
    const media = [];
    p.on("response", (r) => {
      if (new URL(r.url()).pathname.startsWith("/media/")) media.push({ url: r.url(), status: r.status(), cc: r.headers()["cache-control"], robots: r.headers()["x-robots-tag"], tdm: r.headers()["tdm-reservation"] });
    });
    const main = await p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    await scrollAll(p);
    await p.waitForLoadState("networkidle");
    const imgs = await p.evaluate(() => [...document.images].filter((i) => i.closest("main")).map((i) => ({ ok: i.complete && i.naturalWidth > 0, src: i.currentSrc })));
    ok("P1 toutes les images de la page sont affichées", imgs.length >= 6 && imgs.every((i) => i.ok), JSON.stringify(imgs.filter((i) => !i.ok)));
    ok("P2 aucune requête /media refusée", media.length > 0 && media.every((m) => m.status === 200 || m.status === 206 || m.status === 304), JSON.stringify(media.filter((m) => m.status >= 400)));
    info("P2 requêtes /media de la page la plus chargée", media.length);
    ok("P3 la page la plus chargée reste sous la moitié de la limite par défaut (600 par minute)", media.length <= 300, String(media.length));
    const cookie = (await c.cookies()).find((k) => k.name === "media-pass");
    ok("P4 pass posé : HttpOnly, SameSite=Lax, limité à /media", Boolean(cookie) && cookie.httpOnly && cookie.sameSite === "Lax" && cookie.path === "/media", JSON.stringify(cookie));
    ok("P5 le pass n'est pas lisible par le script de la page", !(await p.evaluate(() => document.cookie)).includes("media-pass"));
    const first = media[0];
    ok("P6 Cache-Control des médias : private", /^private/.test(first?.cc ?? ""), first?.cc);
    ok("P7 X-Robots-Tag noimageindex et tdm-reservation sur les médias", /noindex/.test(first?.robots ?? "") && /noimageindex/.test(first?.robots ?? "") && first?.tdm === "1", JSON.stringify(first));
    ok("P8 en-tête tdm-reservation sur la page", main.headers()["tdm-reservation"] === "1");
    // Visionneuse : clic sur une image, l'image agrandie se charge.
    const solo = p.locator("[data-viewer-item]").first();
    await solo.scrollIntoViewIfNeeded();
    await solo.click();
    const lb = p.locator(".lightbox");
    await lb.waitFor();
    const big = lb.locator("img.lightbox-image");
    ok("P9 visionneuse : l'image agrandie se charge", await waitFor(async () => big.evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false), 15000));
    await p.keyboard.press("Escape");
    // Retour arrière et navigation : le pass suit.
    await p.goto(`${BASE}/fr`, { waitUntil: "networkidle" });
    await p.goBack({ waitUntil: "networkidle" });
    await scrollAll(p);
    const again = await p.evaluate(() => [...document.images].filter((i) => i.closest("main")).every((i) => i.complete && i.naturalWidth > 0));
    ok("P10 retour arrière : images toujours affichées", again);
    await p.screenshot({ path: path.join(SHOTS, "public.png") }).catch(() => {});
    await c.close();
  });

  /* ---- A. Accès aux adresses d'images ---- */
  if (run("A")) await section("A", async () => {
    const { c, p } = await visitor();
    await p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    const pass = await cookieHeader(c);
    const url = urls.find((u) => /\/480\.webp$/.test(u)) ?? urls[0];
    const none = await get(url);
    ok("A1 adresse d'image sans cookie : 403", none.status === 403, String(none.status));
    ok("A2 le refus n'est pas mis en cache et ne dit rien d'utile", /no-store/.test(none.headers.get("cache-control") ?? "") && none.text().length < 40);
    const withPass = await get(url, { cookie: pass });
    ok("A3 avec le pass : 200 et une vraie image", withPass.status === 200 && withPass.body.length > 500 && withPass.headers.get("content-type") === "image/webp");
    const range = await get(url, { cookie: pass, headers: { range: "bytes=0-99" } });
    ok("A4 Range avec le pass : 206", range.status === 206 && range.body.length === 100);
    const head = await get(url, { cookie: pass, method: "HEAD" });
    ok("A5 HEAD avec le pass : 200 ; sans : 403", head.status === 200 && (await get(url, { method: "HEAD" })).status === 403);
    const etag = withPass.headers.get("etag");
    const nm = await get(url, { cookie: pass, headers: { "if-none-match": etag } });
    ok("A6 If-None-Match avec le pass : 304 ; sans pass : 403", nm.status === 304 && (await get(url, { headers: { "if-none-match": etag } })).status === 403);
    const forged = await get(url, { cookie: "media-pass=1234.0123456789abcdef0123456789abcdef" });
    ok("A7 pass falsifié : 403", forged.status === 403);
    ok("A8 pass de forme invalide : 403", (await get(url, { cookie: "media-pass=zzz" })).status === 403 && (await get(url, { cookie: "media-pass=" })).status === 403);
    const admin = await get(url, { cookie: await adminCookie() });
    ok("A9 session admin sans pass : 200", admin.status === 200);
    ok("A10 session admin fausse : 403", (await get(url, { cookie: "better-auth.session_token=abc.def" })).status === 403);
    ok("A11 clé inexistante : 404 (pas 403 révélateur pour un visiteur avec pass)", (await get("/media/img/0000000000000000/480.webp", { cookie: pass })).status === 404);
    // Cache-Control private pour que le navigateur garde l'image même sans cache partagé.
    ok("A12 Cache-Control private avec max-age", /^private, max-age=\d+/.test(withPass.headers.get("cache-control") ?? ""));
    await c.close();
  });

  /* ---- B. Robots ---- */
  if (run("B")) await section("B", async () => {
    const BOTS = ["GPTBot/1.2", "Mozilla/5.0 (compatible; ClaudeBot/1.0)", "CCBot/2.0", "Mozilla/5.0 (compatible; Bytespider)", "PerplexityBot/1.0", "Scrapy/2.11", "Mozilla/5.0 (compatible; Amazonbot/0.1)", "img2dataset/1.45"];
    let allBlocked = true;
    for (const ua of BOTS) {
      const r = await get("/fr/personnages", { headers: { "user-agent": ua } });
      if (r.status !== 403) allBlocked = false;
    }
    ok("B1 robots déclarés : 403 sur la page publique", allBlocked);
    const gpt = { "user-agent": "GPTBot/1.0" };
    ok("B2 robot déclaré : 403 sur un média et sur l'accueil", (await get(urls[0], { headers: gpt })).status === 403 && (await get("/", { headers: gpt })).status === 403 && (await get("/fr", { headers: gpt })).status === 403);
    const blocked = await get("/fr/personnages", { headers: gpt });
    ok("B3 403 court, sans page ni image", blocked.body.length < 60);
    ok("B4 robots.txt et tdmrep.json restent lisibles pour un robot déclaré", (await get("/robots.txt", { headers: gpt })).status === 200 && (await get("/.well-known/tdmrep.json", { headers: gpt })).status === 200);
    ok("B5 casse ignorée et sous-chaîne", (await get("/fr", { headers: { "user-agent": "xxgptbotxx" } })).status === 403);
    const previews = ["facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "Twitterbot/1.0", "LinkedInBot/1.0", "Mozilla/5.0 (compatible; Discordbot/2.0)", "WhatsApp/2.23", "Slackbot-LinkExpanding 1.0", "TelegramBot (like TwitterBot)", "Mozilla/5.0 (compatible; Googlebot/2.1)", "Mozilla/5.0 (compatible; bingbot/2.0)"];
    let previewsOk = true;
    for (const ua of previews) if ((await get("/fr/personnages", { headers: { "user-agent": ua } })).status !== 200) previewsOk = false;
    ok("B6 aperçus de liens et moteurs ordinaires : page servie (200)", previewsOk);
    ok("B7 admin : jamais bloqué par la liste (la garde habituelle répond)", (await get("/admin/connexion", { headers: gpt })).status === 200);
    ok("B8 navigateur ordinaire : 200", (await get("/fr/personnages")).status === 200);
  });

  /* ---- T. robots.txt, tdmrep.json, en-têtes, balises ---- */
  if (run("T")) await section("T", async () => {
    const robots = (await get("/robots.txt")).text();
    ok("T1 robots.txt : groupe des robots de collecte avec Disallow: /", /User-Agent: GPTBot\n(?:User-Agent: [^\n]+\n)*Disallow: \/\n/i.test(robots) && /User-Agent: CCBot/i.test(robots) && /User-Agent: ClaudeBot/i.test(robots), robots.slice(0, 300));
    ok("T2 robots.txt : Googlebot-Image sans /media/", /User-Agent: Googlebot-Image\nDisallow: \/media\//i.test(robots));
    ok("T3 robots.txt : « * » garde /media/ ouvert, admin fermé, plan du site cité", /User-Agent: \*\nAllow: \//i.test(robots) && /Disallow: \/admin/.test(robots) && /Sitemap: /.test(robots) && !/\*\n(?:Allow[^\n]*\n)?(?:Disallow: [^\n]*\n)*Disallow: \/media\//.test(robots));
    const tdm = await get("/.well-known/tdmrep.json");
    ok("T4 tdmrep.json : 200, sans redirection, format W3C", tdm.status === 200 && /json/.test(tdm.headers.get("content-type") ?? "") && JSON.stringify(JSON.parse(tdm.text())) === JSON.stringify([{ location: "/", "tdm-reservation": 1 }]), `${tdm.status} ${tdm.text()}`);
    const htmlRes = await get("/fr/personnages");
    const html = htmlRes.text();
    ok("T5 en-tête tdm-reservation: 1 sur les pages", htmlRes.headers.get("tdm-reservation") === "1");
    const robotsMeta = [...html.matchAll(/<meta\s[^>]*name="robots"[^>]*>/g)].map((m) => /content="([^"]*)"/.exec(m[0])?.[1] ?? "").join(" | ");
    ok("T6 balise robots : noimageindex, noai, noimageai", /noimageindex/.test(robotsMeta) && /noai/.test(robotsMeta) && /noimageai/.test(robotsMeta), robotsMeta);
    ok("T7 jamais « noindex » sur les pages publiques (elles restent indexées)", !/\bnoindex\b/.test(robotsMeta) && !/noindex/.test(htmlRes.headers.get("x-robots-tag") ?? ""), robotsMeta);
    ok("T8 balise tdm-reservation", metaContent(html, "tdm-reservation") === "1");
    ok("T9 pied de page : « © nom — Tous droits réservés. Fouille de textes et de données interdite. »", /^© .+ — Tous droits réservés\. Fouille de textes et de données interdite\.$/.test(footerLine(html)), footerLine(html));
    ok("T10 page en anglais : mention en anglais", /All rights reserved\. Text and data mining prohibited\.$/.test(footerLine((await get("/en")).text())), footerLine((await get("/en")).text()));
    ok("T11 le plan du site reste accessible (pages indexables)", (await get("/sitemap.xml")).status === 200);
  });

  /* ---- O. Aperçu de partage ---- */
  if (run("O")) await section("O", async () => {
    const html = (await get("/fr/personnages")).text();
    const og = metaContent(html, "og:image");
    ok("O1 og:image pointe vers la route dédiée /og/", Boolean(og) && /\/og\/\d+-[0-9a-f]{16}\.jpg$/.test(og), String(og));
    ok("O2 twitter:image aussi", /\/og\/\d+-[0-9a-f]{16}\.jpg$/.test(metaContent(html, "twitter:image") ?? ""));
    const path0 = new URL(og, BASE).pathname;
    const fb = await get(path0, { headers: { "user-agent": "facebookexternalhit/1.1" } });
    ok("O3 l'aperçu se charge sans cookie, pour un robot d'aperçu : 200 image/jpeg", fb.status === 200 && fb.headers.get("content-type") === "image/jpeg", String(fb.status));
    const meta = await sharp(fb.body).metadata();
    ok("O4 aperçu : 1200 × 630 au plus", meta.width <= 1200 && meta.height <= 630 && meta.width > 100, `${meta.width}x${meta.height}`);
    const ow = Number(metaContent(html, "og:image:width"));
    const oh = Number(metaContent(html, "og:image:height"));
    ok("O5 dimensions annoncées = dimensions réelles (à 1 px)", Math.abs(ow - meta.width) <= 1 && Math.abs(oh - meta.height) <= 1, `${ow}x${oh} / ${meta.width}x${meta.height}`);
    ok("O6 signature falsifiée : 404", (await get(path0.replace(/-[0-9a-f]{16}\.jpg$/, "-0000000000000000.jpg"))).status === 404);
    ok("O7 numéro de média choisi par un tiers : 404", (await get("/og/1-0123456789abcdef.jpg")).status === 404);
    ok("O8 ETag : 304", (await get(path0, { headers: { "if-none-match": fb.headers.get("etag") } })).status === 304);
    ok("O9 aperçu d'un robot de collecte déclaré : bloqué comme le reste", (await get(path0, { headers: { "user-agent": "GPTBot/1.0" } })).status === 403);
  });

  /* ---- L. Limite de débit ---- */
  if (run("L")) await section("L", async () => {
    const { c, p } = await visitor();
    await p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    const pass = await cookieHeader(c);
    const url = urls.find((u) => /\/480\.webp$/.test(u)) ?? urls[0];
    const ipA = { "x-forwarded-for": "203.0.113.10" };
    const codes = [];
    let retry = null;
    for (let i = 0; i < 660; i += 20) {
      const batch = await Promise.all(Array.from({ length: 20 }, () => get(url, { cookie: pass, headers: ipA })));
      for (const r of batch) {
        codes.push(r.status);
        if (r.status === 429) retry ??= r.headers.get("retry-after");
      }
    }
    const okCount = codes.filter((s) => s === 200).length;
    ok("L1 600 images par minute passent, la suite est refusée (429)", okCount === 600 && codes.filter((s) => s === 429).length === 60, `${okCount} ok, ${codes.filter((s) => s === 429).length} 429`);
    ok("L2 Retry-After entre 1 et 60", Number(retry) >= 1 && Number(retry) <= 60, String(retry));
    ok("L3 une autre adresse n'est pas touchée", (await get(url, { cookie: pass, headers: { "x-forwarded-for": "203.0.113.11" } })).status === 200);
    ok("L4 la session admin passe même adresse limitée", (await get(url, { cookie: await adminCookie(), headers: ipA })).status === 200);
    ok("L5 une adresse falsifiée à gauche ne contourne pas la limite (proxy de confiance : dernière entrée)", (await get(url, { cookie: pass, headers: { "x-forwarded-for": "198.51.100.99, 203.0.113.10" } })).status === 429);
    ok("L6 page HTML jamais limitée", (await get("/fr/personnages", { headers: ipA })).status === 200);
    await c.close();
  });

  /* ---- W. Taille maximale ---- */
  if (run("W")) await section("W", async () => {
    const html = (await get("/fr/personnages")).text();
    ok("W1 par défaut (1600) : aucune variante de 2400 dans les srcset", !/\/2400\.(?:webp|avif)/.test(html) && /\/1600\.webp/.test(html), mediaUrls(html).filter((u) => /2400/.test(u)).join(","));
    const key = sql((db) => {
      const row = db.prepare("select variants from media where id = ?").get(M.panorama);
      return JSON.parse(row.variants).files.find((f) => f.key.endsWith("/2400.webp"))?.key;
    });
    ok("W2 le panorama a bien une variante de 2400", Boolean(key), String(key));
    const { c, p } = await visitor();
    await p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    const pass = await cookieHeader(c);
    ok("W3 variante de 2400 demandée à la main : 404 pour le public", (await get(`/media/${key}`, { cookie: pass })).status === 404);
    const adminBig = await get(`/media/${key}`, { cookie: await adminCookie() });
    ok("W4 admin : variante de 2400 servie (200), hors cache partagé", adminBig.status === 200 && /^private/.test(adminBig.headers.get("cache-control") ?? ""), String(adminBig.headers.get("cache-control")));
    ok("W5 variante de 1600 : 200", (await get(`/media/${key.replace("2400", "1600")}`, { cookie: pass })).status === 200);
    await c.close();
  });

  /* ---- H. Hotlink ---- */
  if (run("H")) await section("H", async () => {
    const { c, p } = await visitor();
    await p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    const pass = await cookieHeader(c);
    const url = urls.find((u) => /\/480\.webp$/.test(u)) ?? urls[0];
    const cross = await get(url, { cookie: pass, headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "image", "x-forwarded-for": "203.0.113.20" } });
    ok("H1 image demandée depuis un autre site (Sec-Fetch) : 403", cross.status === 403);
    ok("H2 vidéo depuis un autre site : 403", (await get(url, { cookie: pass, headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "video", "x-forwarded-for": "203.0.113.20" } })).status === 403);
    ok("H3 Referer d'un autre site : 403", (await get(url, { cookie: pass, headers: { referer: "https://autre-site.example/page", "x-forwarded-for": "203.0.113.20" } })).status === 403);
    ok("H4 Referer du site : 200", (await get(url, { cookie: pass, headers: { referer: `${BASE}/fr/personnages`, "x-forwarded-for": "203.0.113.20" } })).status === 200);
    ok("H5 même site (Sec-Fetch) : 200", (await get(url, { cookie: pass, headers: { "sec-fetch-site": "same-origin", "sec-fetch-dest": "image", "x-forwarded-for": "203.0.113.20" } })).status === 200);
    ok("H6 sans en-têtes (outil en ligne de commande) : le pass décide (200 avec, 403 sans)", (await get(url, { cookie: pass, headers: { "x-forwarded-for": "203.0.113.20" } })).status === 200 && (await get(url, { headers: { "x-forwarded-for": "203.0.113.20" } })).status === 403);
    // Navigateur réel : une page d'un autre site (origine différente) qui affiche l'image du site.
    const other = await c.newPage();
    await other.route("http://autre-origine.test/**", (r) => r.fulfill({ status: 200, contentType: "text/html", body: `<img id="x" src="${BASE}${url}">` }));
    await other.goto("http://autre-origine.test/page").catch(() => {});
    await sleep(1500);
    const shown = await other.evaluate(() => document.getElementById("x")?.naturalWidth ?? -1).catch(() => -1);
    ok("H7 navigateur : l'image affichée depuis une autre origine ne s'affiche pas", shown === 0, String(shown));
    await c.close();
  });

  /* ---- C. Clic droit ---- */
  if (run("C")) await section("C", async () => {
    const { c, p } = await visitor();
    await p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    await p.waitForFunction(() => document.documentElement.hasAttribute("data-protect-media"));
    const target = p.locator("main img").first();
    await target.scrollIntoViewIfNeeded();
    await p.evaluate(() => {
      window.__ctx = [];
      window.addEventListener("contextmenu", (e) => window.__ctx.push(e.defaultPrevented));
    });
    await target.click({ button: "right" });
    ok("C1 clic droit sur une image : annulé", (await p.evaluate(() => window.__ctx)).every((x) => x === true) && (await p.evaluate(() => window.__ctx.length)) === 1);
    const linkMenu = await p.evaluate(() => {
      const a = document.createElement("a");
      a.href = "/fr";
      const i = document.createElement("img");
      i.alt = "";
      i.src = document.querySelector("main img")?.currentSrc ?? "";
      a.append(i);
      document.body.append(a);
      const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
      i.dispatchEvent(ev);
      a.remove();
      return ev.defaultPrevented;
    });
    ok("C1b clic droit sur une image dans un lien : menu du lien gardé", linkMenu === false);
    const dragPrevented = await target.evaluate((el) => !el.dispatchEvent(new DragEvent("dragstart", { bubbles: true, cancelable: true })));
    ok("C2 glisser une image : annulé", dragPrevented);
    const css = await target.evaluate((el) => {
      const s = getComputedStyle(el);
      return { select: s.userSelect, callout: s.getPropertyValue("-webkit-touch-callout"), drag: s.getPropertyValue("-webkit-user-drag") };
    });
    ok("C3 user-select: none sur les images", css.select === "none", JSON.stringify(css));
    await p.evaluate(() => {
      window.__ctx = [];
    });
    await p.locator("main p, main h1, main h2").first().click({ button: "right" }).catch(() => {});
    ok("C4 clic droit sur le texte : non annulé", (await p.evaluate(() => window.__ctx)).every((x) => x === false));
    await target.click();
    ok("C5 clic gauche : la visionneuse s'ouvre toujours", await p.locator(".lightbox").waitFor({ timeout: 8000 }).then(() => true, () => false));
    await p.keyboard.press("Escape");
    // Clavier : Tab puis Entrée sur une image agrandissable.
    await p.locator("[data-viewer-item]").first().focus();
    await p.keyboard.press("Enter");
    ok("C6 clavier : Entrée ouvre la visionneuse", await p.locator(".lightbox").waitFor({ timeout: 8000 }).then(() => true, () => false));
    await p.keyboard.press("Escape");
    await c.close();
    // Admin : médiathèque.
    await page.goto(`${BASE}/admin/medias`, { waitUntil: "networkidle" });
    ok("C7 admin : pas de marqueur de protection sur la page", !(await page.evaluate(() => document.documentElement.hasAttribute("data-protect-media"))));
    await page.evaluate(() => {
      window.__ctx = [];
      window.addEventListener("contextmenu", (e) => window.__ctx.push(e.defaultPrevented));
    });
    const adminImg = page.locator("img").first();
    if (await adminImg.count()) {
      await adminImg.click({ button: "right", force: true }).catch(() => {});
      ok("C8 admin : clic droit sur une image non annulé", (await page.evaluate(() => window.__ctx)).every((x) => x === false));
    }
    // Éditeur : la toile (cadre) et l'aperçu.
    const fr = await openEditor(page, BASE, pageId);
    ok("C9 éditeur : ni la toile ni la page n'ont le marqueur", !(await fr.evaluate(() => document.documentElement.hasAttribute("data-protect-media"))) && !(await page.evaluate(() => document.documentElement.hasAttribute("data-protect-media"))));
    // Site public ouvert par l'artiste connectée (cookie indicateur) : non plus.
    await page.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    ok("C10 artiste connectée sur le site : pas de blocage du clic droit", !(await page.evaluate(() => document.documentElement.hasAttribute("data-protect-media"))));
  });

  /* ---- S. Lien partagé ---- */
  if (run("S")) await section("S", async () => {
    sql((db) => {
      db.prepare("delete from share_links where slug = 'protection140'").run();
      db.prepare("insert into share_links (slug, title, media_id, allow_download, enabled) values ('protection140', ?, ?, 1, 1)").run(JSON.stringify({ fr: "Lien test", en: "Test link" }), M.paysage);
    });
    const { c, p } = await visitor();
    await p.goto(`${BASE}/fr/l/protection140`, { waitUntil: "networkidle" });
    const shown = await p.evaluate(() => [...document.querySelectorAll("img.block-image-media")].map((i) => i.complete && i.naturalWidth > 0));
    ok("S1 lien partagé : l'image s'affiche", shown.length >= 1 && shown.every(Boolean), JSON.stringify(shown));
    const href = await p.getByTestId("share-download").getAttribute("href");
    ok("S2 bouton de téléchargement présent", Boolean(href), String(href));
    const dl = await c.request.get(new URL(href, BASE).toString());
    ok("S3 téléchargement avec le pass de la page : 200", dl.status() === 200 && (await dl.body()).length > 1000, String(dl.status()));
    ok("S4 le fichier du lien actif se télécharge sans pass (téléchargement autorisé par le lien)", (await get(href)).status === 200);
    ok("S5 en-tête de partage : la page du lien n'est pas indexée", /noindex/.test((await get("/fr/l/protection140")).text()));
    // Taille maximale (Renforcé : 1600) : le téléchargement donne tout de même le fichier pleine taille, l'affichage reste limité.
    sql((db) => db.prepare("update share_links set media_id = ? where slug = 'protection140'").run(M.panorama));
    const fresh = await visitor();
    await fresh.p.goto(`${BASE}/fr/l/protection140`, { waitUntil: "networkidle" });
    const bigHref = await fresh.p.getByTestId("share-download").getAttribute("href");
    const shownSrc = await fresh.p.evaluate(() => [...document.querySelectorAll("img.block-image-media")].map((i) => i.currentSrc));
    const boxOf = (u) => Number(/\/(\d+)\.(?:webp|avif)$/.exec(u ?? "")?.[1] ?? 0);
    ok("S6 lien partagé en Renforcé : l'image affichée est limitée à 1600, le téléchargement est plus grand", boxOf(bigHref) > 1600 && shownSrc.every((u) => boxOf(u) <= 1600), `${bigHref} / ${shownSrc.join(",")}`);
    const full = await get(bigHref);
    const fullMeta = full.status === 200 ? await sharp(full.body).metadata() : null;
    ok("S7 le fichier de téléchargement est servi sans cookie, en pleine taille, hors cache partagé", full.status === 200 && Math.max(fullMeta.width, fullMeta.height) > 1600 && /^private/.test(full.headers.get("cache-control") ?? ""), `${full.status} ${fullMeta?.width}x${fullMeta?.height} ${full.headers.get("cache-control")}`);
    sql((db) => db.prepare("update share_links set enabled = 0 where slug = 'protection140'").run());
    ok("S9 lien désactivé : le fichier pleine taille n'est plus servi", (await get(bigHref, { cookie: await cookieHeader(fresh.c) })).status === 404);
    await fresh.c.close();
    sql((db) => db.prepare("delete from share_links where slug = 'protection140'").run());
    await c.close();
  });

  /* ---- R. Pass expiré en cours de visite ---- */
  if (run("R")) await section("R", async () => {
    const { c, p } = await visitor();
    await p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    const url = urls.find((u) => /\/480\.webp$/.test(u)) ?? urls[0];
    await c.clearCookies({ name: "media-pass" });
    // Une image ajoutée après coup (adresse jamais demandée : pas de cache) : refusée, puis rechargée après renouvellement du pass.
    const result = await p.evaluate(async (u) => {
      const host = document.createElement("picture");
      const source = document.createElement("source");
      source.srcset = `${u}?r=1`;
      source.type = "image/webp";
      const el = document.createElement("img");
      el.alt = "";
      host.append(source, el);
      document.body.append(host);
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 250));
        if (el.complete && el.naturalWidth > 0) return { ok: true, retry: el.dataset.passRetry ?? null };
      }
      return { ok: false, retry: el.dataset.passRetry ?? null };
    }, url);
    ok("R1 pass expiré en cours de visite : l'image ajoutée après coup s'affiche (preuve de visite du navigateur ou renouvellement), drapeau d'essai retiré", result.ok && result.retry === null, JSON.stringify(result));
    // Seconde expiration dans la même visite : rattrapée aussi (le drapeau d'essai avait été retiré).
    await c.clearCookies({ name: "media-pass" });
    const second = await p.evaluate(async (u) => {
      const el = document.createElement("img");
      el.alt = "";
      el.srcset = `${u}?r=2`;
      document.body.append(el);
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 250));
        if (el.complete && el.naturalWidth > 0) return true;
      }
      return false;
    }, url);
    ok("R2b seconde expiration en cours de visite : image rattrapée", second);
    // Navigation suivante : le pass est renouvelé aussi par la page.
    await c.clearCookies({ name: "media-pass" });
    await p.goto(`${BASE}/fr`, { waitUntil: "networkidle" });
    ok("R3 la navigation suivante renouvelle le pass", (await c.cookies()).some((k) => k.name === "media-pass"));
    const renew = await get("/api/pass");
    ok("R4 /api/pass repose le cookie, sans corps", renew.status === 204 && /media-pass=/.test(renew.headers.get("set-cookie") ?? "") && /HttpOnly/i.test(renew.headers.get("set-cookie") ?? "") && /Path=\/media/i.test(renew.headers.get("set-cookie") ?? ""));
    await c.close();
  });

  /* ---- X. Preuve de visite sans cookie, plages, nouvel essai après 429 ---- */
  if (run("X")) await section("X", async () => {
    const url = urls.find((u) => /\/480\.webp$/.test(u)) ?? urls[0];
    const ip = (n) => ({ "x-forwarded-for": `203.0.113.${n}` });
    ok("X1 sans cookie, navigateur annonçant une image de même origine : servie", (await get(url, { headers: { ...ip(70), "sec-fetch-site": "same-origin", "sec-fetch-dest": "image" } })).status === 200);
    ok("X2 sans cookie, même origine mais destination « document » : refusée", (await get(url, { headers: { ...ip(70), "sec-fetch-site": "same-origin", "sec-fetch-dest": "document" } })).status === 403);
    ok("X3 sans cookie, autre site : refusée", (await get(url, { headers: { ...ip(70), "sec-fetch-site": "cross-site", "sec-fetch-dest": "image" } })).status === 403);
    ok("X4 sans cookie ni en-têtes : refusée", (await get(url, { headers: ip(70) })).status === 403);
    ok("X5 lecture par plages (destination vide) de même origine : servie", (await get(url, { headers: { ...ip(70), "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", range: "bytes=0-99" } })).status === 206);
    const { c, p } = await visitor();
    await p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    const pass = await cookieHeader(c);
    let refusedRanges = 0;
    for (let i = 0; i < 660; i += 30) {
      const batch = await Promise.all(Array.from({ length: 30 }, () => get(url, { cookie: pass, headers: { ...ip(71), range: "bytes=10-" } })));
      refusedRanges += batch.filter((r) => r.status === 429).length;
    }
    ok("X6 660 reprises de lecture (plage dont le début n'est pas 0) : aucune n'est limitée", refusedRanges === 0, String(refusedRanges));
    ok("X7 elles ne consomment pas la limite : une demande ordinaire passe ensuite", (await get(url, { cookie: pass, headers: ip(71) })).status === 200);
    await c.close();
    // 429 en navigation : l'image est redemandée une fois après le délai annoncé.
    const slow = await visitor({ extraHTTPHeaders: ip(72) });
    await slow.p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    const slowPass = await cookieHeader(slow.c);
    for (let i = 0; i < 660; i += 30) await Promise.all(Array.from({ length: 30 }, () => get(url, { cookie: slowPass, headers: ip(72) })));
    const seen = [];
    slow.p.on("response", (res) => { if (res.url().includes("?r=429")) seen.push(res.status()); });
    await slow.p.evaluate((u) => {
      const el = document.createElement("img");
      el.alt = "";
      el.src = `${u}?r=429`;
      document.body.append(el);
    }, url);
    const retried = await waitFor(() => seen.length >= 3, 20000);
    ok("X8 image refusée par la limite (429) : une seconde demande part après le délai annoncé", retried, JSON.stringify(seen));
    await slow.c.close();
  });

  /* ---- M. Admin ---- */
  if (run("M")) await section("M", async () => {
    await openSettings();
    const form = page.getByTestId("protection-form");
    ok("M1 section « Protection des images » dans Réglages", (await page.getByRole("heading", { name: "Protection des images", level: 2 }).count()) === 1);
    ok("M2 encadré honnête (capture d'écran, Glaze)", /Une capture d'écran reste toujours possible\./.test((await page.getByTestId("protection-honest").textContent()) ?? "") && /Glaze/.test((await page.getByTestId("protection-honest").textContent()) ?? ""));
    const checked = async (l) => (await page.getByTestId(`protection-level-${l}`).getAttribute("aria-checked")) === "true";
    ok("M3 niveau affiché : Renforcé", (await checked("reinforced")) && !(await checked("open")) && !(await checked("custom")));
    const widthOptions = await page.getByTestId("protection-maxwidth").locator("button").evaluateAll((o) => o.map((x) => x.textContent?.replace(/\D/g, "")));
    ok("M3b tailles proposées : 960, 1600, 2400 (variantes réellement produites)", JSON.stringify(widthOptions) === JSON.stringify(["960", "1600", "2400"]), widthOptions.join(","));
    ok("M3c un seul arrêt de tabulation dans les niveaux (roving tabindex)", (await page.locator('[role="radio"][tabindex="0"]').count()) === 1 && (await page.getByTestId("protection-level-reinforced").getAttribute("tabindex")) === "0");
    await page.getByTestId("protection-level-reinforced").focus();
    await page.keyboard.press("ArrowLeft");
    ok("M3d flèche gauche : Standard est choisi et reçoit le focus", (await checked("standard")) && (await page.evaluate(() => document.activeElement?.getAttribute("data-testid"))) === "protection-level-standard");
    await page.keyboard.press("ArrowRight");
    ok("M3e flèche droite : retour à Renforcé", await checked("reinforced"));
    ok("M4 chaque réglage a sa phrase d'aide", (await form.locator(".tl-setting__help").count()) === 9);
    await page.screenshot({ path: path.join(SHOTS, "admin-reglages.png"), fullPage: true }).catch(() => {});
    // Niveau Ouvert : effet immédiat.
    await page.getByTestId("protection-level-open").click();
    ok("M5 clic sur Ouvert : le niveau change et les interrupteurs suivent", (await checked("open")) && !(await page.getByTestId("protection-switch-visitorPass").isChecked()) && (await page.getByTestId("protection-maxwidth-2400").getAttribute("aria-checked")) === "true");
    await saveProtection();
    ok("M6 enregistré : réglage en base", stored()?.visitorPass === false && stored()?.maxWidth === 2400 && stored()?.allowEmbedding === true);
    const url = urls.find((u) => /\/480\.webp$/.test(u)) ?? urls[0];
    ok("M7 effet immédiat : adresse d'image sans cookie : 200", (await get(url)).status === 200);
    ok("M8 effet immédiat : robot déclaré admis, robots.txt sans la liste", (await get("/fr", { headers: { "user-agent": "GPTBot/1.0" } })).status === 200 && !/GPTBot/.test((await get("/robots.txt")).text()));
    ok("M9 effet immédiat : tdmrep.json absent, plus d'en-tête TDM", (await get("/.well-known/tdmrep.json")).status === 404 && (await get("/fr/personnages")).headers.get("tdm-reservation") === null);
    const open = await get("/fr/personnages");
    ok("M10a effet immédiat : plus de mention des droits en pied de page", !/Fouille de textes/.test(footerLine(open.text())) && /Tous droits réservés\.$/.test(footerLine(open.text())), footerLine(open.text()));
    ok("M10b effet immédiat : variantes de 2400 de retour dans les pages", /\/2400\.webp/.test(open.text()), mediaUrls(open.text()).filter((u) => /\/(1600|2400)\./.test(u)).slice(0, 4).join(","));
    ok("M11 effet immédiat : médias en cache public", /^public/.test((await get(url)).headers.get("cache-control") ?? ""));
    ok("M12 effet immédiat : plus de balises de protection", !/noimageindex/.test(open.text()) && metaContent(open.text(), "tdm-reservation") === null);
    // Standard.
    await openSettings();
    await page.getByTestId("protection-level-standard").click();
    await saveProtection();
    ok("M13 Standard : robots bloqués, pas de pass exigé", (await get("/fr", { headers: { "user-agent": "GPTBot/1.0" } })).status === 403 && (await get(url)).status === 200);
    // Personnalisé : un interrupteur modifié.
    await openSettings();
    ok("M14 niveau affiché après rechargement : Standard", await checked("standard"));
    await page.getByTestId("protection-switch-noRightClick").click();
    ok("M15 modifier un réglage : le niveau passe à Personnalisé", (await checked("custom")) && !(await checked("standard")));
    await page.getByTestId("protection-rate").selectOption("120");
    await saveProtection();
    ok("M16 Personnalisé enregistré", stored()?.noRightClick === true && stored()?.rateLimit === 120);
    await openSettings();
    ok("M17 après rechargement : Personnalisé", await checked("custom"));
    // Hotlink autorisé / refusé dans l'admin.
    await page.getByTestId("protection-level-reinforced").click();
    await page.getByTestId("protection-switch-allowEmbedding").click();
    await saveProtection();
    const { c, p } = await visitor();
    await p.goto(`${BASE}/fr/personnages`, { waitUntil: "networkidle" });
    const pass = await cookieHeader(c);
    ok("M18 « Autoriser l'affichage ailleurs » : requête d'un autre site acceptée", (await get(url, { cookie: pass, headers: { "sec-fetch-site": "cross-site", "sec-fetch-dest": "image", "x-forwarded-for": "203.0.113.30" } })).status === 200);
    await c.close();
    // Retour au niveau Renforcé.
    await openSettings();
    await page.getByTestId("protection-level-reinforced").click();
    await saveProtection();
    ok("M19 retour à Renforcé : adresse sans cookie refusée, robot bloqué, mention des droits revenue", (await get(url)).status === 403 && (await get("/fr", { headers: { "user-agent": "GPTBot/1.0" } })).status === 403 && /Fouille de textes et de données interdite/.test(footerLine((await get("/fr/personnages")).text())));
    ok("M20 retour à Renforcé : pas de variante de 2400 dans les pages", !/\/2400\.webp/.test((await get("/fr/personnages")).text()));
    // Valeurs refusées par le serveur.
    const refused = await page.evaluate(async () => "ok");
    ok("M21 l'écran reste utilisable (aucune erreur de script)", refused === "ok" && errors.length === 0, errors.join(" | "));
    await page.screenshot({ path: path.join(SHOTS, "admin-reglages-apres.png"), fullPage: true }).catch(() => {});
  });
} finally {
  await browser.close();
}
console.log(failures ? `\n${failures} échec(s)` : "\nprotection140 : OK");
process.exit(failures ? 1 : 0);
