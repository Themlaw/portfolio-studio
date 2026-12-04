/**
 * GET /.well-known/tdmrep.json — réservation des droits de fouille de textes et de données (W3C TDMRep), lot 140.
 * Absent (404) quand la réservation est coupée dans Réglages → Protection des images.
 */
import { readStoredProtection } from "@/lib/protection/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  if (!readStoredProtection().tdmReservation) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
  return new Response(JSON.stringify([{ location: "/", "tdm-reservation": 1 }]), {
    status: 200,
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300", "tdm-reservation": "1" },
  });
}
