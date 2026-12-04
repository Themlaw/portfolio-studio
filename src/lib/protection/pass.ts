/**
 * Pass visiteur (lot 140) : cookie signé qui prouve qu'une page du site a été ouverte avant l'image.
 *
 * Valeur : `<fenêtre>.<signature>`. La fenêtre est un numéro de tranche de 12 h ; la signature est un HMAC-SHA256 de ce numéro, avec
 * une clé DÉRIVÉE de BETTER_AUTH_SECRET (jamais le secret lui-même, jamais écrit). Un pass est accepté pendant sa tranche et la
 * suivante (de 12 à 24 h). Une adresse d'image copiée dans un autre navigateur, ou une liste d'adresses aspirée sans passer par une page,
 * n'en porte pas. Module sans accès base (proxy et routes).
 */
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { devSecret } from "@/lib/auth/dev-secret";
import { isDevMode } from "@/lib/dev-mode";

export const PASS_COOKIE = "media-pass";
/** Chemin du cookie : il ne part qu'avec les requêtes de médias. */
export const PASS_PATH = "/media";
export const WINDOW_SECONDS = 12 * 3600;
/** Durée de vie du cookie : deux tranches (la signature d'une tranche vaut aussi pour la suivante). */
export const PASS_MAX_AGE = 2 * WINDOW_SECONDS;

const SIG_HEX = 32;

// Mémorisé sur globalThis : le proxy et les routes peuvent être des modules distincts d'un même processus.
type Memo = { fallback?: string };
const memo = ((globalThis as { __passMemo?: Memo }).__passMemo ??= {});

/** Secret de base : BETTER_AUTH_SECRET ; en développement explicite, un secret de dev ; sinon un secret aléatoire du processus. */
function baseSecret(): string {
  const env = process.env.BETTER_AUTH_SECRET;
  if (env) return env;
  if (isDevMode()) return devSecret("media-pass");
  return (memo.fallback ??= randomBytes(32).toString("hex"));
}

const derive = (purpose: string) => createHmac("sha256", baseSecret()).update(`protection140:${purpose}`).digest();

export const windowOf = (nowMs: number): number => Math.floor(nowMs / 1000 / WINDOW_SECONDS);

const sign = (win: number): string => createHmac("sha256", derive("pass")).update(String(win)).digest("hex").slice(0, SIG_HEX);

/** Valeur du cookie pour l'instant donné. */
export function makePass(nowMs: number = Date.now()): string {
  const win = windowOf(nowMs);
  return `${win}.${sign(win)}`;
}

function equal(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Pass valide : bonne signature, tranche courante ou précédente. */
export function verifyPass(value: string | null | undefined, nowMs: number = Date.now()): boolean {
  if (!value) return false;
  const m = /^(\d{1,9})\.([0-9a-f]{32})$/.exec(value);
  if (!m) return false;
  const win = Number(m[1]);
  const now = windowOf(nowMs);
  if (win !== now && win !== now - 1) return false;
  return equal(sign(win), m[2]);
}

/** Le pass est de la tranche courante : inutile de le renouveler. */
export function passIsFresh(value: string | null | undefined, nowMs: number = Date.now()): boolean {
  return verifyPass(value, nowMs) && Number(value!.split(".")[0]) === windowOf(nowMs);
}

/** Lit le cookie de pass dans un en-tête `Cookie`. */
export function passFromCookieHeader(header: string | null | undefined): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === PASS_COOKIE) return part.slice(i + 1).trim();
  }
  return null;
}

/** Cookie à poser : HttpOnly, Secure en production, SameSite=Lax, limité à /media. */
export function passCookieOptions() {
  return { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: PASS_PATH, maxAge: PASS_MAX_AGE };
}

/**
 * Signature de l'adresse d'un aperçu de partage (/og/<média>-<signature>.jpg) : seules les adresses écrites par le site sont servies,
 * jamais un numéro de média choisi par un tiers.
 */
export function signPreview(mediaId: number): string {
  return createHmac("sha256", derive("og")).update(`og:${mediaId}`).digest("hex").slice(0, 16);
}

export function verifyPreview(mediaId: number, sig: string): boolean {
  return /^[0-9a-f]{16}$/.test(sig) && equal(signPreview(mediaId), sig);
}
