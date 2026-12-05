/**
 * Retour à la page demandée après la connexion (`/admin/connexion?retour=/admin/medias`).
 *
 * Module PUR (aucune dépendance) : le proxy, la garde, la page de connexion, le formulaire (navigateur) et le test l'utilisent
 * avec la même règle. Un chemin de retour n'est JAMAIS repris tel quel : `safeRetour` ne rend qu'un chemin relatif de l'admin,
 * sinon `/admin`. Aucune redirection ouverte possible (ni schéma, ni « // », ni antislash, ni segments « .. »).
 */

export const LOGIN_PATH = "/admin/connexion";
/** Repli : l'accueil de l'admin. */
export const RETOUR_FALLBACK = "/admin";
const MAX_LENGTH = 512;

/** Chemins de l'admin qu'on ne rejoue jamais après une connexion : la connexion elle-même, l'API et l'aperçu (GET avec effet de bord). */
const NEVER = /^\/admin\/(?:connexion|api|apercu)(?:[/?#]|$)/i;

/**
 * Chemin de retour sûr : relatif, sous `/admin` (le segment s'arrête là : `/adminx` est refusé), en ASCII imprimable sans
 * antislash, sans segment « . » ou « .. » (même encodé en %2e), sans la connexion ni l'API. Tout le reste : `/admin`.
 */
export function safeRetour(candidate: unknown): string {
  if (typeof candidate !== "string" || candidate.length === 0 || candidate.length > MAX_LENGTH) return RETOUR_FALLBACK;
  if (!/^[\x21-\x7e]+$/.test(candidate) || candidate.includes("\\")) return RETOUR_FALLBACK;
  if (!/^\/admin(?:[/?#]|$)/.test(candidate) || NEVER.test(candidate)) return RETOUR_FALLBACK;
  const path = candidate.split(/[?#]/)[0];
  if (path.split("/").some((segment) => /^(?:\.|%2e){1,2}$/i.test(segment))) return RETOUR_FALLBACK;
  return candidate;
}

/**
 * Chemin à mémoriser pour une requête refusée : `pathname` + `search` sans le paramètre interne `_rsc` de Next, passé par
 * `safeRetour` (donc `/admin` si le chemin n'est pas rejouable).
 */
export function retourFromRequest(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  params.delete("_rsc");
  const query = params.toString();
  return safeRetour(query ? `${pathname}?${query}` : pathname);
}

/** Adresse de la connexion, avec la page à retrouver et, si une session a expiré, l'indicateur `expiree`. */
export function loginUrl(retour?: string | null, expired = false): string {
  const params = new URLSearchParams();
  const safe = safeRetour(retour);
  if (safe !== RETOUR_FALLBACK) params.set("retour", safe);
  if (expired) params.set("expiree", "1");
  const query = params.toString();
  return query ? `${LOGIN_PATH}?${query}` : LOGIN_PATH;
}

/** Clé de l'espace de noms « shell » qui nomme la page de retour (« Médiathèque »…), ou null si la page n'a pas de nom connu. */
const LABELS: [string, string][] = [
  ["/admin/pages", "navPages"],
  ["/admin/projets", "navProjects"],
  ["/admin/medias", "navMedia"],
  ["/admin/liens", "navLinks"],
  ["/admin/themes", "navThemes"],
  ["/admin/papiers-peints", "navWallpapers"],
  ["/admin/cadres", "navFrames"],
  ["/admin/polices", "navFonts"],
  ["/admin/messages", "navMessages"],
  ["/admin/reglages", "navSettings"],
  ["/admin/sauvegardes", "navBackups"],
  ["/admin/journal", "navJournal"],
  ["/admin/corbeille", "navTrash"],
  ["/admin/compte", "navAccount"],
];

export function retourLabelKey(retour: string): string | null {
  const path = safeRetour(retour).split(/[?#]/)[0];
  if (path === RETOUR_FALLBACK) return "navDashboard";
  return LABELS.find(([prefix]) => path === prefix || path.startsWith(`${prefix}/`))?.[1] ?? null;
}
