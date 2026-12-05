import { NotFoundPanel } from "@/components/admin/SystemPages";

/** 404 de l'admin, dans la coquille (aucune entrée active). Le site public garde son propre not-found. */
export default function AdminNotFound() {
  return <NotFoundPanel />;
}
