/**
 * GET /api/pass — renouvelle le pass visiteur (lot 140). Appelée par le navigateur quand une image est refusée parce que le pass a
 * expiré (onglet resté ouvert longtemps) : la réponse repose le cookie, puis la page recharge l'image. Rien d'autre n'est renvoyé.
 */
import { PASS_COOKIE, makePass, passCookieOptions } from "@/lib/protection/pass";
import { readProtection } from "@/lib/protection/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const headers = new Headers({ "Cache-Control": "no-store" });
  if (readProtection().visitorPass) {
    const o = passCookieOptions();
    headers.append("Set-Cookie", `${PASS_COOKIE}=${makePass()}; Path=${o.path}; Max-Age=${o.maxAge}; HttpOnly; SameSite=Lax${o.secure ? "; Secure" : ""}`);
  }
  return new Response(null, { status: 204, headers });
}
