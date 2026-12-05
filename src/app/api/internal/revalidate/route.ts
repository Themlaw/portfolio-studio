/**
 * POST /api/internal/revalidate — réservé au processus lui-même (worker de
 * traitements) : invalide les étiquettes « media » et « projects » ; avec `settings: true` (purge de cadres), aussi « settings » et les
 * pages / planches nommées. Jeton
 * aléatoire propre au processus, comparé en temps constant ; sinon 404.
 */
import { timingSafeEqual } from "node:crypto";

import { revalidateTag } from "next/cache";

import { TAGS } from "@/lib/cache";
import { internalToken, INTERNAL_TOKEN_HEADER } from "@/lib/jobs/notify";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const given = Buffer.from(request.headers.get(INTERNAL_TOKEN_HEADER) ?? "");
  const expected = Buffer.from(internalToken());
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Not found", { status: 404 });
  }
  revalidateTag(TAGS.media, { expire: 0 });
  revalidateTag(TAGS.projects, { expire: 0 });
  const body = (await request.json().catch(() => null)) as { settings?: unknown; pages?: unknown; projects?: unknown } | null;
  if (body?.settings === true) {
    const ids = (v: unknown) => (Array.isArray(v) ? v.filter((n): n is number => Number.isInteger(n) && n > 0).slice(0, 500) : []);
    revalidateTag(TAGS.settings, { expire: 0 });
    for (const id of ids(body.pages)) revalidateTag(TAGS.page(id), { expire: 0 });
    for (const id of ids(body.projects)) revalidateTag(TAGS.project(id), { expire: 0 });
  }
  return new Response(null, { status: 204 });
}
