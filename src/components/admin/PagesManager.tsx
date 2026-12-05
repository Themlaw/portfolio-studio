"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  createPageAction,
  deletePageAction,
  renamePageAction,
  reorderMenuAction,
  reorderPagesAction,
  restorePageAction,
  setInMenuAction,
  setPublishedAction,
} from "@/app/admin/(espace)/pages/actions";
import type { AdminPageRow, TrashSummary } from "@/lib/admin";
import { NOT_FOUND_HELP } from "@/lib/special-pages";
import { untranslatedLabel } from "@/lib/translation-gaps";
import { slugify } from "@/lib/slug";
import { daysLeft, lostWithPage, restoredMessage, TRASH_DAYS } from "@/lib/trash";

import { FormDialog, TlField } from "./ContentDialog";
import { same, toast, undoToast } from "./editing";
import PageHead from "./PageHead";
import RowMenu, { type MenuItem } from "./RowMenu";
import { EmptyTrash, PurgeItem } from "./TrashControls";
import { DragHandle, SortableList } from "./Sortable";

const isHome = (p: AdminPageRow) => p.slug.fr === "" && p.slug.en === "";
const path = (locale: string, slug: string) => (slug ? `/${locale}/${slug}` : `/${locale}`);
/** Adresses d'une page, en petit et en gris sous son titre. */
const addresses = (p: AdminPageRow) => `${path("fr", p.slug.fr)} · ${path("en", p.slug.en)}`;

const Ico = ({ d }: { d: string[] }) => (
  <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((x) => (
      <path key={x} d={x} />
    ))}
  </svg>
);
const I_OK = ["M5 12.5l4.5 4.5L19 7.5"];
const I_WARN = ["M12 3l10 18H2z", "M12 10v5M12 18h.01"];
const I_INFO = ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0", "M12 11v5M12 8h.01"];
const I_CLOCK = ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0", "M12 7v5l3 2"];

/* ---- Création ------------------------------------------------------------ */

