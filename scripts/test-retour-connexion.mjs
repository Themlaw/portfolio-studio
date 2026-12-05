#!/usr/bin/env node
/**
 * Retour à la page demandée après la connexion (`?retour=`) : la validation du chemin ne laisse passer qu'un chemin relatif de
 * l'admin, jamais une adresse externe ni la connexion/l'API (aucune redirection ouverte). Sans serveur.
 * Usage : node --import tsx scripts/test-retour-connexion.mjs   (inclus dans npm test)
 */
import { loginUrl, retourFromRequest, retourLabelKey, safeRetour } from "../src/lib/auth/retour.ts";

let failures = 0;
const ok = (label, pass, detail = "") => {
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${detail ? " — " + detail : ""}`);
  if (!pass) failures++;
};

const GOOD = ["/admin", "/admin/medias", "/admin/medias?q=a%20b", "/admin/pages/abc123/editer", "/admin/themes#haut", "/admin/liens/"];
ok("T1 chemins de l'admin gardés tels quels", GOOD.every((p) => safeRetour(p) === p), GOOD.map(safeRetour).join(" | "));

const EVIL = [
  "https://exemple.org", "http://exemple.org/admin", "//exemple.org", "//exemple.org/admin", "/\\exemple.org", "/admin\\..\\x", "\\\\exemple.org",
  "javascript:alert(1)", "data:text/html,x", "exemple.org", "admin/medias", "", "/", "/fr", "/administration", "/adminx", "/admin%2f..",
  "/admin/../fr", "/admin/./x", "/admin/%2e%2e/fr", "/admin/%2E%2E/x", "/admin/%2e/x", "/admin/a/../../fr", "/admin\n/x", "/admin/\r\nLocation: x", "/admin/ x", "/admin/é",
  "/admin/connexion", "/admin/connexion?retour=/admin", "/admin/api/x", "/admin/apercu/quitter", "/ADMIN/medias" ,
  "/admin/" + "a".repeat(600),
];
const bad = EVIL.map(safeRetour);
ok("T2 adresses externes, « // », antislash, schémas, segments « .. », connexion, API, aperçu → /admin", bad.every((p) => p === "/admin"), bad.map((p, i) => (p === "/admin" ? "" : `${EVIL[i]}→${p}`)).filter(Boolean).join(" | "));

ok("T3 valeurs qui ne sont pas du texte → /admin", [undefined, null, 42, {}, ["/admin/medias"]].every((v) => safeRetour(v) === "/admin"));

ok("T4 la requête mémorisée perd _rsc mais garde le reste", retourFromRequest("/admin/medias", "?_rsc=1abc&q=x") === "/admin/medias?q=x" && retourFromRequest("/admin/medias", "?_rsc=1abc") === "/admin/medias" && retourFromRequest("/admin/connexion", "") === "/admin");

ok("T5 loginUrl : retour encodé, expiree ajouté seulement si demandé", loginUrl("/admin/medias") === "/admin/connexion?retour=%2Fadmin%2Fmedias" && loginUrl("/admin/medias", true) === "/admin/connexion?retour=%2Fadmin%2Fmedias&expiree=1" && loginUrl(null, true) === "/admin/connexion?expiree=1" && loginUrl("//exemple.org") === "/admin/connexion" && loginUrl() === "/admin/connexion");

const decoded = new URL(loginUrl("/admin/medias?x=1&y=2"), "http://localhost").searchParams.get("retour");
ok("T6 le retour survit à l'aller-retour dans l'adresse (esperluette comprise)", decoded === "/admin/medias?x=1&y=2" && safeRetour(decoded) === decoded, String(decoded));

ok("T7 nom de la page de retour", retourLabelKey("/admin/medias") === "navMedia" && retourLabelKey("/admin/medias?x=1") === "navMedia" && retourLabelKey("/admin") === "navDashboard" && retourLabelKey("/admin/pages/x/editer") === "navPages" && retourLabelKey("/admin/inconnue") === null && retourLabelKey("//exemple.org") === "navDashboard");

if (failures) {
  console.error(`test-retour-connexion : ${failures} échec(s)`);
  process.exit(1);
}
console.log("test-retour-connexion : OK");
