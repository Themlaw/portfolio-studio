import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import PageEditor from "@/components/admin/PageEditor";
import { getActiveThemeColors, getEditorContext, getPageForEdit } from "@/lib/admin";
import { readDraft } from "@/lib/edit/drafts";
import { isSpecialPage } from "@/lib/special-pages";
import { requireAdmin } from "@/lib/auth/guard";
import { getAdminT } from "@/i18n/admin-server";

import "../../../tl-contenu.css";

export async function generateMetadata() {
  return { title: (await getAdminT("pagesMgr"))("editMeta") };
}

export default async function PageEditPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const t = await getAdminT("pagesMgr");
  const { id } = await params;
  const published = /^\d+$/.test(id) ? getPageForEdit(Number(id)) : null;
  if (!published) notFound();
  // Page spéciale (lot 89, « Page introuvable ») : ni titre, ni adresse, ni menu à régler ici ; tout se passe dans l'éditeur.
  if (isSpecialPage(published)) redirect(`/admin/pages/${published.id}/editer`);
  // Le formulaire ne montre et n'enregistre que les infos de la page (lot 51) : le brouillon de contenu de l'éditeur
  // n'y est pas repris et n'est jamais publié d'ici. Les infos du brouillon (titre, adresses…) suivent déjà celles du formulaire.
  const state = readDraft(published.id);
  const page = state?.hasDraft ? { ...published, ...state.draft, blocks: published.blocks } : published;

  const colors = getActiveThemeColors();

  return (
    <>
      <header className="tl-pagehead">
        <div className="tl-pagehead__text">
          <p className="tl-crumb">
            <Link className="tl-link" href="/admin/pages">
              <svg className="tl-ico" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
              {t("allPagesBack")}
            </Link>
          </p>
          <h1 className="tl-pagehead__title">{page.title.fr || t("untitled")}</h1>
          {page.isHome && <p className="tl-pagehead__intro">{t("homeIntro")}</p>}
        </div>
        <div className="tl-pagehead__actions">
          {/* Formulaire natif : l'aperçu (version enregistrée) s'ouvre dans un nouvel onglet. */}
          <form method="post" action="/admin/apercu" target="_blank">
            <input type="hidden" name="page" value={page.id} />
            <input type="hidden" name="retour" value={`/admin/pages/${page.id}`} />
            <button type="submit" className="tl-btn">
              {t("previewPage")}{" "}
              <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M14 4h6v6" />
                <path d="M20 4l-9 9" />
                <path d="M18 14v6H4V6h6" />
              </svg>
            </button>
          </form>
          <Link className="tl-btn tl-btn--primary" href={`/admin/pages/${page.id}/editer`}>
            {t("visualEditor")}
          </Link>
        </div>
      </header>
      <div className="tl-stack">
        {state?.corrupt && (
          <div className="tl-banner tl-banner--danger" role="alert">
            <div className="tl-banner__body">
              <p>{t("draftCorrupt")}</p>
            </div>
            <Link className="tl-btn tl-btn--sm" href={`/admin/pages/${page.id}/editer`}>
              {t("openEditor")}
            </Link>
          </div>
        )}
        {state?.hasDraft && !state.corrupt && (
          <div className="tl-banner tl-banner--info" role="status">
            <div className="tl-banner__body">
              <b>{t("draftPendingTitle")}</b>
              <p>{t("draftPendingText")}</p>
            </div>
            <Link className="tl-btn tl-btn--sm" href={`/admin/pages/${page.id}/editer`}>
              {t("openEditor")}
            </Link>
          </div>
        )}
        <PageEditor rev={state?.rev ?? 0} page={page} context={getEditorContext()} colors={colors} />
      </div>
    </>
  );
}
