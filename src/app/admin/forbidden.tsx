import Link from "next/link";

import { AccessBrand, Punch } from "@/components/admin/AccessParts";
import { getSettingsForAdmin } from "@/lib/admin";
import { getAdminT } from "@/i18n/admin-server";
import { loginUrl } from "@/lib/auth/retour";
import { siteNameFor } from "@/lib/site-schema";

import "./tl-access.css";

/** 403 : action d'administration sans session valide. Page nue (planche 11-Erreurs-403), sans coquille. */
export default async function Forbidden() {
  const t = await getAdminT("forbidden");
  const shell = await getAdminT("shell");
  const site = getSettingsForAdmin();
  return (
    <>
      <a className="tl-skip" href="#contenu">
        {shell("skip")}
      </a>
      <main className="tl-access" id="contenu">
        <div className="tl-panel">
          <Punch />
          <div className="tl-panel__body tl-access__body">
            <AccessBrand name={siteNameFor(site.site.name, "fr") || "Portfolio"} tagline={shell("tagline")} />
            <h1 className="tl-access__title">{t("title")}</h1>
            <p className="tl-muted">{t("text")}</p>
            <p>
              <Link href={loginUrl(null, true)} className="tl-btn tl-btn--primary">
                {t("signIn")}
              </Link>
            </p>
          </div>
        </div>
      </main>
    </>
  );
}
