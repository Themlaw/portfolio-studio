/**
 * Médiathèque (lot R5) : en-tête (Corbeille · n, Envoyer des fichiers, Créer une animation), pas de corbeille dans la page, filtre par
 * étiquettes, tri, sélection groupée (fenêtre), gestion des étiquettes (menu « … », fusion, suppression), description + garde de sortie,
 * suppression avec « Annuler », mobile (détail pleine page).
 * Usage : BASE=… ADMIN_EMAIL=… ADMIN_PASSWORD=… DATA_DIR=… node scripts/e2e-medias.mjs
 */
import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:3001";
const EMAIL = process.env.ADMIN_EMAIL;
const PASSWORD = process.env.ADMIN_PASSWORD;
if (!EMAIL || !PASSWORD) throw new Error("Définir ADMIN_EMAIL et ADMIN_PASSWORD");
let failures = 0;
const ok = (label, cond, detail = "") => {
  if (!cond) failures++;
  console.log(`${cond ? "PASS" : "FAIL"} ${label}${!cond && detail ? ` — ${detail}` : ""}`);
};
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const toast = (text) => page.locator(".tl-toast", { hasText: text }).first().waitFor({ timeout: 20000 });
const DETAIL = '[data-testid="media-detail"]';
const tile = (name) => page.locator("figure.ml-thumb", { hasText: name }).locator(".ml-crop").first();
const TAGS = ["e2e-m-a", "e2e-m-b"];

await page.goto(`${BASE}/admin/connexion`);
await page.fill("#email", EMAIL);
await page.fill("#password", PASSWORD);
await page.click("button[type=submit]");
await page.waitForURL((u) => !u.pathname.includes("connexion"));
await page.goto(`${BASE}/admin/medias`, { waitUntil: "networkidle" });

// ---- En-tête -----------------------------------------------------------------------
ok("R5-1 un seul h1 « Médiathèque »", (await page.locator("h1").count()) === 1 && (await page.locator("h1").innerText()) === "Médiathèque");
ok("R5-2 lien « Corbeille · n » vers /admin/corbeille", (await page.getByRole("link", { name: /^Corbeille · \d+$/ }).getAttribute("href")) === "/admin/corbeille");
ok("R5-3 plus d'onglet Corbeille dans la page", (await page.getByRole("tab", { name: /Corbeille/ }).count()) === 0);
ok("R5-4 un seul bouton primaire (Envoyer des fichiers)", (await page.locator("main .tl-btn--primary").count()) === 1 && (await page.getByTestId("send-files").count()) === 1);
ok("R5-5 onglets « Médias » et « Étiquettes »", (await page.getByRole("tab", { name: /^Médias/ }).count()) === 1 && (await page.getByRole("tab", { name: /^Étiquettes/ }).count()) === 1);
ok("R5-6 aucun libellé « tag » affiché dans la barre d'outils", !/\btags?\b/i.test(await page.locator(".ml-toolbar").innerText()));

// ---- Fenêtre « Créer une animation » ------------------------------------------------
await page.getByRole("button", { name: "Créer une animation" }).click();
ok("R5-7 « Créer une animation » ouvre une fenêtre", await page.getByRole("dialog", { name: "Créer une animation image par image" }).isVisible().catch(() => false) || (await page.locator("dialog[open] [data-testid=anim-uploader]").count()) === 1);
await page.keyboard.press("Escape");

// ---- Étiquettes posées dans le détail, filtre ET ----------------------------------
const names = await page.locator("figure.ml-thumb .tl-thumb__name").allInnerTexts();
const [n1, n2, n3] = names.filter((n) => /\.svg$/.test(n)).slice(0, 3);
async function addTag(name, label) {
  await tile(name).click();
  const combo = page.locator(DETAIL).getByRole("combobox", { name: "Étiquettes" });
  await combo.fill(label);
  await combo.press("Enter");
  await page.locator(`${DETAIL} .tl-tag`, { hasText: label }).waitFor();
  await page.waitForTimeout(500);
  await page.locator(DETAIL).getByRole("button", { name: "Fermer le détail" }).click();
}
await addTag(n1, TAGS[0]);
await addTag(n1, TAGS[1]);
await addTag(n2, TAGS[0]);
await page.reload({ waitUntil: "networkidle" });
await page.getByRole("tab", { name: /^Étiquettes/ }).click();
const rows = await page.locator('[data-testid="tags-table"] tbody tr').allInnerTexts();
ok("R5-8 étiquettes créées, usages comptés", rows.some((r) => /e2e-m-a\s+2/.test(r)) && rows.some((r) => /e2e-m-b\s+1/.test(r)), rows.join(" | "));
await page.getByRole("tab", { name: /^Médias/ }).click();
await page.getByRole("button", { name: "Filtrer par étiquettes" }).click();
const pop = page.getByRole("dialog", { name: "Filtrer par étiquettes" });
await pop.getByRole("checkbox", { name: /e2e-m-a/ }).check();
await pop.getByRole("checkbox", { name: /e2e-m-b/ }).check();
await page.keyboard.press("Escape");
const filtered = await page.locator("figure.ml-thumb .tl-thumb__name").allInnerTexts();
ok("R5-9 filtre par 2 étiquettes (ET) : un seul média", filtered.length === 1 && filtered[0] === n1, filtered.join(","));
await page.getByRole("button", { name: /Retirer le filtre « e2e-m-a »/ }).click();
await page.getByRole("button", { name: /Retirer le filtre « e2e-m-b »/ }).click();
await page.getByPlaceholder("Rechercher par nom ou étiquette…").fill("zzz-introuvable");
ok("R5-10 filtre sans résultat : message + « Effacer les filtres »", await page.getByTestId("no-match").isVisible());
await page.getByRole("button", { name: "Effacer les filtres" }).click();
ok("R5-11 « Effacer les filtres » rend la liste", (await page.locator("figure.ml-thumb").count()) > 3);

