/**
 * Aide e2e : ouvrir l'éditeur de pages (placeBoard, publishBlocks) met le navigateur en « vue brouillon » : le site s'affiche alors comme
 * dans l'éditeur (contexte et année modifiables, boucles à l'arrêt). Pour vérifier ce que voit un visiteur, on quitte l'aperçu
 * comme le bouton « Quitter l'aperçu » (POST /admin/apercu/quitter), depuis une page de l'admin (même origine).
 */
export async function leavePreview(page, base) {
  if (!page.url().startsWith(`${base}/admin`)) await page.goto(`${base}/admin`, { waitUntil: "domcontentloaded" });
  await page.evaluate(() => fetch("/admin/apercu/quitter", { method: "POST", body: new URLSearchParams({ retour: "/admin" }), credentials: "same-origin", redirect: "manual" }).then(() => undefined));
}
