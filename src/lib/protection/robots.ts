/** Contenu de robots.txt d'après le réglage de protection (lot 140) : module pur, testable sans base. */
import type { MetadataRoute } from "next";

import { BLOCKED_AGENTS } from "./bots";
import type { Protection } from "./settings";

const PRIVATE_PATHS = ["/admin", "/api/"];

/**
 * Un groupe « Disallow: / » pour les robots de collecte déclarés ; si les images sont exclues des moteurs d'images, /media/ fermé au seul
 * robot d'images de Google (les autres robots gardent /media/ ouvert : les aperçus de liens en ont besoin). Un robot qui a son propre
 * groupe ignore le groupe « * » : les chemins privés y sont répétés.
 */
export function robotsFor(p: Protection, base: string): MetadataRoute.Robots {
  const rules: { userAgent: string | string[]; allow?: string | string[]; disallow?: string | string[] }[] = [];
  if (p.blockAiBots) rules.push({ userAgent: [...BLOCKED_AGENTS], disallow: "/" });
  if (p.noImageSearch) rules.push({ userAgent: "Googlebot-Image", disallow: ["/media/", ...PRIVATE_PATHS] });
  rules.push({ userAgent: "*", allow: "/", disallow: PRIVATE_PATHS });
  return { rules, sitemap: `${base}/sitemap.xml`, host: base };
}