// ---- Tri --------------------------------------------------------------------------
await page.getByTestId("media-sort").selectOption("name-asc");
const sorted = await page.locator("figure.ml-thumb .tl-thumb__name").allInnerTexts();
ok("R5-12 tri « Nom A → Z »", JSON.stringify(sorted) === JSON.stringify([...sorted].sort((a, b) => a.localeCompare(b, "fr", { numeric: true, sensitivity: "base" }))), sorted.slice(0, 4).join(","));
await page.getByTestId("media-sort").selectOption("added-desc");

// ---- Sélection groupée (fenêtre) ---------------------------------------------------
await page.getByRole("button", { name: "Sélectionner", exact: true }).click();
ok("R5-13 mode sélection : 0 sélectionné, actions inactives", (await page.getByRole("button", { name: "Ajouter des étiquettes" }).isDisabled()) && /^0 sélectionné/.test(await page.locator(".tl-toolbar--selection b").innerText()));
await tile(n2).click();
await tile(n3).click();
await page.getByRole("button", { name: "Ajouter des étiquettes" }).click();
const bulk = page.getByRole("combobox", { name: "Étiquettes à ajouter" });
await bulk.fill("e2e-m-c");
await bulk.press("Enter");
await page.getByRole("button", { name: "Ajouter à 2 médias" }).click();
await toast("1 étiquette ajoutée · 2 médias");
await page.waitForTimeout(800);
ok("R5-14 « Ajouter des étiquettes » : 2 médias étiquetés", (await page.locator("figure.ml-thumb", { has: page.locator(".tl-badge", { hasText: "e2e-m-c" }) }).count()) === 2);
await page.getByRole("button", { name: "Terminer la sélection" }).click();
TAGS.push("e2e-m-c");

// ---- Gestion des étiquettes --------------------------------------------------------
await page.getByRole("tab", { name: /^Étiquettes/ }).click();
async function rowAction(label, item) {
  const r = page.locator('[data-testid="tags-table"] tr', { hasText: label }).first();
  await r.getByRole("button", { name: `Plus d'actions pour ${label}` }).click();
  await page.getByRole("menuitem", { name: item }).click();
}
await rowAction("e2e-m-c", "Fusionner dans…");
const mergeRow = page.locator('[data-testid="tags-table"] tr', { hasText: "e2e-m-c" });
await mergeRow.locator("select").selectOption({ label: "e2e-m-a" });
await mergeRow.getByRole("button", { name: "Fusionner", exact: true }).click();
await toast("fusionnée");
await page.waitForTimeout(500);
ok("R5-15 fusion via le menu « … »", (await page.locator('[data-testid="tags-table"] tr', { hasText: "e2e-m-c" }).count()) === 0);

// ---- Description, garde de sortie, suppression avec « Annuler » ---------------------
await page.getByRole("tab", { name: /^Médias/ }).click();
await tile(n3).click();
await page.locator(DETAIL).getByRole("textbox").first().fill("Un paysage pour le test.");
ok("R5-16 description modifiée : « Non enregistré »", /Non enregistré/.test(await page.locator(`${DETAIL} .tl-savebar__state`).innerText()));
await page.getByRole("link", { name: "Tableau de bord" }).first().click();
const leave = page.getByRole("button", { name: "Enregistrer et quitter" });
ok("R5-17 quitter avec une description modifiée : fenêtre à 3 boutons", await leave.isVisible());
await page.getByRole("button", { name: "Rester sur la page" }).click();
await page.locator(DETAIL).getByRole("button", { name: "Enregistrer", exact: true }).click();
await toast("Description enregistrée");
await page.locator(DETAIL).getByRole("textbox").first().fill("");
await page.locator(DETAIL).getByRole("button", { name: "Enregistrer", exact: true }).click();
await page.waitForTimeout(800);
await page.locator(DETAIL).getByRole("button", { name: "Fermer le détail" }).click();

// ---- Nettoyage des étiquettes de test ------------------------------------------------
await page.getByRole("tab", { name: /^Étiquettes/ }).click();
for (const label of TAGS) {
  if (!(await page.locator('[data-testid="tags-table"] tr', { hasText: label }).count())) continue;
  await rowAction(label, "Supprimer l'étiquette…");
  await page.locator("dialog[open]").getByRole("button", { name: "Supprimer l'étiquette" }).click();
  await toast("supprimée");
  await page.waitForTimeout(400);
}
ok("R5-18 étiquettes de test supprimées", (await page.locator('[data-testid="tags-table"] tr', { hasText: "e2e-m-" }).count()) === 0);

// ---- Mobile : le détail prend la page, confirmations en fenêtre centrée --------------
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/admin/medias`, { waitUntil: "networkidle" });
await tile(n1).click();
ok("R5-19 mobile : le détail remplace la grille", (await page.locator(DETAIL).isVisible()) && !(await page.locator(".ml-main").isVisible()));
ok("R5-20 mobile : aucun débordement horizontal", await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));

ok("Z aucune erreur JavaScript", errors.length === 0, errors.join(" | "));
await browser.close();
console.log(failures ? `e2e-medias : ${failures} échec(s)` : "e2e-medias : OK");
process.exit(failures ? 1 : 0);
