import AdminShell from "@/components/admin/AdminShell";
import OfflineBanner from "@/components/admin/OfflineBanner";
import { requireAdmin } from "@/lib/auth/guard";
import { countUnreadMessages, getSettingsForAdmin } from "@/lib/admin";
import { siteNameFor } from "@/lib/site-schema";

/** Espace connecté : session vérifiée en base, puis barre latérale + contenu. */
export default async function AdminSpaceLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();
  const settings = getSettingsForAdmin();
  return (
    <AdminShell siteName={siteNameFor(settings.site.name, "fr") || "Portfolio"} userEmail={session.user.email} unreadMessages={countUnreadMessages()}>
      <OfflineBanner />
      {children}
    </AdminShell>
  );
}
