"use client";

import { ErrorPanel } from "@/components/admin/SystemPages";

/** Erreur d'un écran de l'admin, dans la coquille : « Réessayer » et code d'incident copiable (error.digest). */
export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorPanel error={error} reset={reset} />;
}
