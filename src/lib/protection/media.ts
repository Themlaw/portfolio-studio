/**
 * Règles d'accès aux médias publics (lot 140), module PUR : quelles clés sont protégées, taille maximale, affichage depuis un autre site.
 * La route /media applique ces décisions ; les exceptions (session admin) y sont vérifiées.
 */
import type { ImageVariants } from "@/lib/images/variants";

/**
 * Largeur (côté le plus long, en pixels) annoncée par la clé d'une variante, ou null (pas une variante dimensionnée) :
 * img/<hash>/<largeur>.<format>, vid/<hash>/poster-<largeur>.webp, doc/<hash>/p<n>-<largeur>.<format>, crop/…/<largeur>.<format>.
 */
export function variantBoxOf(key: string): number | null {
  const m =
    /^img\/[0-9a-f]{16}\/(\d{1,5})\.(?:avif|webp)$/.exec(key) ??
    /^vid\/[0-9a-f]{16}\/poster-(\d{3,4})\.webp$/.exec(key) ??
    /^doc\/[0-9a-f]{16}\/p\d{1,2}-(\d{3,4})\.(?:avif|webp)$/.exec(key) ??
    /^crop\/\d+\/[^/]+\/(\d{1,4})\.(?:avif|webp)$/.exec(key);
  return m ? Number(m[1]) : null;
}

/**
 * Le média est-il soumis au pass, à la limite de débit et au refus d'affichage extérieur ? Oui pour les images et les vidéos ;
 * non pour les éléments du kit de thème (nécessaires au rendu) et pour les fichiers, PDF et sons (liens de partage : ils ont leur
 * propre réglage de téléchargement).
 */
export function isGuardedMedia(key: string, kind: string | undefined): boolean {
  if (key.startsWith("kit/")) return false;
  if (kind === "file" || kind === "pdf" || kind === "audio") {
    // Les images d'aperçu des pages d'un PDF restent des images.
    return /^doc\/[0-9a-f]{16}\/p\d{1,2}-\d{3,4}\.(?:avif|webp)$/.test(key);
  }
  return true;
}

/** Variante plus grande que la taille maximale servie au public ? Une animation (bande d'images) n'a qu'une variante : jamais refusée. */
export function exceedsMaxWidth(key: string, max: number, anim = false): boolean {
  if (anim) return false;
  const box = variantBoxOf(key);
  return box !== null && box > max;
}

/**
 * Variantes publiques : celles qui tiennent dans `max`. Au moins une variante par format et par page est gardée (la plus petite) :
 * une image n'est jamais privée de toutes ses sources. Animation : intacte.
 */
export function limitVariants(variants: ImageVariants, max: number): ImageVariants {
  if (variants.anim) return variants;
  const smallest = new Map<string, string>();
  for (const f of variants.files) {
    if (f.format !== "avif" && f.format !== "webp") continue;
    const group = `${f.format}:${f.page ?? 0}`;
    const cur = smallest.get(group);
    const curFile = cur ? variants.files.find((x) => x.key === cur) : undefined;
    if (!curFile || Math.max(f.w, f.h) < Math.max(curFile.w, curFile.h)) smallest.set(group, f.key);
  }
  const files = variants.files.filter((f) => {
    if (f.format !== "avif" && f.format !== "webp") return true;
    const box = variantBoxOf(f.key);
    if (box === null || box <= max) return true;
    return smallest.get(`${f.format}:${f.page ?? 0}`) === f.key;
  });
  return files.length === variants.files.length ? variants : { ...variants, files };
}

/** Largeurs de recadrage servies : celles qui tiennent dans `max` (au moins la plus petite). */
export function limitWidths(widths: number[], max: number | undefined): number[] {
  if (max === undefined) return widths;
  const kept = widths.filter((w) => w <= max);
  return kept.length > 0 ? kept : widths.slice(0, 1);
}

/** Nom d'hôte d'une adresse (en-tête Referer ou Origin), ou null. */
function hostOf(value: string): string | null {
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
}

type HeaderGetter = { get(name: string): string | null };

/**
 * Affichage depuis un autre site (hotlink) : refusé quand le navigateur annonce une requête d'image ou de vidéo venue d'un autre
 * site (`Sec-Fetch-Site: cross-site` avec `Sec-Fetch-Dest: image|video`), ou quand le Referer est d'un autre hôte que le site.
 * Sans ces en-têtes (outil en ligne de commande, robot) : pas de refus ici, le pass visiteur décide.
 */
export function isHotlink(headers: HeaderGetter, ownHosts: string[]): boolean {
  const site = headers.get("sec-fetch-site");
  const dest = headers.get("sec-fetch-dest");
  if (site === "cross-site" && (dest === "image" || dest === "video")) return true;
  const referer = headers.get("referer");
  if (referer) {
    const host = hostOf(referer);
    if (host && !ownHosts.includes(host)) return true;
  }
  return false;
}

/** Hôtes du site : celui de la requête, celui annoncé par le proxy de confiance, et celui de PUBLIC_BASE_URL. */
export function ownHostsOf(headers: HeaderGetter, publicBase: string | undefined): string[] {
  const out = new Set<string>();
  const add = (v: string | null | undefined) => {
    if (v) for (const part of v.split(",")) if (part.trim()) out.add(part.trim().toLowerCase());
  };
  add(headers.get("host"));
  add(headers.get("x-forwarded-host"));
  if (publicBase) {
    const h = hostOf(publicBase);
    if (h) out.add(h);
  }
  return [...out];
}
