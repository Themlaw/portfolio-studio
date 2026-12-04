#!/usr/bin/env node
/**
 * Lot 140 « protection des images » : tests unitaires, sans serveur ni base.
 *  S  Réglage : défauts, préréglages, niveau « Personnalisé », lecture tolérante.
 *  B  Robots de collecte : détection du User-Agent, listes, robots.txt généré.
 *  P  Pass visiteur : signature, tranche de validité, falsification.
 *  R  Limite de débit : fenêtre glissante, Retry-After, mémoire bornée.
 *  M  Médias : tailles maximales, variantes filtrées, hotlink, clés protégées.
 *  O  Aperçu de partage : dimensions et signature.
 * Usage : node --import tsx scripts/test-protection140.mjs   (inclus dans npm test)
 */
process.env.BETTER_AUTH_SECRET = "x".repeat(40);

const { DEFAULT_PROTECTION, MAX_WIDTHS, PRESETS, levelOf, parseProtection, ProtectionSchema } = await import("../src/lib/protection/settings.ts");
const { BLOCKED_AGENTS, isBlockedAgent } = await import("../src/lib/protection/bots.ts");
const { robotsFor } = await import("../src/lib/protection/robots.ts");
const pass = await import("../src/lib/protection/pass.ts");
const { MAX_KEYS, RateLimiter } = await import("../src/lib/protection/rate.ts");
const media = await import("../src/lib/protection/media.ts");
const { OG_HEIGHT, OG_WIDTH, previewSize, previewUrl } = await import("../src/lib/protection/preview.ts");
const { cropSources, cropWidths } = await import("../src/lib/images/crop.ts");

