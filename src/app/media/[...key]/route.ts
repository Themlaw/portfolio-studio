/**
 * GET/HEAD /media/<clé> — médias servis depuis le stockage (MediaStorage).
 *
 * - Clés versionnées par hash de contenu : cache public d'un an, immuable.
 * - ETag + If-None-Match (comparaison faible : W/"…" accepté) → 304.
 * - Range (une seule plage) → 206 ; plage hors limites → 416. If-Range respecté.
 * - nosniff et CSP `default-src 'none'; style-src 'unsafe-inline'; sandbox`
 *   sur TOUS les médias : un fichier ouvert directement ne peut ni exécuter de
 *   script ni charger quoi que ce soit (SVG piégé, HTML déguisé…).
 * - `crop/<média>/<rect>-<signature>/<largeur>.<format>` : variante RECADRÉE, extraite de
 *   l'original à la demande (src/lib/images/crop-cache.ts) ; signature, largeur et file
 *   d'attente bornées (503 si pleine). Lecture seule, jamais d'écriture venue du client.
 * - PDF (bloc CV, doc/<hash>/document.pdf) : TOUJOURS en pièce jointe
 *   (Content-Disposition: attachment), jamais affiché dans le navigateur sur
 *   l'origine du site ; nom de fichier propre tiré de `?name=` réduit à
 *   [a-z0-9-] (« cv » sinon), jamais le nom du fichier envoyé.
 * - Protection des images (lot 140, docs/PROTECTION.md) : taille maximale servie au public (404 au-delà), refus d'affichage depuis un
 *   autre site (403), pass visiteur (403 sans le cookie posé par une page du site), limite de débit par IP (429 + Retry-After) ;
 *   la session admin passe toujours. En-têtes de refus d'indexation d'images et de réservation des droits de fouille de données.
 */
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";

import { isAdminRequest } from "@/lib/auth/guard";
import { readAuthConfig } from "@/lib/auth/config";
import { clientIpFromForwarded, ipBucket, normalizeIp } from "@/lib/auth/client-ip";
import { CROP_PREFIX, parseCropKey, rectKey, rectPixels, type CropRequest } from "@/lib/images/crop";
import { CropBusy, CropRejected, ensureCrop, verifyCrop } from "@/lib/images/crop-cache";
import { mediaHasDownloadLink } from "@/lib/edit/share-links";
import { findCropSource, findMediaByKey } from "@/lib/media";
import { attachmentHeader, fileAttachmentHeader } from "@/lib/pdf/limits";
import { cropLongSide, exceedsMaxWidth, isGuardedMedia, isHotlink, isResumedRange, ownHostsOf, sameOriginVisit } from "@/lib/protection/media";
import { passFromCookieHeader, verifyPass } from "@/lib/protection/pass";
import { mediaLimiter } from "@/lib/protection/rate";
import type { Protection } from "@/lib/protection/settings";
import { readProtection } from "@/lib/protection/store";
import { getStorage, isValidKey, type ByteRange } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ key: string[] }> };

const MEDIA_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";
const KIT_MIME: Record<string, string> = { svg: "image/svg+xml", avif: "image/avif", webp: "image/webp", png: "image/png" };

