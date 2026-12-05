/**
 * Aide e2e : médiathèque Table lumineuse (lot R5). Le rafraîchissement qui suit une suppression peut refermer le volet de détail
 * pendant qu'on clique la vignette suivante : on rouvre jusqu'à ce que le détail et son « Utilisé dans… » restent affichés.
 */
export async function openFirstMediaDetail(page) {
  const detail = page.locator("[data-testid=media-detail]");
  const usage = detail.locator("[data-testid=media-usages], p.tl-meta:text('Nulle part pour l\\'instant.')").first();
  for (let attempt = 1; ; attempt++) {
    await page.locator("[data-testid=media-tile]").first().click();
    try {
      await usage.waitFor({ timeout: 8000 });
      return;
    } catch (e) {
      if (attempt >= 4) throw e;
      await page.waitForTimeout(800);
    }
  }
}

/**
 * Vide de la corbeille de la page Corbeille les médias dont le nom commence par `prefix` (« Supprimer définitivement »).
 * Un média supprimé reste à la corbeille : renvoyer le même fichier le retrouverait au lieu de le recréer (dédoublonnage par contenu).
 */
export async function purgeTrashedMedia(page, prefix) {
  await page.goto(new URL("/admin/corbeille", page.url()).href, { waitUntil: "networkidle" });
  const tiles = () => page.locator(`#panel-trash .a-media-tile[title^="${prefix}"]`);
  while (await tiles().count()) {
    await tiles().first().click();
    await page.locator("aside").getByRole("button", { name: "Supprimer définitivement" }).click();
    await page.locator("[data-testid=confirmation-definitive]").getByRole("button", { name: "Supprimer définitivement" }).click();
    await page.locator("[data-testid=confirmation-definitive]").waitFor({ state: "detached", timeout: 30000 });
    await page.reload({ waitUntil: "networkidle" });
  }
}