let failures = 0;
const ok = (label, cond, detail = "") => {
  if (!cond) failures++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${!cond && detail ? ` — ${detail}` : ""}`);
};

/* ---- S. Réglage ---- */
ok("S1 absent / corrompu = niveau Renforcé (tout activé)", [undefined, null, "x", 3, [], {}].every((v) => levelOf(parseProtection(v)) === "reinforced"));
ok("S2 le défaut : tout activé (hors affichage extérieur), 600 par minute, 1600", DEFAULT_PROTECTION.blockAiBots && DEFAULT_PROTECTION.noImageSearch && DEFAULT_PROTECTION.tdmReservation && DEFAULT_PROTECTION.visitorPass && DEFAULT_PROTECTION.noRightClick && DEFAULT_PROTECTION.rightsNotice && !DEFAULT_PROTECTION.allowEmbedding && DEFAULT_PROTECTION.rateLimit === 600 && DEFAULT_PROTECTION.maxWidth === 1600);
ok("S3 « Ouvert » : tout coupé, 2400", !PRESETS.open.blockAiBots && !PRESETS.open.visitorPass && !PRESETS.open.noRightClick && PRESETS.open.maxWidth === 2400 && PRESETS.open.rateLimit === 0);
ok("S4 « Standard » : robots, moteurs d'images, TDM ; ni pass ni clic droit ; 1200 ; 2400 ; hotlink refusé", PRESETS.standard.blockAiBots && PRESETS.standard.noImageSearch && PRESETS.standard.tdmReservation && !PRESETS.standard.visitorPass && !PRESETS.standard.noRightClick && PRESETS.standard.rateLimit === 1200 && PRESETS.standard.maxWidth === 2400 && !PRESETS.standard.allowEmbedding);
ok("S5 niveaux reconnus", levelOf(PRESETS.open) === "open" && levelOf(PRESETS.standard) === "standard" && levelOf(PRESETS.reinforced) === "reinforced");
ok("S6 un champ modifié = Personnalisé", levelOf({ ...PRESETS.reinforced, rateLimit: 100 }) === "custom" && levelOf({ ...PRESETS.standard, noRightClick: true }) === "custom");
ok("S7 lecture champ par champ : un champ invalide retombe sur le défaut, les autres sont gardés", (() => {
  const p = parseProtection({ ...PRESETS.open, maxWidth: 999, rateLimit: -5, blockAiBots: "oui", visitorPass: false });
  return p.maxWidth === 1600 && p.rateLimit === 600 && p.blockAiBots === true && p.visitorPass === false && p.noRightClick === false;
})());
ok("S8 le schéma d'enregistrement refuse une taille hors liste, un débit négatif et un champ inconnu", !ProtectionSchema.safeParse({ ...PRESETS.open, maxWidth: 1000 }).success && !ProtectionSchema.safeParse({ ...PRESETS.open, rateLimit: -1 }).success && !ProtectionSchema.safeParse({ ...PRESETS.open, autre: 1 }).success && ProtectionSchema.safeParse(PRESETS.standard).success);

/* ---- B. Robots ---- */
const UA = {
  gpt: "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
  claude: "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@example.com)",
  ccbot: "CCBot/2.0 (https://commoncrawl.org/faq/)",
  lower: "mozilla/5.0 (compatible; bytespider; spider-feedback@example.com)",
  scrapy: "Scrapy/2.11 (+https://scrapy.org)",
};
ok("B1 les robots de collecte déclarés sont détectés (sous-chaîne, casse ignorée)", Object.values(UA).every((u) => isBlockedAgent(u)));
const REAL = [
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:127.0) Gecko/20100101 Firefox/127.0",
  "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
  "Twitterbot/1.0",
  "LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)",
  "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
  "WhatsApp/2.23.20.0 A",
  "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
  "TelegramBot (like TwitterBot)",
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
  "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
  "Mozilla/5.0 (compatible; Applebot/0.1; +http://www.apple.com/go/applebot)",
  "Visual Studio Code/1.90 (spider-safe)",
];
ok("B2 navigateurs, aperçus de liens et moteurs ordinaires ne sont jamais bloqués", REAL.every((u) => !isBlockedAgent(u)), REAL.filter((u) => isBlockedAgent(u)).join(" | "));
ok("B3 en-tête absent ou vide : pas bloqué", !isBlockedAgent(null) && !isBlockedAgent(undefined) && !isBlockedAgent(""));
const MUST = ["GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-Web", "anthropic-ai", "Claude-SearchBot", "CCBot", "Google-Extended", "GoogleOther", "Applebot-Extended", "Bytespider", "PerplexityBot", "Perplexity-User", "Meta-ExternalAgent", "Meta-ExternalFetcher", "FacebookBot", "Amazonbot", "cohere-ai", "cohere-training-data-crawler", "Diffbot", "ImagesiftBot", "img2dataset", "Omgilibot", "Timpibot", "YouBot", "AI2Bot", "Ai2Bot-Dolma", "PetalBot", "Scrapy", "DuckAssistBot", "MistralAI-User", "Kangaroo Bot", "Panscient", "Webzio-Extended", "SemrushBot-OCOB", "VelenPublicWebCrawler", "iaskspider", "ICC-Crawler", "Sidetrade indexer bot", "Novellum", "Brightbot", "magpie-crawler", "TikTokSpider", "Quora-Bot"];
ok("B4 la liste contient les 45 noms demandés", MUST.every((n) => BLOCKED_AGENTS.includes(n)), MUST.filter((n) => !BLOCKED_AGENTS.includes(n)).join(","));
ok("B5 la liste n'a ni doublon (casse ignorée) ni nom vide, et reste sans les robots d'aperçu", new Set(BLOCKED_AGENTS.map((a) => a.toLowerCase())).size === BLOCKED_AGENTS.length && BLOCKED_AGENTS.every((a) => a.trim() === a && a.length > 0) && !BLOCKED_AGENTS.some((a) => /facebookexternalhit|twitterbot|linkedinbot|discordbot|whatsapp|slackbot|telegrambot|googlebot$/i.test(a)));
const txt = (p) => robotsFor(p, "https://exemple.test");
const groups = (r) => (Array.isArray(r.rules) ? r.rules : [r.rules]);
const all = txt(PRESETS.reinforced);
ok("B6 Renforcé : un groupe « Disallow: / » pour tous les robots listés, Googlebot-Image ferme /media/, « * » garde /media/ ouvert", (() => {
  const g = groups(all);
  const bots = g.find((x) => Array.isArray(x.userAgent) && x.userAgent.includes("GPTBot"));
  const img = g.find((x) => x.userAgent === "Googlebot-Image");
  const star = g.find((x) => x.userAgent === "*");
  return bots?.disallow === "/" && bots.userAgent.length === BLOCKED_AGENTS.length && img?.disallow.includes("/media/") && img.disallow.includes("/admin") && star && !star.disallow.includes("/media/") && all.sitemap === "https://exemple.test/sitemap.xml";
})());
const open = groups(txt(PRESETS.open));
ok("B7 Ouvert : seul le groupe « * » (comme avant)", open.length === 1 && open[0].userAgent === "*" && open[0].allow === "/");
const std = groups(txt(PRESETS.standard));
ok("B8 Standard : robots + Googlebot-Image + « * »", std.length === 3);
ok("B9 sans blocage des robots : aucun groupe de robots de collecte", !groups(txt({ ...PRESETS.reinforced, blockAiBots: false })).some((x) => Array.isArray(x.userAgent)));

/* ---- P. Pass visiteur ---- */
const T0 = Date.UTC(2026, 0, 1, 0, 0, 0); // début d'une tranche de 12 h
const token = pass.makePass(T0);
ok("P1 un pass fraîchement posé est valide et frais", pass.verifyPass(token, T0) && pass.passIsFresh(token, T0));
ok("P2 valide pendant sa tranche (12 h) et la suivante, pas au-delà", pass.verifyPass(token, T0 + 11.9 * 3600e3) && pass.verifyPass(token, T0 + 23.9 * 3600e3) && !pass.verifyPass(token, T0 + 24.1 * 3600e3) && !pass.verifyPass(token, T0 + 36 * 3600e3));
ok("P3 après la tranche, le pass reste valide mais n'est plus frais (à renouveler)", (() => {
  const later = (Math.floor(T0 / 43200e3) + 1) * 43200e3 + 1000;
  return pass.verifyPass(token, later) && !pass.passIsFresh(token, later);
})());
ok("P4 falsification refusée : signature, tranche, forme", (() => {
  const [w, s] = token.split(".");
  const flipped = `${w}.${s.slice(0, -1)}${s.endsWith("0") ? "1" : "0"}`;
  return !pass.verifyPass(flipped, T0) && !pass.verifyPass(`${Number(w) + 1}.${s}`, T0 + 13 * 3600e3) && !pass.verifyPass("n'importe quoi", T0) && !pass.verifyPass("", T0) && !pass.verifyPass(null, T0) && !pass.verifyPass(`${w}.`, T0);
})());
ok("P5 une tranche future n'est jamais acceptée", !pass.verifyPass(pass.makePass(T0 + 48 * 3600e3), T0));
ok("P6 cookie lu dans l'en-tête Cookie", pass.passFromCookieHeader(`a=1; ${pass.PASS_COOKIE}=${token}; b=2`) === token && pass.passFromCookieHeader("a=1") === null && pass.passFromCookieHeader(null) === null && pass.passFromCookieHeader(`x${pass.PASS_COOKIE}=${token}`) === null);
ok("P7 le cookie est HttpOnly, SameSite=Lax, limité à /media", (() => {
  const o = pass.passCookieOptions();
  return o.httpOnly && o.sameSite === "lax" && o.path === "/media" && o.maxAge === 24 * 3600;
})());
ok("P8 la valeur ne contient pas le secret", !token.includes("x".repeat(8)));
ok("P9 aperçu signé : la bonne signature passe, une autre non", pass.verifyPreview(12, pass.signPreview(12)) && !pass.verifyPreview(13, pass.signPreview(12)) && !pass.verifyPreview(12, "0".repeat(16)) && !pass.verifyPreview(12, "zz"));

/* ---- R. Limite de débit ---- */
{
  const rl = new RateLimiter();
  const t = 10 * 60_000 + 5_000;
  let allowed = 0;
  for (let i = 0; i < 300; i++) if (rl.hit("a", 240, t).allowed) allowed++;
  ok("R1 240 demandes passent dans la minute, la suivante est refusée", allowed === 240 && !rl.hit("a", 240, t).allowed);
  const refused = rl.hit("a", 240, t);
  ok("R2 refus : Retry-After entre 1 et 60 s", refused.retryAfter >= 1 && refused.retryAfter <= 60, String(refused.retryAfter));
  ok("R3 une autre adresse n'est pas touchée", rl.hit("b", 240, t).allowed);
  ok("R4 limite 0 : jamais de refus", Array.from({ length: 1000 }, () => rl.hit("z", 0, t)).every((x) => x.allowed));
  ok("R5 la fenêtre glisse : deux minutes plus tard, tout repasse", rl.hit("a", 240, t + 120_000).allowed);
  const r2 = new RateLimiter();
  for (let i = 0; i < 240; i++) r2.hit("c", 240, 60_000 * 20 + 59_000);
  ok("R6 la minute suivante garde une part de la précédente (glissante, pas à guichet fermé)", (() => {
    let n = 0;
    while (r2.hit("c", 240, 60_000 * 21 + 1_000).allowed && n < 240) n++;
    return n > 0 && n < 20 && r2.hit("c", 240, 60_000 * 21 + 55_000).allowed;
  })());
  const r3 = new RateLimiter();
  for (let i = 0; i < MAX_KEYS * 1.5; i++) r3.hit(`ip${i}`, 10, 60_000 * 5);
  ok("R7 mémoire bornée", r3.size <= MAX_KEYS, String(r3.size));
  const r4 = new RateLimiter();
  for (let i = 0; i < 25_000; i++) r4.hit(`old${i}`, 10, 60_000 * 5);
  r4.hit("neuf", 10, 60_000 * 9);
  ok("R8 les entrées périmées sont purgées", r4.size < 25_000, String(r4.size));
}

/* ---- M. Médias ---- */
const H = "0123456789abcdef";
ok("M1 largeur lue dans la clé d'une variante", media.variantBoxOf(`img/${H}/1600.webp`) === 1600 && media.variantBoxOf(`vid/${H}/poster-960.webp`) === 960 && media.variantBoxOf(`doc/${H}/p2-480.avif`) === 480 && media.variantBoxOf(`crop/7/x1y2w3h4-${"a".repeat(20)}/2400.avif`) === 2400 && media.variantBoxOf(`vid/${H}/720.mp4`) === null && media.variantBoxOf("kit/abc.svg") === null);
ok("M2 au-delà de la taille maximale : refus ; en dessous : non ; animation : jamais", media.exceedsMaxWidth(`img/${H}/2400.webp`, 1600) && !media.exceedsMaxWidth(`img/${H}/1600.webp`, 1600) && !media.exceedsMaxWidth(`img/${H}/480.webp`, 960) && !media.exceedsMaxWidth(`img/${H}/9000.webp`, 960, true) && !media.exceedsMaxWidth(`vid/${H}/720.mp4`, 960));
ok("M3 clés protégées : images et vidéos oui ; kit, fichiers, PDF, sons non ; pages d'aperçu d'un PDF oui", media.isGuardedMedia(`img/${H}/480.webp`, "image") && media.isGuardedMedia(`vid/${H}/720.mp4`, "video") && media.isGuardedMedia("seed/a.svg", "image") && !media.isGuardedMedia("kit/0123456789abcdef.svg", undefined) && !media.isGuardedMedia(`doc/${H}/document.pdf`, "pdf") && !media.isGuardedMedia("fichiers/x.bin", "file") && !media.isGuardedMedia("sons/x.mp3", "audio") && media.isGuardedMedia(`doc/${H}/p1-480.webp`, "pdf"));
const file = (w, h, format, page) => ({ key: `img/${H}/${Math.max(w, h)}.${format}`, w, h, format, size: 1, ...(page ? { page } : {}) });
const variants = { v: 1, files: [480, 960, 1600, 2400].flatMap((w) => [file(w, Math.round(w * 0.66), "avif"), file(w, Math.round(w * 0.66), "webp")]) };
const lim = media.limitVariants(variants, 1600);
ok("M4 variantes publiques : au plus 1600, les deux formats", lim.files.length === 6 && lim.files.every((f) => f.w <= 1600) && lim.files.some((f) => f.format === "avif") && lim.files.some((f) => f.format === "webp"));
ok("M5 taille 2400 : rien n'est retiré (même objet)", media.limitVariants(variants, 2400) === variants);
ok("M6 taille 960 : plus grande variante 960", Math.max(...media.limitVariants(variants, 960).files.map((f) => f.w)) === 960);
ok("M7 une image dont toutes les variantes dépassent garde la plus petite (jamais sans source)", (() => {
  const big = { v: 1, files: [file(2400, 1600, "avif"), file(2400, 1600, "webp")] };
  const out = media.limitVariants(big, 960);
  return out.files.length === 2;
})());
ok("M8 une animation (bande WebP) est intacte", (() => {
  const a = { v: 1, files: [file(9000, 300, "webp")], anim: { frames: 30, fw: 300, fh: 300 } };
  return media.limitVariants(a, 960) === a;
})());
ok("M9 vidéo : les MP4 ne sont pas touchés, les affiches oui", (() => {
  const v = { v: 1, files: [{ key: `vid/${H}/720.mp4`, w: 1280, h: 720, format: "mp4", size: 1 }, { key: `vid/${H}/poster-960.webp`, w: 960, h: 540, format: "webp", size: 1 }, { key: `vid/${H}/poster-1600.webp`, w: 1600, h: 900, format: "webp", size: 1 }] };
  const out = media.limitVariants(v, 960);
  return out.files.some((f) => f.format === "mp4") && out.files.length === 2;
})());
ok("M10 recadrages : largeurs filtrées, la plus petite gardée au minimum", JSON.stringify(media.limitWidths([480, 960, 1600, 2400], 1600)) === "[480,960,1600]" && JSON.stringify(media.limitWidths([2400, 3600], 960)) === "[2400]" && JSON.stringify(media.limitWidths([480, 960], undefined)) === "[480,960]");
{
  const sign = () => "s".repeat(20);
  const url = (k) => `/media/${k}`;
  const rect = { x: 0, y: 0, w: 1, h: 0.5 };
  const unlimited = cropSources({ id: 1, width: 4000, height: 3000 }, rect, sign, url, null);
  const limited = cropSources({ id: 1, width: 4000, height: 3000 }, rect, sign, url, null, 1600);
  ok("M11 cropSources : sans réglage toutes les largeurs, avec réglage jusqu'à 1600 seulement", unlimited.sources.webp.includes("2400w") && !limited.sources.webp.includes("2400w") && limited.sources.webp.includes("1600w") && limited.sources.largest.w === 1600 && cropWidths(4000, 1500).includes(2400));
}
const hdr = (o) => ({ get: (n) => o[n.toLowerCase()] ?? null });
const own = media.ownHostsOf(hdr({ host: "internal:3000", "x-forwarded-host": "site.test" }), "https://site.test/");
ok("M12 hôtes du site : Host, X-Forwarded-Host et PUBLIC_BASE_URL", own.includes("internal:3000") && own.includes("site.test"));
ok("M13 hotlink : Sec-Fetch-Site cross-site + image/vidéo refusé", media.isHotlink(hdr({ "sec-fetch-site": "cross-site", "sec-fetch-dest": "image" }), own) && media.isHotlink(hdr({ "sec-fetch-site": "cross-site", "sec-fetch-dest": "video" }), own));
ok("M14 hotlink : Referer d'un autre site refusé, du site accepté, absent accepté", media.isHotlink(hdr({ referer: "https://autre.test/page" }), own) && !media.isHotlink(hdr({ referer: "https://site.test/fr/page" }), own) && !media.isHotlink(hdr({}), own));
ok("M15 hotlink : même site, navigation directe ou autre type de requête : accepté", !media.isHotlink(hdr({ "sec-fetch-site": "same-origin", "sec-fetch-dest": "image" }), own) && !media.isHotlink(hdr({ "sec-fetch-site": "none", "sec-fetch-dest": "document" }), own) && !media.isHotlink(hdr({ "sec-fetch-site": "cross-site", "sec-fetch-dest": "document" }), own));
ok("M16 hotlink : Referer illisible ignoré", !media.isHotlink(hdr({ referer: "pas une adresse" }), own));

/* ---- O. Aperçu de partage ---- */
ok("O1 dimensions de l'aperçu : 1200 × 630 au plus, rapport gardé, jamais agrandi", (() => {
  const a = previewSize(3000, 2000);
  const b = previewSize(800, 600);
  const c = previewSize(2000, 4000);
  return a.height === OG_HEIGHT && a.width === Math.round(3000 * (630 / 2000)) && b.width === 800 && b.height === 600 && c.height === OG_HEIGHT && c.width === 315 && OG_WIDTH === 1200;
})());
ok("O2 adresse de l'aperçu : /og/<id>-<signature>.jpg, vérifiable", (() => {
  const m = /^\/og\/(\d+)-([0-9a-f]{16})\.jpg$/.exec(previewUrl(42));
  return Boolean(m) && pass.verifyPreview(Number(m[1]), m[2]);
})());

/* ---- Relecture : preuve de visite, plages, recadrages, affiche pleine taille, purge ---- */
{
  const h = (o) => ({ get: (k) => o[k.toLowerCase()] ?? null });
  ok("V1 même origine + image, vidéo ou son : preuve de visite", ["image", "video", "audio"].every((d) => media.sameOriginVisit(h({ "sec-fetch-site": "same-origin", "sec-fetch-dest": d }))));
  ok("V2 même origine, destination vide : seulement avec une plage (lecture vidéo)", !media.sameOriginVisit(h({ "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty" })) && media.sameOriginVisit(h({ "sec-fetch-site": "same-origin", "sec-fetch-dest": "empty", range: "bytes=0-" })));
  ok("V3 autre site, document, ou en-têtes absents : pas une preuve", !media.sameOriginVisit(h({ "sec-fetch-site": "cross-site", "sec-fetch-dest": "image" })) && !media.sameOriginVisit(h({ "sec-fetch-site": "same-origin", "sec-fetch-dest": "document" })) && !media.sameOriginVisit(h({})));
  ok("V4 reprise de plage (début > 0) : détectée ; début 0, sans plage, plage de fin : non", media.isResumedRange("bytes=1000-") && media.isResumedRange("bytes=5-9") && !media.isResumedRange("bytes=0-") && !media.isResumedRange("bytes=0-99") && !media.isResumedRange(null) && !media.isResumedRange("bytes=-500"));
  ok("V5 recadrage : le côté le plus long compte (découpe haute)", media.cropLongSide(960, 1000, 3000) === 2880 && media.cropLongSide(960, 3000, 1000) === 960 && media.exceedsMaxWidth(`crop/7/x1y2w3h4-${"a".repeat(20)}/960.webp`, 1600, false, media.cropLongSide(960, 1000, 3000)));
  const tall = cropSources({ id: 1, width: 4000, height: 4000 }, { x: 0, y: 0, w: 0.5, h: 0.8 }, () => "s".repeat(20), (k) => `/media/${k}`, null, 1600);
  ok("V6 cropSources : une découpe haute ne propose pas de variante dont la hauteur dépasse la taille maximale", !/(1600|2400|3600|4800)w/.test(tall.sources.webp) && tall.sources.largest.h <= 1600, tall.sources.webp);
  ok("V7 affiche pleine taille d'une vidéo : refusée sous toute taille maximale, les affiches dimensionnées suivent la règle", media.exceedsMaxWidth(`vid/${H}/poster-full.webp`, 2400) && media.variantBoxOf(`vid/${H}/poster-full.webp`) > 100000);
  const vv = { v: 1, files: [{ key: `vid/${H}/poster-960.webp`, w: 960, h: 540, format: "webp", size: 1 }, { key: `vid/${H}/poster-full.webp`, w: 3840, h: 2160, format: "webp", size: 1 }] };
  const vlim = media.limitVariants(vv, 1600);
  ok("V8 limitVariants retire l'affiche pleine taille et garde la plus petite", vlim.files.length === 1 && vlim.files[0].key.endsWith("poster-960.webp"));
  const r = new RateLimiter();
  // Au-delà du seuil de purge dans une même fenêtre : un parcours complet au plus, la mémoire reste bornée.
  let scans = 0;
  const orig = r.purge.bind(r);
  r.purge = (w) => { scans++; return orig(w); };
  for (let i = 0; i < 30_000; i++) r.hit(`k${i}`, 10, 60_000 * 9);
  ok("R8 purge au plus une fois par fenêtre", scans <= 1, String(scans));
  const r2b = new RateLimiter();
  for (let i = 0; i < MAX_KEYS * 2; i++) r2b.hit(`m${i}`, 10, 60_000 * 9);
  ok("R9 plafond dur : mémoire bornée même sans changer de fenêtre", r2b.size <= MAX_KEYS, String(r2b.size));
  ok("S9 tailles proposées : 960, 1600, 2400 (variantes réellement produites)", JSON.stringify(MAX_WIDTHS) === "[960,1600,2400]" && !ProtectionSchema.safeParse({ ...PRESETS.open, maxWidth: 1200 }).success && ProtectionSchema.safeParse({ ...PRESETS.open, maxWidth: 960 }).success);
}

if (failures) {
  console.error(`test-protection140 : ${failures} échec(s)`);
  process.exit(1);
}
console.log("test-protection140 : OK");