function CreatePage({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const t = useTranslations("pagesMgr");
  const [title, setTitle] = useState({ fr: "", en: "" });
  const [slug, setSlug] = useState({ fr: "", en: "" });
  const [touched, setTouched] = useState({ fr: false, en: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  // L'adresse anglaise suit le titre anglais, ou à défaut le titre français (titre anglais facultatif).
  const follow = (t: { fr: string; en: string }, s: { fr: string; en: string }, tc: { fr: boolean; en: boolean }) => ({
    fr: tc.fr ? s.fr : slugify(t.fr),
    en: tc.en ? s.en : slugify(t.en || t.fr),
  });
  const setT = (l: "fr" | "en", v: string) => {
    const next = { ...title, [l]: v };
    setTitle(next);
    setSlug((s) => follow(next, s, touched));
  };
  const reset = () => {
    setTitle({ fr: "", en: "" });
    setSlug({ fr: "", en: "" });
    setTouched({ fr: false, en: false });
    setErrors({});
    setError(null);
  };

  return (
    <FormDialog
      open={open}
      title={t("createTitle")}
      confirmLabel={t("createConfirm")}
      busyLabel={t("creating")}
      busy={busy}
      onClose={() => {
        reset();
        onClose();
      }}
      onConfirm={() =>
        start(async () => {
          const result = await createPageAction({ title, slug });
          if (!result.ok) {
            setError(result.message);
            setErrors(result.fieldErrors ?? {});
            return;
          }
          toast(t("created"));
          reset();
          // Droit dans l'éditeur visuel : c'est là qu'on compose la page.
          router.push(`/admin/pages/${result.data.id}/editer`);
        })
      }
    >
      <div className="tl-stack pc-dialog-fields">
        <p className="tl-help pc-dialog-intro">{t("createIntro")}</p>
        <TlField label={t("titleFr")} error={errors["title.fr"]}>
          {(a) => <input {...a} className="tl-input" value={title.fr} placeholder="Carnets" onChange={(e) => setT("fr", e.target.value)} />}
        </TlField>
        <TlField label={t("titleEn")} optional={t("optional")} help={t("titleEnHelp")} error={errors["title.en"]}>
          {(a) => <input {...a} className="tl-input" value={title.en} placeholder="Sketchbooks" onChange={(e) => setT("en", e.target.value)} />}
        </TlField>
        <TlField label={t("slugFr")} help={t("siteHelp", { path: path("fr", slug.fr || "…") })} error={errors["slug.fr"]}>
          {(a) => (
            <input
              {...a}
              className="tl-input"
              value={slug.fr}
              onChange={(e) => {
                setTouched((x) => ({ ...x, fr: true }));
                setSlug((s) => ({ ...s, fr: e.target.value }));
              }}
            />
          )}
        </TlField>
        <TlField label={t("slugEn")} help={t("siteHelp", { path: path("en", slug.en || "…") })} error={errors["slug.en"]}>
          {(a) => (
            <input
              {...a}
              className="tl-input"
              value={slug.en}
              onChange={(e) => {
                setTouched((x) => ({ ...x, en: true }));
                setSlug((s) => ({ ...s, en: e.target.value }));
              }}
            />
          )}
        </TlField>
        {error && (
          <div className="tl-banner tl-banner--danger" role="alert">
            <Ico d={I_WARN} />
            <div className="tl-banner__body">
              <b>{t("createFailed")}</b>
              <p>{Object.keys(errors).length > 0 ? t("createFixFields") : error}</p>
            </div>
          </div>
        )}
      </div>
    </FormDialog>
  );
}

/* ---- Renommer ------------------------------------------------------------ */

function RenamePage({ page, onClose }: { page: AdminPageRow | null; onClose: () => void }) {
  const router = useRouter();
  const t = useTranslations("pagesMgr");
  const [fr, setFr] = useState("");
  const [en, setEn] = useState("");
  const [seen, setSeen] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  // Une nouvelle page à renommer repart de ses titres enregistrés.
  if ((page?.id ?? null) !== seen) {
    setSeen(page?.id ?? null);
    setFr(page?.title ?? "");
    setEn(page?.titleEn ?? "");
    setError(null);
  }
  return (
    <FormDialog
      open={!!page}
      title={t("renameTitle")}
      confirmLabel={t("renameConfirm")}
      confirmTestId="rename-save"
      cancelTestId="rename-cancel"
      busy={busy}
      onClose={onClose}
      onConfirm={() =>
        page &&
        start(async () => {
          const r = await renamePageAction(page.id, { title: { fr, en } });
          if (!r.ok) return setError(r.message ?? t("actionFailed"));
          toast(t("renamed"));
          onClose();
          router.refresh();
        })
      }
    >
      <div className="tl-stack pc-dialog-fields">
        <p className="tl-help pc-dialog-intro">{t("renameIntro")}</p>
        <TlField label={t("titleFr")}>{(a) => <input {...a} className="tl-input" data-testid="rename-fr" value={fr} onChange={(e) => setFr(e.target.value)} />}</TlField>
        <TlField label={t("titleEn")} optional={t("optional")}>
          {(a) => <input {...a} className="tl-input" data-testid="rename-en" value={en} onChange={(e) => setEn(e.target.value)} />}
        </TlField>
        {page && <span className="tl-meta tl-mono">{addresses(page)}</span>}
        {error && (
          <p className="tl-field__error" role="alert">
            {error}
          </p>
        )}
      </div>
    </FormDialog>
  );
}

/* ---- Corbeille ------------------------------------------------------------ */

function TrashList({ pages, summary }: { pages: AdminPageRow[]; summary: TrashSummary }) {
  const router = useRouter();
  const t = useTranslations("pagesMgr");
  const format = useFormatter();
  const [busy, start] = useTransition();
  return (
    <section className="a-panel" aria-labelledby="p-corbeille">
      <h2 id="p-corbeille">{t("trashHeading")}</h2>
      <p className="a-help a-panel-intro">
        {t("trashIntro", { days: TRASH_DAYS })}
      </p>
      <EmptyTrash summary={summary} />
      {pages.length === 0 ? (
        <p className="muted" data-testid="corbeille-vide">{t("trashEmpty")}</p>
      ) : (
        <div className="a-table-wrap">
          <table className="a-table a-table-stack">
            <thead>
              <tr>
                <th scope="col">{t("colPage")}</th>
                <th scope="col">{t("colDeleted")}</th>
                <th scope="col">
                  <span className="sr-only">{t("colActions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {pages.map((p) => (
                <tr key={p.id} data-testid="corbeille-ligne">
                  <td data-label={t("colPage")}>
                    <strong>{p.title}</strong>
                    <span className="a-sub">{addresses(p)}</span>
                  </td>
                  <td data-label={t("colDeleted")}>
                    {p.deletedAt ? format.dateTime(new Date(p.deletedAt), { day: "numeric", month: "long" }) : ""}
                    <span className="a-sub">
                      {t("erasedIn", { count: p.deletedAt ? daysLeft(p.deletedAt) : TRASH_DAYS })}
                    </span>
                  </td>
                  <td className="a-row-actions">
                    <button
                      type="button"
                      className="a-btn a-btn-small"
                      disabled={busy}
                      onClick={() =>
                        start(async () => {
                          const r = await restorePageAction(p.id);
                          if (!r.ok) return toast(r.message, "error");
                          toast(restoredMessage(p.title, r.data));
                          router.refresh();
                        })
                      }
                    >
                      {t("restore")}
                    </button>
                    <PurgeItem kind="page" id={p.id} name={p.title} lost={lostWithPage(p.blocks, p.hasDraft)} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ---- Liste --------------------------------------------------------------- */

type Pending = { kind: "delete"; page: AdminPageRow } | null;

const PREVIEW = "/admin/apercu";

export default function PagesManager({
  pages: allPages,
  trashed,
  view,
  summary,
  trashCount = 0,
}: {
  pages: AdminPageRow[];
  trashed: AdminPageRow[];
  view: "liste" | "corbeille";
  summary: TrashSummary;
  /** Pages à la corbeille (lien « Corbeille · n » de l'en-tête). */
  trashCount?: number;
}) {
  const router = useRouter();
  const t = useTranslations("pagesMgr");
  // Pages spéciales (lot 89, « Page introuvable ») : rangées à part, à la fin ; ni menu, ni renommage, ni suppression.
  const basePages = allPages.filter((p) => !p.special);
  const specials = allPages.filter((p) => p.special);
  const menuSaved = basePages.filter((p) => p.navOrder !== null).sort((a, b) => (a.navOrder ?? 0) - (b.navOrder ?? 0));
  const [menu, setMenu] = useState(menuSaved);
  const [menuKey, setMenuKey] = useState(JSON.stringify(menuSaved.map((p) => p.id)));
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [renaming, setRenaming] = useState<AdminPageRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  // Ordre d'affichage des pages (indépendant du menu). État local pour Monter/Descendre.
  const [pageOrder, setPageOrder] = useState(basePages);
  const [pageSourceKey, setPageSourceKey] = useState(JSON.stringify(basePages.map((p) => p.id)));
  const serverPageKey = JSON.stringify(basePages.map((p) => p.id));
  if (serverPageKey !== pageSourceKey) {
    setPageSourceKey(serverPageKey);
    setPageOrder(basePages);
  }
  const pagesDirty = !same(pageOrder.map((p) => p.id), basePages.map((p) => p.id));
  // L'ordre est local (Monter/Descendre) mais le contenu des lignes (en ligne, brouillon, menu, titre) vient toujours du serveur :
  // sans cela, la liste resterait périmée après « Retirer du site » ou « Mettre en ligne ».
  const livePages = pageOrder.map((p) => basePages.find((b) => b.id === p.id) ?? p);

  // Liste serveur rafraîchie (router.refresh) : on repart de l'ordre enregistré.
  const serverKey = JSON.stringify(menuSaved.map((p) => p.id));
  if (serverKey !== menuKey) {
    setMenuKey(serverKey);
    setMenu(menuSaved);
  }
  const menuDirty = !same(menu.map((p) => p.id), menuSaved.map((p) => p.id));

  const act = (fn: () => Promise<{ ok: boolean; message?: string; data?: unknown }>, success: string) =>
    start(async () => {
      const result = await fn();
      if (!result.ok) return toast(result.message ?? t("actionFailed"), "error");
      toast(success);
      // Avertissements non bloquants à la mise en ligne (lot 52), comme dans l'éditeur : 8 s.
      const warn = (result.data as { warnings?: { missingAlt: unknown[]; untranslated: number } } | null | undefined)?.warnings;
      if (warn && warn.missingAlt.length > 0) {
        const n = warn.missingAlt.length;
        toast(t("missingAlt", { count: n }), "success", undefined, 8000);
      }
      if ((warn as { notInMenu?: boolean } | undefined)?.notInMenu) toast(t("notInMenuToast"), "success", undefined, 8000);
      if (warn && warn.untranslated > 0) toast(t("untranslatedToast", { label: untranslatedLabel(warn.untranslated) }), "success", undefined, 8000);
      router.refresh();
    });

  if (view === "corbeille") return <TrashList pages={trashed} summary={summary} />;

  const move = (id: number, by: -1 | 1) => {
    const idx = pageOrder.findIndex((x) => x.id === id);
    const to = idx + by;
    if (idx < 0 || to < 0 || to >= pageOrder.length) return;
    const next = [...pageOrder];
    [next[idx], next[to]] = [next[to], next[idx]];
    setPageOrder(next);
  };

  const rowItems = (p: AdminPageRow): MenuItem[] => {
    const first = pageOrder[0]?.id === p.id;
    const last = pageOrder[pageOrder.length - 1]?.id === p.id;
    const items: MenuItem[] = [
      { key: "rename", label: t("rename"), icon: "edit", testId: "rename-page", onSelect: () => setRenaming(p) },
      { kind: "link", key: "info", label: t("pageInfo"), icon: "info", href: `/admin/pages/${p.id}` },
      { kind: "form", key: "preview", label: t("previewNewTab"), icon: "eye", action: PREVIEW, fields: { page: p.id, retour: "/admin/pages" } },
      { kind: "sep", key: "s1" },
    ];
    if (!isHome(p))
      items.push({
        key: "publish",
        label: p.published ? t("takeOffline") : t("putOnline"),
        icon: p.published ? "cloud" : "check",
        onSelect: () => act(() => setPublishedAction(p.id, !p.published), p.published ? t("toastOffline", { title: p.title }) : p.hasDraft ? t("toastLiveNoDraft", { title: p.title }) : t("toastLive", { title: p.title })),
      });
    items.push(
      {
        key: "menu",
        label: p.navOrder === null ? t("addToMenu") : t("removeFromMenu"),
        icon: p.navOrder === null ? "plus" : "menu",
        onSelect: () => act(() => setInMenuAction(p.id, p.navOrder === null), p.navOrder === null ? t("toastAddedMenu", { title: p.title }) : t("toastRemovedMenu", { title: p.title })),
      },
      { key: "up", label: first ? t("moveUpFirst") : t("moveUp"), icon: "up", testId: "page-up", disabled: first, onSelect: () => move(p.id, -1) },
      { key: "down", label: last ? t("moveDownLast") : t("moveDown"), icon: "down", testId: "page-down", disabled: last, onSelect: () => move(p.id, 1) },
    );
    if (!isHome(p)) {
      items.push({ kind: "sep", key: "s2" }, {
        key: "delete",
        label: t("deleteMenu"),
        icon: "trash",
        danger: true,
        testId: "delete-page",
        onSelect: () => {
          setError(null);
          setPending({ kind: "delete", page: p });
        },
      });
    }
    return items;
  };

  const specialItems = (p: AdminPageRow): MenuItem[] => [
    { kind: "link", key: "edit", label: t("editContent"), icon: "edit", href: `/admin/pages/${p.id}/editer` },
    { kind: "form", key: "preview", label: t("previewNewTab"), icon: "eye", action: PREVIEW, fields: { page: p.id, retour: "/admin/pages" } },
    ...(p.published
      ? ([
          { kind: "sep", key: "s" },
          { key: "off", label: t("takeOffline"), icon: "cloud", onSelect: () => act(() => setPublishedAction(p.id, false), t("toastSpecialOffline", { title: p.title })) },
        ] as MenuItem[])
      : []),
  ];

  const orderBar = (dirty: boolean, savedText: string, dirtyText: string, onCancel: () => void, onSave: () => void, saveLabel: string, testId: string) => (
    <div className={`tl-savebar pc-inline-bar${dirty ? " tl-savebar--dirty" : ""}`} data-dirty={dirty} data-testid={testId}>
      <p className="tl-savebar__state" role="status" aria-live="polite">
        <Ico d={dirty ? ["M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0"] : I_OK} />
        {dirty ? dirtyText : savedText}
      </p>
      {dirty && (
        <button type="button" className="tl-btn" onClick={onCancel} disabled={busy}>
          {t("cancel")}
        </button>
      )}
      <button type="button" className="tl-btn tl-btn--primary" disabled={!dirty || busy} onClick={onSave}>
        {saveLabel}
      </button>
    </div>
  );

  return (
    <>
      <PageHead
        title={t("title")}
        intro={t("intro")}
        actions={
          <>
            <Link href="/admin/corbeille" className="tl-btn" data-testid="lien-corbeille">
              <Ico d={["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13"]} />
              {t("trashLink")} <span className="tl-count tl-count--neutral">{trashCount}</span>
            </Link>
            <a href="/" className="tl-btn" target="_blank" rel="noopener">
              {t("viewSite")} <Ico d={["M14 4h6v6", "M20 4l-9 9", "M18 14v6H4V6h6"]} />
            </a>
            <button type="button" className="tl-btn tl-btn--primary" onClick={() => setCreating(true)} data-testid="create-page">
              <Ico d={["M12 5v14M5 12h14"]} />
              {t("createTitle")}
            </button>
          </>
        }
      />
      <div className="tl-stack">
        <section className="tl-panel" aria-labelledby="p-toutes">
          <div className="tl-panel__head">
            <h2 className="tl-panel__title" id="p-toutes">
              {t("allHeading")}
            </h2>
            <span className="tl-meta">{t("pagesCount", { count: pageOrder.length })}</span>
          </div>
          <p className="tl-help pc-panel-help">{t("allHelp")}</p>
          <div className="pc-panel-body">
            <div className="tl-tablewrap pc-menus-visible">
              <table className="tl-table pc-stack-table">
                <thead>
                  <tr>
                    <th scope="col">{t("colPage")}</th>
                    <th scope="col">{t("colState")}</th>
                    <th scope="col">{t("colMenu")}</th>
                    <th scope="col">
                      <span className="tl-sr">{t("colActions")}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {livePages.map((p) => (
                    <tr key={p.id} data-testid="page-row">
                      <td data-label={t("colPage")}>
                        <span className="tl-table__title">
                          {/* Entrée principale : l'éditeur visuel. */}
                          <Link href={`/admin/pages/${p.id}/editer`}>{p.title || t("untitled")}</Link>
                          <span className="tl-meta"> · {t("blocks", { count: p.blocks })}</span>
                        </span>
                        {/* L'adresse reste visible, en petit : le titre est ce qu'on cherche. */}
                        <span className="tl-table__sub tl-mono">{addresses(p)}</span>
                      </td>
                      <td data-label={t("colState")}>
                        <div className="pc-status-col">
                          {p.published ? (
                            <span className="tl-status tl-status--ok">
                              <Ico d={I_OK} />
                              {t("live")}
                            </span>
                          ) : (
                            <span className="tl-status tl-status--neutral">
                              <Ico d={I_CLOCK} />
                              {t("notLive")}
                            </span>
                          )}
                          {p.untranslated > 0 && (
                            <span className="tl-status tl-status--warn" data-testid="untranslated" title={untranslatedLabel(p.untranslated)}>
                              <Ico d={I_WARN} />
                              {t("untranslated")}
                            </span>
                          )}
                          {p.hasDraft && (
                            <span className="tl-status tl-status--info" title={t("unpublishedChangesTitle")}>
                              <Ico d={I_INFO} />
                              {t("unpublishedChanges")}
                            </span>
                          )}
                          {!p.published && !isHome(p) && (
                            <button
                              type="button"
                              className="tl-btn tl-btn--quiet tl-btn--sm"
                              disabled={busy}
                              onClick={() => act(() => setPublishedAction(p.id, true), p.hasDraft ? t("toastLiveNoDraft", { title: p.title }) : t("toastLive", { title: p.title }))}
                            >
                              {t("putOnline")}
                            </button>
                          )}
                        </div>
                      </td>
                      <td data-label={t("colMenu")}>
                        {p.navOrder !== null ? (
                          <span className="tl-meta">{t("menuPosition", { n: menuSaved.findIndex((m) => m.id === p.id) + 1 })}</span>
                        ) : (
                          <span className="tl-meta">{t("menuAbsent")}</span>
                        )}
                        {p.published && p.navOrder === null && !isHome(p) && (
                          <span className="tl-status tl-status--warn pc-block" data-testid="not-in-menu">
                            <Ico d={I_WARN} />
                            {t("notInMenu")}
                          </span>
                        )}
                      </td>
                      <td className="tl-actions">
                        <Link className="tl-btn tl-btn--sm" href={`/admin/pages/${p.id}/editer`}>
                          {t("edit")}
                        </Link>{" "}
                        <RowMenu label={t("moreFor", { title: p.title })} title={t("menuFor", { title: p.title })} items={rowItems(p)} disabled={busy} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          {orderBar(
            pagesDirty,
            t("pagesOrderSaved"),
            t("pagesOrderDirty"),
            () => setPageOrder(basePages),
            () =>
              start(async () => {
                const r = await reorderPagesAction(pageOrder.map((p) => p.id));
                if (!r.ok) return toast(r.message ?? t("actionFailed"), "error");
                toast(t("pagesOrderToast"));
                router.refresh();
              }),
            t("savePagesOrder"),
            "pages-order-bar",
          )}
        </section>

        <div className="tl-split tl-split--even">
          <section className="tl-panel" aria-labelledby="p-menu">
            <div className="tl-panel__head">
              <h2 className="tl-panel__title" id="p-menu">
                {t("menuHeading")}
              </h2>
              <span className="tl-meta">{t("menuSite")}</span>
            </div>
            <p className="tl-help pc-panel-help">{t("menuPanelHelp")}</p>
            {menu.length === 0 ? (
              <p className="tl-meta pc-panel-help">{t("menuEmpty")}</p>
            ) : (
              <div className="pc-panel-body">
                <SortableList
                  items={menu}
                  getId={(p) => String(p.id)}
                  getLabel={(p) => p.title || t("untitled")}
                  onReorder={setMenu}
                  render={(p, i) => (
                    <div className="a-sortable-row">
                      <DragHandle />
                      <span className="a-sortable-pos tl-mono">{i + 1}</span>
                      <span className="a-sortable-title">{p.title || <span className="tl-meta">{t("untitled")}</span>}</span>
                      {!p.published && <span className="tl-status tl-status--neutral">{t("notLive")}</span>}
                    </div>
                  )}
                />
              </div>
            )}
            {orderBar(menuDirty, t("orderSaved"), t("orderDirty"), () => setMenu(menuSaved), () => act(() => reorderMenuAction(menu.map((p) => p.id)), t("orderToast")), t("saveOrder"), "menu-order-bar")}
          </section>

          {specials.length > 0 && (
            <section className="tl-panel" aria-labelledby="p-speciales" data-testid="pages-speciales">
              <div className="tl-panel__head">
                <h2 className="tl-panel__title" id="p-speciales">
                  {t("specialsHeading")}
                </h2>
              </div>
              <p className="tl-help pc-panel-help">{t("specialsHelp")}</p>
              <ul className="pc-specials">
                {specials.map((p) => (
                  <li key={p.id} data-testid="page-speciale" className="pc-special">
                    <div className="pc-special__main">
                      <span className="tl-table__title">
                        <Link href={`/admin/pages/${p.id}/editer`} data-testid="lien-speciale">
                          {p.title}
                        </Link>{" "}
                        <span className="tl-status tl-status--neutral" data-testid="badge-speciale">
                          {t("specialBadge")}
                        </span>
                      </span>
                      <span className="tl-table__sub">
                        <span data-testid="aide-speciale">{NOT_FOUND_HELP}</span> · {t("blocks", { count: p.blocks })}
                      </span>
                      {p.hasDraft && (
                        <span className="tl-status tl-status--info pc-block" title={t("unpublishedChangesTitle")}>
                          <Ico d={I_INFO} />
                          {t("unpublishedChanges")}
                        </span>
                      )}
                    </div>
                    {p.published ? (
                      <span className="tl-status tl-status--ok">
                        <Ico d={I_OK} />
                        {t("live")}
                      </span>
                    ) : (
                      <span className="tl-status tl-status--neutral">
                        <Ico d={I_CLOCK} />
                        {t("notLive")}
                      </span>
                    )}
                    <div className="pc-special__actions">
                      {!p.published && (
                        <button type="button" className="tl-btn tl-btn--quiet tl-btn--sm" disabled={busy} onClick={() => act(() => setPublishedAction(p.id, true), t("toastLive", { title: p.title }))}>
                          {t("putOnline")}
                        </button>
                      )}
                      {p.published && (
                        <button
                          type="button"
                          className="tl-btn tl-btn--quiet tl-btn--sm"
                          disabled={busy}
                          title={t("specialOfflineTitle")}
                          onClick={() => act(() => setPublishedAction(p.id, false), t("toastSpecialOffline", { title: p.title }))}
                        >
                          {t("takeOffline")}
                        </button>
                      )}
                      <Link className="tl-btn tl-btn--sm" href={`/admin/pages/${p.id}/editer`}>
                        {t("edit")}
                      </Link>
                      <RowMenu label={t("moreFor", { title: p.title })} title={t("menuFor", { title: p.title })} items={specialItems(p)} disabled={busy} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>

      <CreatePage open={creating} onClose={() => setCreating(false)} />
      <RenamePage page={renaming} onClose={() => setRenaming(null)} />

      <FormDialog
        open={pending?.kind === "delete"}
        title={t("deleteTitle", { title: pending?.page.title ?? "" })}
        confirmLabel={t("delete")}
        danger
        busy={busy}
        // Jamais « Supprimer » proposé pour un refus annoncé : tant que d'autres blocs la montrent, le bouton est inactif.
        confirmDisabled={(pending?.page.blockedBy.length ?? 0) > 0}
        onClose={() => setPending(null)}
        onConfirm={() =>
          pending &&
          start(async () => {
            const page = pending.page;
            const result = await deletePageAction(page.id);
            if (!result.ok) {
              setError(result.message);
              return;
            }
            setPending(null);
            undoToast(page.title, () =>
              void restorePageAction(page.id).then((r) => {
                if (!r.ok) return toast(r.message, "error");
                toast(restoredMessage(page.title, r.data));
                router.refresh();
              }),
            );
            router.refresh();
          })
        }
      >
        <div className="tl-stack pc-dialog-fields">
          {pending && pending.page.blockedBy.length > 0 ? (
            <>
              <div className="tl-banner tl-banner--danger" role="alert" data-testid="suppression-bloquee">
                <Ico d={I_WARN} />
                <div className="tl-banner__body">
                  <b>{t("blockedIntro", { count: pending.page.blockedBy.length })}</b>
                </div>
              </div>
              <ul className="pc-refs">
                {pending.page.blockedBy.map((r, i) => (
                  <li key={i}>
                    {t.rich("blockRef", {
                      type: r.blockType,
                      title: r.pageTitle,
                      l: (c) => <Link href={r.trashed ? "/admin/corbeille" : `/admin/pages/${r.pageId}/editer`}>{c}</Link>,
                    })}
                    {r.trashed && <span className="tl-meta">{t("inTrash")}</span>}
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p>{t("deleteKeep", { days: TRASH_DAYS })}</p>
              {pending?.page.hasDraft && <p>{t("draftKept")}</p>}
            </>
          )}
          {error && (
            <div className="tl-banner tl-banner--danger" role="alert">
              <Ico d={I_WARN} />
              <div className="tl-banner__body">
                <b>{t("deleteFailed")}</b>
                <p>{error}</p>
              </div>
            </div>
          )}
        </div>
      </FormDialog>
    </>
  );
}
