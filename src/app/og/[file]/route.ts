/**
 * GET /og/<média>-<signature>.jpg — image d'aperçu de partage (lot 140).
 *
 * Les réseaux sociaux et les messageries (aperçu d'un lien collé) ne passent pas par une page du site : elles ne portent pas le pass
 * visiteur. Cette route sert donc une petite image (1200 × 630 au plus, JPEG) SANS pass ni limite de débit. L'adresse est signée par le
 * site (seules les images de partage qu'il annonce sont servies) ; les robots d'aperçu ne sont pas dans la liste des robots bloqués.
 */
import sharp from "sharp";

import { findPreviewSource } from "@/lib/media";
import { OG_HEIGHT, OG_WIDTH } from "@/lib/protection/preview";
import { verifyPreview } from "@/lib/protection/pass";
import { readProtection } from "@/lib/protection/store";
import { getStorage } from "@/lib/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Params = { params: Promise<{ file: string }> };

const text = (status: number, body: string, extra: Record<string, string> = {}) =>
  new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store", ...extra } });

/** Petite mémoire des aperçus fabriqués (les robots reviennent souvent sur la même image). */
const MAX_CACHED = 48;
const cache = new Map<string, Buffer>();
let running = 0;
const MAX_RUNNING = 2;

async function readAll(key: string): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of await getStorage().getStream(key)) chunks.push(Buffer.from(chunk as Buffer));
  return Buffer.concat(chunks);
}

export async function GET(request: Request, { params }: Params) {
  const m = /^([1-9]\d{0,8})-([0-9a-f]{16})\.jpg$/.exec((await params).file);
  if (!m || !verifyPreview(Number(m[1]), m[2])) return text(404, "Not found");
  const id = Number(m[1]);
  const source = findPreviewSource(id);
  if (!source) return text(404, "Not found");
  const etag = `"og-${id}-${source.key}"`;
  const p = readProtection();
  const headers = new Headers({ "Content-Type": "image/jpeg", ETag: etag, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" });
  if (p.noImageSearch) headers.set("X-Robots-Tag", "noindex, noimageindex");
  if (p.tdmReservation) headers.set("tdm-reservation", "1");
  if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  let body = cache.get(etag);
  if (!body) {
    if (running >= MAX_RUNNING) return text(503, "Busy", { "Retry-After": "2" });
    running++;
    try {
      const input = await readAll(source.key);
      body = await sharp(input, { limitInputPixels: 40_000_000 })
        .flatten({ background: { r: 255, g: 255, b: 255 } })
        .resize({ width: OG_WIDTH, height: OG_HEIGHT, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 82 })
        .toBuffer();
    } catch (error) {
      console.error(`[og] média ${id} : aperçu impossible`, error);
      return text(500, "Error");
    } finally {
      running--;
    }
    if (cache.size >= MAX_CACHED) cache.delete(cache.keys().next().value as string);
    cache.set(etag, body);
  }
  headers.set("Content-Length", String(body.length));
  return new Response(request.method === "HEAD" ? null : new Uint8Array(body), { status: 200, headers });
}

export const HEAD = GET;
