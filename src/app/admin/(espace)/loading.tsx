import { LoadingSkeleton } from "@/components/admin/SystemPages";

/** Squelette générique pendant le chargement d'un écran de l'admin (la coquille reste, seule la zone de contenu change). */
export default function AdminLoading() {
  return <LoadingSkeleton />;
}