/** Comparaison faible des ETag (RFC 9110 §8.8.3.2) : on ignore le préfixe W/. */
function weakMatch(header: string, etag: string): boolean {
  const opaque = (t: string) => t.trim().replace(/^W\//, "");
  return header.split(",").some((t) => t.trim() === "*" || opaque(t) === opaque(etag));
}

/** Cache des médias : public et immuable ; « private » quand le pass visiteur est actif ou qu'une exemption a servi la demande (aucun cache partagé ne doit les resservir sans pass). */
function cacheControl(p: Protection, exempt = false): string {
  return p.visitorPass || exempt ? "private, max-age=86400" : "public, max-age=31536000, immutable";
}

/** En-têtes de refus d'indexation d'images (médias protégés seulement : pas les PDF ni les fichiers) et de réservation des droits de fouille de données. */
function protectionHeaders(headers: Headers, p: Protection, guarded: boolean) {
  if (p.noImageSearch && guarded) headers.set("X-Robots-Tag", "noindex, noimageindex");
  if (p.tdmReservation) headers.set("tdm-reservation", "1");
}

function refused(status: number, extra: Record<string, string> = {}) {
  return new Response(status === 403 ? "Forbidden" : status === 429 ? "Too many requests" : "Not found", {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", ...extra },
  });
}

type Gate = { blocked: Response | null; exempt: boolean };

/**
 * Protection des images (lot 140) : réponse de refus, ou null si la demande peut être servie. Ordre : taille maximale (404), affichage
 * depuis un autre site (403), pass visiteur (403) ou requête annoncée de même origine par le navigateur, limite de débit (429 ; les
 * reprises de lecture par plage n'y comptent pas). Deux exemptions, vérifiées en base seulement quand une règle refuse : la session
 * admin (médiathèque, éditeur, aperçus) et un média qui a un lien de partage actif avec téléchargement (fichier pleine taille).
 */
async function gate(request: Request, key: string, info: { kind?: string; anim?: boolean; mediaId?: number; longSide?: number }): Promise<Gate> {
  if (!isGuardedMedia(key, info.kind)) return { blocked: null, exempt: false };
  const p = readProtection();
  const h = request.headers;
  let verdict: Response | null = null;
  if (exceedsMaxWidth(key, p.maxWidth, info.anim, info.longSide)) verdict = refused(404);
  else if (!p.allowEmbedding && isHotlink(h, ownHostsOf(h, process.env.PUBLIC_BASE_URL))) verdict = refused(403);
  else if (p.visitorPass && !verifyPass(passFromCookieHeader(h.get("cookie"))) && !sameOriginVisit(h)) verdict = refused(403);
  else if (p.rateLimit > 0 && !isResumedRange(h.get("range"))) {
    // Sans adresse connue (accès direct, sans proxy), un seul compteur pour tous les visiteurs bloquerait des humains : pas de limite.
    const ip = clientIpFromForwarded(h.get("x-forwarded-for"), readAuthConfig().trustedProxyHops);
    if (ip) {
      const hit = mediaLimiter.hit(ipBucket(normalizeIp(ip)), p.rateLimit);
      if (!hit.allowed) verdict = refused(429, { "Retry-After": String(hit.retryAfter) });
    }
  }
  if (!verdict) return { blocked: null, exempt: false };
  if ((info.mediaId !== undefined && mediaHasDownloadLink(info.mediaId)) || (await isAdminRequest(h))) return { blocked: null, exempt: true };
  return { blocked: verdict, exempt: false };
}

function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" },
  });
}

/** Plage demandée : ByteRange, "unsatisfiable", ou null (en-tête absent ou ignoré). */
function parseRange(header: string | null, size: number): ByteRange | "unsatisfiable" | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null; // plusieurs plages ou syntaxe inconnue : réponse complète
  const [, a, b] = match;
  if (a === "" && b === "") return null;
  let start: number;
  let end: number;
  if (a === "") {
    const suffix = Number(b);
    if (suffix === 0) return "unsatisfiable";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === "" ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (start >= size || start > end) return "unsatisfiable";
  return { start, end };
}

const CROP_MIME = { avif: "image/avif", webp: "image/webp" } as const;

