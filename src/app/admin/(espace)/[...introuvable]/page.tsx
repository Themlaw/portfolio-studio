import { notFound } from "next/navigation";

import { requireAdmin } from "@/lib/auth/guard";

/**
 * Toute adresse inconnue sous /admin : sans cette route, Next répond par sa coquille d'erreur générique (hors admin). Ici elle
 * tombe dans le 404 de l'espace connecté (../not-found.tsx), dans la coquille. Les routes précises gardent la priorité.
 */
export default async function UnknownAdminPage() {
  await requireAdmin();
  notFound();
}
