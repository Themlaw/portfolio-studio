"use client";

import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { createProjectAction, deleteProjectAction, reorderProjectsAction, restoreProjectAction } from "@/app/admin/(espace)/projets/actions";
import type { AdminProjectRow, TrashSummary } from "@/lib/admin";
import { daysLeft, lostWithProject, TRASH_DAYS } from "@/lib/trash";

import { FormDialog } from "./ContentDialog";
import { same, toast, undoToast } from "./editing";
import PageHead from "./PageHead";
import RowMenu, { type MenuItem } from "./RowMenu";
import { PurgeItem } from "./TrashControls";
import { DragHandle, SortableList } from "./Sortable";

/** Corbeille des projets : restauration en un clic, purge au bout de 30 jours. */
function TrashList({ projects, summary }: { projects: AdminProjectRow[]; summary: TrashSummary }) {
  const router = useRouter();
  const t = useTranslations("projects");
  const format = useFormatter();
  const [busy, start] = useTransition();
  return (
    <section className="a-panel" aria-labelledby="pr-corbeille">
      <h2 id="pr-corbeille">{t("trashHeading")}</h2>
      <p className="a-help a-panel-intro">
        {t("trashIntro", { days: TRASH_DAYS })}
      </p>
      {projects.length === 0 ? (
        <p className="muted" data-testid="corbeille-projets-vide">{t("trashEmpty")}</p>
      ) : (
        <div className="a-table-wrap">
          <table className="a-table a-table-stack">
            <thead>
              <tr>
                <th scope="col">{t("colProject")}</th>
                <th scope="col">{t("colDeleted")}</th>
                <th scope="col">
                  <span className="sr-only">{t("colActions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} data-testid="corbeille-ligne">
                  <td data-label={t("colProject")}>
                    <strong>{p.title}</strong>
                    <span className="a-sub">
                      {[p.context, p.year].filter(Boolean).join(" · ")} · {t("images", { count: p.slots - p.empty })}
                    </span>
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
                          const r = await restoreProjectAction(p.id);
                          if (!r.ok) return toast(r.message, "error");
                          toast(t("restored", { title: p.title }));
                          router.refresh();
                        })
                      }
                    >
                      {t("restore")}
                    </button>
                    <PurgeItem kind="project" id={p.id} name={p.title} lost={lostWithProject(p.slots)} />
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

const Ico = ({ d }: { d: string[] }) => (
  <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((x) => (
      <path key={x} d={x} />
    ))}
  </svg>
);
const I_WARN = ["M12 3l10 18H2z", "M12 10v5M12 18h.01"];

export default function ProjectsManager({
  projects,
  trashed,
  view,
  showFeatured,
  summary,
  trashCount = 0,
}: {
  projects: AdminProjectRow[];
  trashed: AdminProjectRow[];
  view: "liste" | "corbeille";
  /** Un ancien bloc « Projets mis en avant » lit encore le réglage : seulement alors, le badge a un sens. */
  showFeatured: boolean;
  summary: TrashSummary;
  /** Projets à la corbeille (lien « Corbeille · n » de l'en-tête). */
  trashCount?: number;
}) {
  const router = useRouter();
  const t = useTranslations("projects");
  const [order, setOrder] = useState(projects);
  const [source, setSource] = useState(projects);
  if (projects !== source) {
    setSource(projects);
    setOrder(projects);
  }
  const dirty = !same(order.map((p) => p.id), projects.map((p) => p.id));
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<AdminProjectRow | null>(null);
  const [removeError, setRemoveError] = useState<string | null>(null);
  const [busy, start] = useTransition();

  if (view === "corbeille") return <TrashList projects={trashed} summary={summary} />;

  const nameOf = (p: AdminProjectRow) => p.title || t("untitled");
  const move = (id: number, by: -1 | 1) => {
    const idx = order.findIndex((x) => x.id === id);
    const to = idx + by;
    if (idx < 0 || to < 0 || to >= order.length) return;
    const next = [...order];
    [next[idx], next[to]] = [next[to], next[idx]];
    setOrder(next);
  };
  const items = (p: AdminProjectRow, i: number): MenuItem[] => [
    { kind: "link", key: "edit", label: t("edit"), icon: "edit", href: `/admin/projets/${p.id}` },
    { key: "up", label: t("moveUp"), icon: "up", disabled: i === 0, testId: "project-up", onSelect: () => move(p.id, -1) },
    { key: "down", label: t("moveDown"), icon: "down", disabled: i === order.length - 1, testId: "project-down", onSelect: () => move(p.id, 1) },
    { kind: "sep", key: "s" },
    {
      key: "delete",
      label: t("deleteMenu"),
      icon: "trash",
      danger: true,
      testId: "delete-project",
      onSelect: () => {
        setRemoveError(null);
        setRemoving(p);
      },
    },
  ];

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
            <button type="button" className="tl-btn tl-btn--primary" onClick={() => setCreating(true)} data-testid="new-project">
              <Ico d={["M12 5v14M5 12h14"]} />
              {t("newProject")}
            </button>
          </>
        }
      />
      <div className="tl-stack">
        <section className="tl-panel" aria-label={t("title")}>
          {order.length === 0 ? (
            <div className="pc-empty">
              <h2>{t("emptyTitle")}</h2>
              <p className="tl-help">{t("emptyText")}</p>
            </div>
          ) : (
            <div className="pc-panel-body">
              <SortableList
                items={order}
                getId={(p) => String(p.id)}
                getLabel={nameOf}
                onReorder={setOrder}
                layout="grid"
                className="pc-project-grid"
                render={(p, i) => (
                  <figure className="tl-thumb" data-testid="project-card">
                    <Link href={`/admin/projets/${p.id}`} className="tl-crop" aria-label={t("openProject", { title: nameOf(p) })}>
                      <span className="tl-thumb__art">
                        {p.thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={p.thumb} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                        ) : (
                          <span className="tl-noart">
                            <Ico d={["M4 5h16v14H4z", "M4 16l5-5 4 4 3-3 4 4"]} />
                            {t("noImage")}
                          </span>
                        )}
                      </span>
                    </Link>
                    <span className="tl-thumb__num" aria-label={t("position", { n: i + 1 })}>
                      {i + 1}
                    </span>
                    <RowMenu thumb label={t("moreFor", { title: nameOf(p) })} title={t("menuFor", { title: nameOf(p) })} items={items(p, i)} disabled={busy} />
                    <figcaption className="tl-thumb__cap pc-project-cap">
                      <span className="pc-project-name">
                        <DragHandle />
                        <span className="tl-thumb__name">
                          <Link href={`/admin/projets/${p.id}`} className="tl-link" style={{ textDecoration: "none" }}>
                            {nameOf(p)}
                          </Link>
                        </span>
                      </span>
                      <span className="tl-meta">{[p.context, p.year].filter(Boolean).join(" · ")}</span>
                      <span className="tl-meta">
                        {t("images", { count: p.slots - p.empty })}
                        {p.empty > 0 && ` · ${t("emptySlots", { count: p.empty })}`}
                      </span>
                      {p.blockedBy.length > 0 ? (
                        <span className="tl-meta" data-testid="project-shown">
                          {t("shownBy", { count: p.blockedBy.length })}
                        </span>
                      ) : (
                        <span className="tl-status tl-status--warn pc-block" data-testid="project-not-shown-card">
                          <Ico d={I_WARN} />
                          {t("notShownYet")}
                        </span>
                      )}
                      {showFeatured && p.featured && <span className="tl-badge tl-badge--neutral pc-block">{t("featuredBadge")}</span>}
                    </figcaption>
                  </figure>
                )}
              />
            </div>
          )}
        </section>

        {order.length > 1 && (
          <div className={`tl-savebar pc-order-bar${dirty ? " tl-savebar--dirty" : ""}`} data-dirty={dirty}>
            <p className="tl-savebar__state" role="status" aria-live="polite">
              <Ico d={dirty ? ["M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0"] : ["M5 12.5l4.5 4.5L19 7.5"]} />
              {dirty ? t("orderDirty") : t("orderSaved")}
              <span className="tl-savebar__note">{t("orderNote")}</span>
            </p>
            {dirty && (
              <button type="button" className="tl-btn" onClick={() => setOrder(projects)} disabled={busy}>
                {t("cancel")}
              </button>
            )}
            <button
              type="button"
              className="tl-btn tl-btn--primary"
              disabled={!dirty || busy}
              onClick={() =>
                start(async () => {
                  const r = await reorderProjectsAction(order.map((p) => p.id));
                  if (!r.ok) return toast(r.message, "error");
                  toast(t("orderToast"));
                  setTimeout(() => router.refresh(), 0);
                })
              }
            >
              {t("saveOrder")}
            </button>
          </div>
        )}
      </div>

      <FormDialog
        open={creating}
        title={t("newProject")}
        confirmLabel={t("createConfirm")}
        busyLabel={t("creating")}
        busy={busy}
        onClose={() => setCreating(false)}
        onConfirm={() =>
          start(async () => {
            // Lot 111 : aucun nom demandé (identifiant aléatoire, titre par défaut à changer ensuite) ; l'ajout d'images est proposé tout de suite.
            const r = await createProjectAction();
            if (!r.ok) {
              toast(r.message, "error");
              return;
            }
            toast(t("created"));
            try {
              sessionStorage.setItem(`pf-add-images-${r.data.id}`, "1");
            } catch {
              // Stockage refusé : l'écran du projet s'ouvre sans proposer l'ajout.
            }
            router.push(`/admin/projets/${r.data.id}`);
          })
        }
      >
        <p className="pc-dialog-intro">{t("createIntro")}</p>
      </FormDialog>

      <FormDialog
        open={removing !== null}
        title={t("deleteTitle", { title: removing ? nameOf(removing) : "" })}
        confirmLabel={t("deleteConfirm")}
        danger
        busy={busy}
        // Jamais « Supprimer » proposé pour un refus annoncé : tant qu'un bloc le montre, le bouton est inactif.
        confirmDisabled={(removing?.blockedBy.length ?? 0) > 0}
        onClose={() => setRemoving(null)}
        onConfirm={() =>
          removing &&
          start(async () => {
            const project = removing;
            const r = await deleteProjectAction(project.id);
            if (!r.ok) {
              setRemoveError(r.message);
              return;
            }
            setRemoving(null);
            undoToast(nameOf(project), () =>
              void restoreProjectAction(project.id).then((res) => {
                if (!res.ok) return toast(res.message, "error");
                toast(t("restored", { title: nameOf(project) }));
                router.refresh();
              }),
            );
            setTimeout(() => router.refresh(), 0);
          })
        }
      >
        <div className="tl-stack pc-dialog-fields">
          {removing && removing.blockedBy.length > 0 ? (
            <>
              <div className="tl-banner tl-banner--danger" role="alert" data-testid="suppression-bloquee">
                <Ico d={I_WARN} />
                <div className="tl-banner__body">
                  <b>{t("blockedIntro", { count: removing.blockedBy.length })}</b>
                </div>
              </div>
              <ul className="pc-refs">
                {removing.blockedBy.map((r, i) => (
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
            <p>{t("deleteKeep", { slots: removing?.slots ?? 0, days: TRASH_DAYS })}</p>
          )}
          {removeError && (
            <div className="tl-banner tl-banner--danger" role="alert">
              <Ico d={I_WARN} />
              <div className="tl-banner__body">
                <b>{t("deleteFailed")}</b>
                <p>{removeError}</p>
              </div>
            </div>
          )}
        </div>
      </FormDialog>
    </>
  );
}
