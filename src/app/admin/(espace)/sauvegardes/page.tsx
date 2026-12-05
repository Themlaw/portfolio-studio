import BackupPanel from "@/components/admin/BackupPanel";
import { getBackupStatus } from "@/lib/backup/service";
import { getAdminT } from "@/i18n/admin-server";
import { requireAdmin } from "@/lib/auth/guard";

import "@/app/admin/tl-contenu.css";
import "@/app/admin/tl-site.css";

export async function generateMetadata() {
  return { title: (await getAdminT("backups"))("title") };
}
export const dynamic = "force-dynamic";

export default async function BackupsPage() {
  await requireAdmin();
  return <BackupPanel initial={await getBackupStatus()} />;
}