/** Variante recadrée : signature vérifiée AVANT tout accès au disque ou à sharp. */
async function serveCrop(request: Request, crop: CropRequest, head: boolean) {
  if (!verifyCrop(crop.mediaId, rectKey(crop.units), crop.sig)) return notFound();
  const source = findCropSource(crop.mediaId);
  if (!source) return notFound();
  // Taille maximale : on compare le côté le plus long de la variante recadrée (une découpe haute est limitée par sa hauteur).
  const px = rectPixels(crop.units, source.width, source.height);
  const { blocked, exempt } = await gate(request, `${CROP_PREFIX}${crop.mediaId}/${rectKey(crop.units)}-${crop.sig}/${crop.width}.${crop.format}`, {
    kind: "image",
    mediaId: crop.mediaId,
    longSide: cropLongSide(crop.width, px.w, px.h),
  });
  if (blocked) return blocked;
  const protect = readProtection();
  const etag = `"crop-${crop.mediaId}-${rectKey(crop.units)}-${crop.width}-${crop.format}"`;
  const headers = new Headers({
    "Content-Type": CROP_MIME[crop.format],
    ETag: etag,
    "Cache-Control": cacheControl(protect, exempt),
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": MEDIA_CSP,
  });
  protectionHeaders(headers, protect, true);
  const inm = request.headers.get("if-none-match");
  if (inm && weakMatch(inm, etag)) return new Response(null, { status: 304, headers });
  let out: { file: string; size: number };
  try {
    out = await ensureCrop(source, crop.units, crop.width, crop.format);
  } catch (error) {
    if (error instanceof CropBusy) {
      return new Response("Busy", { status: 503, headers: { "Retry-After": "2", "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
    }
    if (error instanceof CropRejected) return notFound();
    console.error(`[crop] média ${crop.mediaId} : génération impossible`, error);
    return new Response("Error", { status: 500, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
  }
  headers.set("Content-Length", String(out.size));
  if (head) return new Response(null, { status: 200, headers });
  return new Response(Readable.toWeb(createReadStream(out.file)) as ReadableStream, { status: 200, headers });
}

async function serve(request: Request, { params }: Params, head: boolean) {
  const key = (await params).key.join("/");
  if (!isValidKey(key)) return notFound();
  if (key.startsWith(CROP_PREFIX)) {
    const crop = parseCropKey(key);
    return crop ? serveCrop(request, crop, head) : notFound();
  }

  // Éléments du kit de thème : contenu adressé (kit/<hash>.<ext>), produit par le
  // pipeline du kit ; type d'après l'extension, mêmes en-têtes que les médias.
  const kit = /^kit\/[0-9a-f]{16}\.(svg|avif|webp|png)$/.exec(key);
  const row = kit ? null : findMediaByKey(key);
  if (!kit && (!row || row.status !== "ready")) return notFound();
  const mime = kit ? KIT_MIME[kit[1]] : row!.mime;
  const isFile = !kit && row?.kind === "file";
  const isAudio = !kit && row?.kind === "audio";

  const storage = getStorage();
  const stat = await storage.stat(key);
  if (!stat) return notFound();
  const { blocked, exempt } = await gate(request, key, { kind: kit ? "kit" : row?.kind, anim: row?.anim, mediaId: row?.id });
  if (blocked) return blocked;
  const protect = readProtection();

  const etag = `"${key}"`;
  const headers = new Headers({
    "Content-Type": mime,
    "Accept-Ranges": "bytes",
    ETag: etag,
    "Cache-Control": cacheControl(protect, exempt),
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": MEDIA_CSP,
  });
  protectionHeaders(headers, protect, isGuardedMedia(key, kit ? "kit" : row?.kind));

  if (mime === "application/pdf") {
    headers.set("Content-Disposition", attachmentHeader(new URL(request.url).searchParams.get("name") ?? ""));
    // Jamais rendu par le visualiseur intégré du navigateur, même ouvert dans un cadre.
    headers.set("X-Frame-Options", "DENY");
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
  }
  if (isFile) {
    headers.set("Content-Type", "application/octet-stream");
    const rawName = new URL(request.url).searchParams.get("name") ?? "";
    headers.set("Content-Disposition", fileAttachmentHeader(rawName, row?.originalName ?? null));
    headers.set("X-Frame-Options", "DENY");
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
  }
  if (isAudio) {
    const url = new URL(request.url);
    const dl = url.searchParams.get("dl") === "1" || url.searchParams.get("download") === "1";
    if (dl) {
      const rawName = url.searchParams.get("name") ?? "";
      headers.set("Content-Disposition", fileAttachmentHeader(rawName, row?.originalName ?? null));
      headers.set("X-Frame-Options", "DENY");
      headers.set("Cross-Origin-Resource-Policy", "same-origin");
    }
  }

  const inm = request.headers.get("if-none-match");
  if (inm && weakMatch(inm, etag)) {
    return new Response(null, { status: 304, headers });
  }

  const ifRange = request.headers.get("if-range");
  const rangeAllowed = !ifRange || ifRange === etag;
  const range = rangeAllowed ? parseRange(request.headers.get("range"), stat.size) : null;

  if (range === "unsatisfiable") {
    headers.set("Content-Range", `bytes */${stat.size}`);
    return new Response(null, { status: 416, headers });
  }

  if (range) {
    headers.set("Content-Range", `bytes ${range.start}-${range.end}/${stat.size}`);
    headers.set("Content-Length", String(range.end - range.start + 1));
    if (head) return new Response(null, { status: 206, headers });
    const stream = await storage.getStream(key, range);
    return new Response(Readable.toWeb(stream) as ReadableStream, { status: 206, headers });
  }

  headers.set("Content-Length", String(stat.size));
  if (head) return new Response(null, { status: 200, headers });
  const stream = await storage.getStream(key);
  return new Response(Readable.toWeb(stream) as ReadableStream, { status: 200, headers });
}

export function GET(request: Request, ctx: Params) {
  return serve(request, ctx, false);
}

export function HEAD(request: Request, ctx: Params) {
  return serve(request, ctx, true);
}
