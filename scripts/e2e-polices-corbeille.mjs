#!/usr/bin/env node
/**
 * Polices : corbeille (A4, lot R8), UN chromium. Serveur requis, une connexion. Les polices sont posées en base (fichiers factices :
 * le téléchargement Google n'est pas utile ici) et retirées à la fin.
 *  A. Page Polices : une ligne par famille, « Supprimer » sur les inutilisées.
 *  B. Supprimer = corbeille : la ligne part, « Annuler » (toast 10 s) la rend, le lien « Corbeille · 1 » apparaît.
 *  C. Une police à la corbeille est toujours servie par le site public (feuille @font-face, fichier), absente de la liste.
 *  D. Corbeille : la section Polices, « Restaurer » rend la police à la page Polices.
 *  E. « Supprimer définitivement » : confirmation, la famille et son fichier partent, le site ne la sert plus.
 * Usage : ADMIN_EMAIL=… ADMIN_PASSWORD=… DATA_DIR=… BASE=… node scripts/e2e-polices-corbeille.mjs
 */
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

import { chromium } from "playwright";

import { login, q1, sql, waitFor } from "./lib/grille31d.mjs";
import { gotoIdle } from "./lib/idle.mjs";

const BASE = process.env.BASE ?? "http://localhost:3001";
const DATA = process.env.DATA_DIR;
let failures = 0;
const ok = (label, cond, detail = "") => {
  if (!cond) failures++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${!cond && detail ? ` — ${detail}` : ""}`);
};

const face = (file, weight = 400) => ({ weight, italic: false, subset: "latin", file, range: "U+0000-00FF", bytes: 120000 });
const FILES = { Caveat: "c0ffee1100000001.woff2", Lora: "c0ffee1100000002.woff2", Pacifico: "c0ffee1100000003.woff2" };
const LIB = { Caveat: [face(FILES.Caveat)], Lora: [face(FILES.Lora)], Pacifico: [face(FILES.Pacifico)] };
mkdirSync(path.join(DATA, "fonts"), { recursive: true });
for (const f of Object.values(FILES)) writeFileSync(path.join(DATA, "fonts", f), "woff2-factice");
const put = (key, value) => sql((db) => db.prepare("insert into settings (key, value) values (?, ?) on conflict(key) do update set value = excluded.value").run(key, JSON.stringify(value)));
const drop = (...keys) => sql((db) => keys.forEach((k) => db.prepare("delete from settings where key = ?").run(k)));
const lib = () => JSON.parse(q1("select value from settings where key = 'fontLibrary'")?.value ?? "{}");
const trash = () => JSON.parse(q1("select value from settings where key = 'fontTrash'")?.value ?? "{}");
put("fontLibrary", LIB);
drop("fontTrash", "fontLeases");

const browser = await chromium.launch({ args: ["--disable-gpu", "--renderer-process-limit=2", "--disable-extensions"] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
await login(page, BASE);
const publicCss = async () => (await (await fetch(`${BASE}/fr`)).text()).includes('font-family:"Caveat"');
const fontStatus = async () => (await fetch(`${BASE}/fonts/${FILES.Caveat}`)).status;

try {
  await gotoIdle(page, `${BASE}/admin/polices`);
  const rows = page.locator("[data-font]");
  ok("A1 une ligne par famille", (await rows.count()) === 3);
  ok("A2 « Supprimer » sur chaque police inutilisée", (await page.locator("[data-font] button", { hasText: "Supprimer" }).count()) === 3);
  ok("A3 pas de lien chiffré « Corbeille · n » quand la corbeille des polices est vide", (await page.locator('.tl-pagehead a[href="/admin/corbeille"]').innerText()).trim() === "Corbeille");
  ok("C0 avant : le site sert le fichier de la police", (await fontStatus()) === 200);

  await page.locator('[data-font="Caveat"] button', { hasText: "Supprimer" }).click();
  const dlg = page.locator("dialog[open]");
  ok("B1 la fenêtre dit « Corbeille » et « 30 jours »", /Corbeille/.test((await dlg.textContent()) ?? "") && /30 jours/.test((await dlg.textContent()) ?? ""));
  await dlg.getByRole("button", { name: "Mettre à la corbeille" }).click();
  ok("B2 la ligne part de la page", await waitFor(async () => (await page.locator('[data-font="Caveat"]').count()) === 0, 20000));
  ok("B3 à la corbeille (date) et toujours dans la bibliothèque", trash().Caveat > 0 && Boolean(lib().Caveat));
  ok("B4 « Annuler » proposé", (await page.getByRole("button", { name: "Annuler" }).count()) >= 1);
  await page.getByRole("button", { name: "Annuler" }).first().click();
  ok("B5 « Annuler » restaure : la ligne revient, plus de corbeille", (await waitFor(async () => (await page.locator('[data-font="Caveat"]').count()) === 1, 20000)) && !trash().Caveat);

  await page.locator('[data-font="Caveat"] button', { hasText: "Supprimer" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Mettre à la corbeille" }).click();
  await waitFor(() => Boolean(trash().Caveat), 20000);
  await page.reload({ waitUntil: "networkidle" });
  ok("B6 en-tête : « Corbeille · 1 »", (await page.locator('.tl-pagehead a[href="/admin/corbeille"]').innerText()).includes("Corbeille · 1"));
  ok("C1 à la corbeille, la police est toujours servie par le site (feuille et fichier)", (await publicCss()) && (await fontStatus()) === 200);

  await gotoIdle(page, `${BASE}/admin/corbeille`);
  ok("D1 la Corbeille montre la section Polices avec Caveat", (await page.locator('[data-testid="corbeille-ligne"][data-kind="font"]').count()) === 1 && /Caveat/.test((await page.locator('[data-testid="corbeille-ligne"][data-kind="font"]').textContent()) ?? ""));
  await page.locator('[data-testid="font-restore"]').click();
  ok("D2 Restaurer : la police sort de la corbeille", await waitFor(() => !trash().Caveat, 20000));
  await gotoIdle(page, `${BASE}/admin/polices`);
  ok("D3 … et revient dans la page Polices", (await page.locator('[data-font="Caveat"]').count()) === 1);

  await page.locator('[data-font="Caveat"] button', { hasText: "Supprimer" }).click();
  await page.locator("dialog[open]").getByRole("button", { name: "Mettre à la corbeille" }).click();
  await waitFor(() => Boolean(trash().Caveat), 20000);
  await gotoIdle(page, `${BASE}/admin/corbeille`);
  await page.locator('[data-kind="font"] [data-testid="menu-corbeille"]').click(); // « Supprimer définitivement » est dans le menu « … »
  await page.locator('[data-testid="font-purge"]').click();
  const d2 = page.locator("dialog[open]");
  ok("E1 la confirmation nomme la police et dit que les fichiers sont effacés", /Caveat/.test((await d2.textContent()) ?? "") && /effacés/.test((await d2.textContent()) ?? ""));
  await d2.getByRole("button", { name: "Supprimer définitivement" }).click();
  ok("E2 la famille quitte la bibliothèque et la corbeille", await waitFor(() => !lib().Caveat && !trash().Caveat, 20000));
  ok("E3 son fichier est effacé", !existsSync(path.join(DATA, "fonts", FILES.Caveat)));
  ok("E4 le site ne la sert plus", !(await publicCss()) && (await fontStatus()) === 404);
  ok("E5 les autres polices sont intactes", Boolean(lib().Lora) && Boolean(lib().Pacifico) && existsSync(path.join(DATA, "fonts", FILES.Lora)));
  ok("Z aucune erreur JavaScript de page", errors.length === 0, errors.slice(0, 3).join(" | "));
} finally {
  drop("fontLibrary", "fontTrash", "fontLeases");
  for (const f of Object.values(FILES)) rmSync(path.join(DATA, "fonts", f), { force: true });
  await browser.close();
}
console.log(failures ? `\n${failures} ÉCHEC(S)` : "\nTOUT PASSE");
process.exit(failures ? 1 : 0);
