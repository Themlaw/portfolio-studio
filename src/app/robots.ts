import type { MetadataRoute } from "next";

import { robotsFor } from "@/lib/protection/robots";
import { readStoredProtection } from "@/lib/protection/store";
import { publicBase } from "@/lib/seo";

/** Lu à chaque demande : PUBLIC_BASE_URL est une variable du conteneur, absente au build (sinon l'adresse par défaut serait figée dans le fichier). */
export const dynamic = "force-dynamic";

/** robots.txt d'après le réglage « Protection des images » (lot 140) : voir src/lib/protection/robots.ts. */
export default function robots(): MetadataRoute.Robots {
  return robotsFor(readStoredProtection(), publicBase());
}
