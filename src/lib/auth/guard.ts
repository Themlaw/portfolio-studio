/**
 * Garde de l'admin. Défense en profondeur :
 *  1. src/proxy.ts redirige tout /admin/* sans session valide (vérifiée en base par isAdminRequest) ;
 *  2. le layout de l'admin ET chaque page appellent requireAdmin() (session vérifiée en base ; une navigation RSC
 *     ne rend que les segments qui changent : la garde du layout seule ne suffit pas, docs/SECURITE.md §2.2) ;
 *  3. chaque server action / route mutante commence par `await assertAdmin()`
 *     (vérifié par scripts/test-admin-guard.mjs).
 *
 * À CHAQUE requête, l'accès est revérifié contre la configuration courante
 * (identité Authentik mémorisée, mot de passe actif) : une session dont
 * l'accès a été retiré est révoquée, même si le cookie est encore valide.
 */
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { forbidden, redirect } from "next/navigation";
import { cache } from "react";

import { getDb, schema } from "@/lib/db";
import { adminLangFor, primeAdminLang } from "@/i18n/admin-msg";
import { noteAuditUser } from "@/lib/journal/context";

import { checkUserAccess } from "./identity";
import { sessionTooOld } from "./sessions";
import { getAuth } from "./index";
import { maskEmail } from "./mask";
import { LOGIN_PATH, loginUrl, retourFromRequest } from "./retour";

export { LOGIN_PATH };

/** Session de ces en-têtes, vérifiée en base ; une session dont l'accès a été retiré est RÉVOQUÉE (supprimée) et vaut null. */
async function verifiedSession(requestHeaders: Headers) {
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;
  // Audit de sécurité P3 : durée absolue (7 jours après la connexion), même pour une session utilisée chaque jour.
  if (sessionTooOld(session.session.createdAt)) {
    getDb().delete(schema.session).where(eq(schema.session.token, session.session.token)).run();
    console.warn(`[auth] session expirée (plus de 7 jours depuis la connexion) pour ${maskEmail(session.user.email)} : reconnexion demandée`);
    return null;
  }
  const verdict = checkUserAccess(session.user.id);
  if (!verdict.allowed) {
    getDb().delete(schema.session).where(eq(schema.session.token, session.session.token)).run();
    console.warn(`[auth] session révoquée pour ${maskEmail(session.user.email)} : ${verdict.reason}`);
    return null;
  }
  return session;
}

export const getAdminSession = cache(async () => verifiedSession(await headers()));

export type AdminSession = NonNullable<Awaited<ReturnType<typeof getAdminSession>>>;

/**
 * Session admin valide pour des en-têtes donnés (proxy : hors du contexte de
 * rendu, sans next/headers). Vérifiée en base, accès revérifié ; sans effet de
 * bord (la révocation reste dans getAdminSession).
 */
export async function isAdminRequest(requestHeaders: Headers): Promise<boolean> {
  return Boolean(await adminSessionFor(requestHeaders));
}

/** Comme isAdminRequest, mais rend la session (route qui doit connaître son âge ou son identifiant). */
export async function adminSessionFor(requestHeaders: Headers): Promise<AdminSession | null> {
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  return session && !sessionTooOld(session.session.createdAt) && checkUserAccess(session.user.id).allowed ? session : null;
}

/** Identifiant interne de l'admin de ces en-têtes (session vérifiée en base, accès revérifié), ou null. */
export async function adminUserId(requestHeaders: Headers): Promise<string | null> {
  return (await adminSessionFor(requestHeaders))?.user.id ?? null;
}

/**
 * Garde de l'admin dans le proxy (docs/SECURITE.md §2.2) : session vérifiée en base, accès revérifié, et, comme pour
 * getAdminSession, révocation d'une session dont l'accès a été retiré (le layout n'est plus atteint pour le faire).
 */
export async function adminGateAllows(requestHeaders: Headers): Promise<boolean> {
  return (await verifiedSession(requestHeaders)) !== null;
}

/**
 * Pages de l'admin : redirige vers la connexion sans session valide. La page demandée (en-tête `x-admin-path`, posé par le
 * proxy qui écrase toute valeur du client) est gardée dans `?retour=` après validation stricte (src/lib/auth/retour.ts) ; le
 * proxy a déjà laissé passer la requête avec un cookie, donc une session absente ici est une session expirée.
 */
export async function requireAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) {
    const asked = (await headers()).get("x-admin-path") ?? "";
    const cut = asked.indexOf("?");
    redirect(loginUrl(retourFromRequest(cut < 0 ? asked : asked.slice(0, cut), cut < 0 ? "" : asked.slice(cut)), true));
  }
  // Lot 130c : messages serveur dans la langue d'interface du compte.
  primeAdminLang(await adminLangFor(session.user.id));
  return session;
}

/** Server actions et routes mutantes : 403 sans session valide. */
export async function assertAdmin(): Promise<AdminSession> {
  const session = await getAdminSession();
  if (!session) forbidden();
  primeAdminLang(await adminLangFor(session.user.id));
  // Journal d'édition (lot 97) : l'écriture auditée en cours sait qui agit (identifiant interne, jamais l'e-mail).
  noteAuditUser(session.user.id);
  return session;
}
