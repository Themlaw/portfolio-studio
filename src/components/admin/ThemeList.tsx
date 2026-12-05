"use client";

/**
 * Écran Thèmes (lot 60) : « Mon thème » en haut (une vignette réelle de l'accueil, « basé sur », version, état, actions), puis
 * « Repartir d'un modèle » (les thèmes fournis ne se modifient jamais), puis « Mes anciens thèmes » (repliée).
 */
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  activateThemeAction,
  adoptOldThemeAction,
  deleteThemeAction,
  resetSiteColorsAction,
  applyModelAction,
} from "@/app/admin/(espace)/themes/actions";
import type { SitePalette } from "@/lib/look";
import type { MineState, OldTheme } from "@/lib/themes/versions";
import { accentProblem } from "@/themes/contrast";
import type { Theme } from "@/themes/schema";
import { NUANCE_KEYS } from "@/themes/palette";
import {
  applySitePalette,
  SITE_NUANCES,
  SITE_ROLES,
} from "@/themes/site-palette";

import { useKitDownload } from "./KitDownloadButton";
import LiveThumb from "./LiveThumb";
import { ConfirmDialog, toast, UNDO_MS } from "./editing";
import ThemeMenu, { type ThemeMenuItem } from "./ThemeMenu";
import ThemeSwatches from "./ThemeSwatches";
import ThemeThumb from "./ThemeThumb";
import { formatWhen } from "./theme-format";

/** Pictogramme du trait de la DA (16 px, `currentColor`). */
export function Ico({ d, size }: { d: string[]; size?: 20 }) {
  return (
    <svg
      className={size === 20 ? "tl-ico--20" : "tl-ico"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {d.map((x) => (
        <path key={x} d={x} />
      ))}
    </svg>
  );
}
const EXT = ["M14 4h6v6", "M20 4l-9 9", "M18 14v6H4V6h6"];
const CHECK = ["M5 12.5l4.5 4.5L19 7.5"];
const INFO = ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0", "M12 11v6M12 7.5h.01"];
const WARN = ["M12 4l9 16H3z", "M12 10v4M12 17h.01"];
const HISTORY = ["M3 12a9 9 0 1 0 3-6.7", "M3 4v5h5", "M12 8v4l3 2"];
const EYE = [
  "M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z",
  "M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
];

/** Formulaire natif : l'aperçu s'ouvre dans un nouvel onglet (l'admin reste ici). `id` : un thème, ou `<thème>@<n>` (une version). */
export function PreviewButton({
  id,
  label,
  small,
  testId,
  link,
}: {
  id: string;
  label?: string;
  small?: boolean;
  testId?: string;
  /** Lien discret (pied d'une fenêtre). */ link?: boolean;
}) {
  const t = useTranslations("themes");
  return (
    <form
      method="post"
      action="/admin/apercu"
      target="_blank"
      className="th-inline-form"
    >
      <input type="hidden" name="id" value={id} />
      {/* « Quitter l'aperçu » (bandeau, Échap) ramène à cet écran. */}
      <input type="hidden" name="retour" value="/admin/themes" />
      <button
        type="submit"
        className={`tl-btn${link ? " tl-btn--quiet" : ""}${small ? " tl-btn--sm" : ""}`}
        data-testid={testId}
      >
        {label ?? t("preview")} <Ico d={EXT} />
      </button>
    </form>
  );
}

type Pending =
  | { kind: "activate"; theme: Theme; mine: boolean }
  | { kind: "delete"; theme: Theme }
  | { kind: "replace"; model: Theme }
  | null;

/** Menu « Kit Photoshop » de Mon thème : une seule porte d'entrée, télécharger puis renvoyer. */
function KitMenu({ theme }: { theme: Theme }) {
  const t = useTranslations("themes");
  const kit = useKitDownload(theme.id);
  const id = encodeURIComponent(theme.id);
  return (
    <>
      <ThemeMenu
        label={t("kitMenuLabel")}
        title={t("kitMenuLabel")}
        testId="mine-kit-menu"
        trigger={{ text: t("kitMenu"), icon: "kit" }}
        items={[
          {
            key: "dl",
            label: kit.busy ? t("kitPreparing") : t("kitDownload"),
            icon: kit.busy ? "wait" : "download",
            onSelect: () => void kit.start(),
            disabled: kit.busy || kit.blocked,
            help: t("kitDownloadHelp"),
          },
          {
            key: "send",
            label: t("kitSendLabel"),
            icon: "upload",
            href: `/admin/themes/${id}/kit`,
            testId: "mine-kit-send",
            help: t("kitSendHelp"),
          },
        ]}
      />
      {kit.busy && (
        <span className="th-kitprog" data-testid="kit-card-progress">
          <span className="tl-pegs tl-pegs--loading" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {kit.status || t("kitPreparing")}
        </span>
      )}
      <span className="tl-sr" aria-live="polite">
        {kit.status}
      </span>
    </>
  );
}

/** Menu « … » d'une carte : l'archive du thème, « Voir les couleurs » (modèle), « Supprimer » (ancien thème, jamais celui en ligne). */
function MoreMenu({
  theme,
  colorsLink = false,
  workOn,
  onDelete,
  deleteDisabled,
}: {
  theme: Theme;
  colorsLink?: boolean;
  /** Travailler au brouillon dessus (modèles et anciens thèmes : l'action vit ici). */ workOn?: () => void;
  onDelete?: () => void;
  deleteDisabled?: boolean;
}) {
  const t = useTranslations("themes");
  const id = encodeURIComponent(theme.id);
  const items: ThemeMenuItem[] = [];
  if (workOn)
    items.push({
      key: "work",
      label: t("workOnDraft"),
      icon: "pencil",
      onSelect: workOn,
      testId: "theme-work",
    });
  if (colorsLink)
    items.push({
      key: "colors",
      label: t("viewColors"),
      icon: "eye",
      href: `/admin/themes/${id}#couleurs`,
      testId: "theme-da-link",
      help: t("viewColorsHelp"),
    });
  items.push({
    key: "export",
    label: t("exportTheme"),
    icon: "download",
    href: `/admin/api/themes/${id}/export`,
    download: `theme-${theme.id}.zip`,
    onSelect: () => toast(t("exportToast", { id: theme.id })),
    help: t("exportHelp"),
  });
  if (onDelete || deleteDisabled)
    items.push({
      key: "delete",
      label: t("deleteThemeItem"),
      icon: "trash",
      danger: true,
      onSelect: onDelete,
      disabled: !onDelete,
      testId: "old-delete",
      help: t("deleteThemeHelp"),
    });
  return (
    <ThemeMenu
      label={t("moreActionsFor", { name: theme.name })}
      title={t("actionsOf", { name: theme.name })}
      items={items}
      align="end"
    />
  );
}

export type NewVersionNotice = { version: number; via: string } | null;

export default function ThemeList({
  library,
  accents,
  thumbs = {},
  preparing = null,
  previousId = null,
  customColors = {},
  editorPageId = null,
  notice = null,
  frameSetting = null,
}: {
  library: {
    activeId: string;
    mine: MineState | null;
    models: Theme[];
    olds: OldTheme[];
  };
  accents: { id: number; title: string; accent: string }[];
  /** Vignettes générées des modèles (id → chemin public). */
  thumbs?: Record<string, string | null>;
  /** Aperçu en cours d'un thème pas encore en ligne (identifiant d'aperçu : un thème, ou `<thème>@<n>`) et son nom. */
  preparing?: { id: string; name: string } | null;
  /** Thème qui était en ligne avant le dernier changement. */
  previousId?: string | null;
  /** Couleurs personnalisées du site, publiées par-dessus le thème en ligne. */
  customColors?: SitePalette;
  /** Une version vient d'être créée (kit, import…) : encart « Nouvelle version ». */
  notice?: NewVersionNotice;
  /** Page que « Travailler au brouillon dessus » ouvre : la dernière modifiée, sinon l'accueil (lot 63). */
  editorPageId?: number | null;
  /** Réglage « Cadre du thème sur toutes les photos » (rendu par la page, sous les bandeaux). */
  frameSetting?: React.ReactNode;
}) {
  const router = useRouter();
  const t = useTranslations("themes");
  const locale = useLocale();
  const { activeId, mine, models, olds } = library;
  const [pending, setPending] = useState<Pending>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const [keepColors, setKeepColors] = useState(true);
  const all: Theme[] = [
    ...models,
    ...olds.map((o) => o.theme),
    ...(mine ? [mine.theme] : []),
  ];
  const liveTheme =
    activeId === mine?.id
      ? (mine?.published ?? mine?.theme)
      : all.find((t) => t.id === activeId);
  const previous = previousId
    ? all.find((t) => t.id === previousId)
    : undefined;
  const customNames = [
    ...SITE_ROLES.filter((r) => customColors[r.key]).map((r) => r.name),
    ...NUANCE_KEYS.filter(
      (k) => customColors[k] && customColors[k] !== "auto",
    ).map((k) => SITE_NUANCES[k].name),
  ];
  const hasCustom = customNames.length > 0;
  // Aperçu : une version précise (`<thème>@<n>`), le brouillon de Mon thème, ou un autre thème.
  const previewVersion = preparing
    ? /@(\d+)$/.exec(preparing.id)?.[1]
    : undefined;
  const previewBase = preparing?.id.replace(/@\d+$/, "");
  const previewsMineDraft = Boolean(
    mine && preparing && !previewVersion && preparing.id === mine.id,
  );
  const previewTheme =
    preparing && !previewVersion && !previewsMineDraft
      ? all.find((t) => t.id === preparing.id)
      : undefined;

  /** Mise en ligne, puis un toast « Revenir au thème précédent » pendant un temps raisonnable (et l'encart permanent). */
  const publish = (theme: Theme, resetColors: boolean, isMine: boolean) =>
    startTransition(async () => {
      setError(null);
      const before = liveTheme;
      const result = await activateThemeAction(theme.id, { resetColors });
      if (!result.ok) {
        setError(result.message ?? t("actionFailed"));
        return;
      }
      setPending(null);
      toast(
        isMine
          ? t("publishedMine", {
              name: theme.name,
              version: mine?.version ?? "",
            })
          : t("published", { name: theme.name }),
        "success",
        before && before.id !== theme.id
          ? {
              label: t("revertTo", { name: before.name }),
              run: () => void revert(before),
            }
          : undefined,
        UNDO_MS,
      );
      router.refresh();
    });
  const revert = (to: Theme) =>
    startTransition(async () => {
      const result = await activateThemeAction(to.id);
      if (!result.ok)
        return toast(result.message ?? t("actionFailed"), "error");
      toast(t("backOnline", { name: to.name }));
      router.refresh();
    });
  const resetColors = () =>
    startTransition(async () => {
      const result = await resetSiteColorsAction();
      if (!result.ok)
        return toast(result.message ?? t("actionFailed"), "error");
      toast(t("colorsBack"));
      router.refresh();
    });
  /** Lot 63 : prépare ce thème (aperçu admin) puis ouvre l'éditeur dessus, sur la dernière page modifiée. */
  const [working, setWorking] = useState<string | null>(null);
  const workOn = async (theme: Theme) => {
    if (working) return;
    setWorking(theme.id);
    const target = editorPageId
      ? `/admin/pages/${editorPageId}/editer`
      : "/admin/pages";
    try {
      const res = await fetch("/admin/apercu", {
        method: "POST",
        body: new URLSearchParams({ id: theme.id, retour: target }),
        credentials: "same-origin",
        redirect: "manual",
      });
      if (res.status >= 400) throw new Error(String(res.status));
      window.location.assign(target);
    } catch {
      setWorking(null);
      toast(t("openFailed"), "error");
    }
  };
  const stopPreview = async (done: () => void) => {
    try {
      await fetch("/admin/apercu/quitter", {
        method: "POST",
        body: new URLSearchParams({ retour: "/admin/themes" }),
        credentials: "same-origin",
        redirect: "manual",
      });
    } catch {
      /* hors ligne : l'état affiché sera rafraîchi */
    }
    done();
  };

  /** « Utiliser ce modèle » : sans Mon thème, il est créé ; avec, la fenêtre demande remplacer / second thème / annuler. */
  const chooseModel = (model: Theme) => {
    if (mine) {
      setError(null);
      setPending({ kind: "replace", model });
      return;
    }
    startTransition(async () => {
      const result = await applyModelAction(model.id);
      if (!result.ok) return toast(result.message, "error");
      toast(
        result.data.published
          ? t("mineCreatedLive", { name: model.name })
          : t("mineCreatedDraft", { name: model.name }),
      );
      router.refresh();
    });
  };
  const replaceWith = (model: Theme, mode: "replace" | "second") =>
    startTransition(async () => {
      setError(null);
      const result = await applyModelAction(model.id, mode);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setPending(null);
      if (mode === "second") {
        toast(t("secondCreated", { name: model.name }));
        router.refresh();
      } else {
        toast(
          t("newVersionFrom", {
            version: result.data.version,
            name: model.name,
          }),
        );
        router.push(`/admin/themes?nouvelle=${result.data.version}&via=model`);
      }
    });
  const adopt = (old: Theme) =>
    startTransition(async () => {
      const result = await adoptOldThemeAction(old.id);
      if (!result.ok) return toast(result.message, "error");
      toast(t("adopted", { name: old.name, version: result.data.version }));
      router.push(`/admin/themes?nouvelle=${result.data.version}&via=adopt`);
    });
  const remove = (theme: Theme) =>
    startTransition(async () => {
      setError(null);
      const result = await deleteThemeAction(theme.id);
      if (!result.ok) {
        setError(result.message ?? t("actionFailed"));
        return;
      }
      setPending(null);
      toast(t("removed", { name: theme.name }));
      router.refresh();
    });

  const shown = (theme: Theme): Theme =>
    // Ce qui serait vraiment publié : les couleurs personnalisées par-dessus le thème (pastilles).
    hasCustom
      ? {
          ...theme,
          tokens: {
            ...theme.tokens,
            color: applySitePalette(
              theme.tokens.color,
              theme.tokens.palette,
              customColors,
            ).color,
          },
        }
      : theme;

  const mineDiffers = Boolean(
    mine &&
    mine.publishedVersion != null &&
    mine.publishedVersion !== mine.version,
  );
  const mineNeedsPublish = Boolean(mine && (!mine.live || mineDiffers));
  const openActivate = (theme: Theme, isMine: boolean) =>
    setPending({ kind: "activate", theme, mine: isMine });
  const liveBadge = (
    <span className="tl-status tl-status--ok" data-testid="theme-live">
      <Ico d={CHECK} />
      {t("live")}
    </span>
  );
  const workingBadge = (
    <span className="tl-status tl-status--info" data-testid="theme-preparing">
      <Ico d={EYE} />
      {t("working")}
    </span>
  );

  return (
    <>
      <div className="tl-stack">
        {liveTheme && (
          <div
            className="tl-banner tl-banner--ok"
            role="status"
            data-testid="theme-live-banner"
          >
            <Ico d={CHECK} size={20} />
            <div className="tl-banner__body">
              <b>
                {t.rich("liveBanner", {
                  name: liveTheme.name,
                  b: (c) => <>{c}</>,
                })}
                {mine?.live ? (
                  <span>
                    {" "}
                    {t("liveVersion", { version: mine.publishedVersion ?? "" })}
                  </span>
                ) : null}
              </b>
            </div>
          </div>
        )}
        {notice && mine && (
          <div
            className="tl-banner tl-banner--info"
            role="status"
            data-testid="new-version-notice"
          >
            <Ico d={INFO} size={20} />
            <div className="tl-banner__body">
              <b>{t("newVersionTitle", { version: notice.version })}</b>
              <p>
                {t("newVersionBody", {
                  via: notice.via,
                  current: mine.live
                    ? t("currentVersion", {
                        version: mine.publishedVersion ?? "",
                      })
                    : liveTheme
                      ? t("currentTheme", { name: liveTheme.name })
                      : t("currentThemeFallback"),
                })}
              </p>
            </div>
            <div className="th-banner-acts">
              <PreviewButton
                id={mine.id}
                small
                label={t("preview")}
                testId="notice-preview"
              />
              <button
                type="button"
                className="tl-btn tl-btn--sm"
                onClick={() => openActivate(mine.theme, true)}
                data-testid="notice-publish"
              >
                {t("publishVersion")}
              </button>
              <Link
                className="tl-btn tl-btn--quiet tl-btn--sm"
                href="/admin/themes"
              >
                {t("later")}
              </Link>
            </div>
          </div>
        )}
        {preparing && (
          <div
            className="tl-banner tl-banner--info"
            role="status"
            data-testid="theme-preparing-banner"
          >
            <Ico d={INFO} size={20} />
            <div className="tl-banner__body">
              <b>
                {previewVersion
                  ? t.rich("prepVersion", {
                      version: previewVersion ?? "",
                      name: mine?.name ?? t("mineTitle"),
                      b: (c) => <>{c}</>,
                    })
                  : previewsMineDraft
                    ? t.rich("prepDraft", {
                        version: mine?.version ?? "",
                        name: mine?.name ?? "",
                        b: (c) => <>{c}</>,
                      })
                    : t.rich("prepTheme", {
                        name: preparing.name,
                        b: (c) => <>{c}</>,
                      })}
              </b>
            </div>
            <div className="th-banner-acts">
              {/* Un seul primaire à l'écran : sous un bandeau « Nouvelle version », « Publier » passe en secondaire. */}
              {previewsMineDraft && mine && (
                <button
                  type="button"
                  className={`tl-btn tl-btn--sm${notice ? "" : " tl-btn--primary"}`}
                  onClick={() => openActivate(mine.theme, true)}
                >
                  {t("publishVersion")}
                </button>
              )}
              {previewTheme && !previewTheme.preset && (
                <button
                  type="button"
                  className="tl-btn tl-btn--sm tl-btn--primary"
                  onClick={() => openActivate(previewTheme, false)}
                >
                  {t("goLive")}
                </button>
              )}
              {previewTheme?.preset && (
                <button
                  type="button"
                  className="tl-btn tl-btn--sm tl-btn--primary"
                  onClick={() => chooseModel(previewTheme)}
                  disabled={busy}
                >
                  {t("useModel")}
                </button>
              )}
              <button
                type="button"
                className="tl-btn tl-btn--sm"
                onClick={() => void stopPreview(() => router.refresh())}
                data-testid="theme-stop-preview"
              >
                {t("stopPreview")}
              </button>
            </div>
          </div>
        )}
        {hasCustom && (
          <div
            className="tl-banner tl-banner--info"
            role="note"
            data-testid="custom-colors-notice"
          >
            <Ico d={INFO} size={20} />
            <div className="tl-banner__body">
              <b>
                {t.rich("customColors", {
                  names: customNames.join(", ").toLowerCase(),
                  b: (c) => <>{c}</>,
                })}
              </b>
            </div>
            <button
              type="button"
              className="tl-btn tl-btn--sm"
              onClick={resetColors}
              disabled={busy}
              data-testid="custom-colors-reset"
            >
              {t("resetToTheme")}
            </button>
          </div>
        )}
        {previous && (
          <p className="tl-help" data-testid="theme-previous">
            {t.rich("previousTheme", {
              name: previous.name,
              b: (c) => <b>{c}</b>,
            })}{" "}
            <button
              type="button"
              className="tl-btn tl-btn--quiet tl-btn--sm"
              onClick={() => revert(previous)}
              disabled={busy}
              data-testid="theme-revert"
            >
              {t("revertPrevious")}
            </button>
          </p>
        )}
        {frameSetting}
      </div>

      {/* ---- Mon thème ---- */}
      <section
        className="tl-section"
        aria-labelledby="themes-mine-title"
        data-testid="mine-section"
      >
        <div className="tl-section__head">
          <h2 className="tl-section__title" id="themes-mine-title">
            {t("mineTitle")}
          </h2>
        </div>
        {mine ? (
          <section
            className="tl-panel th-mine th-card"
            aria-labelledby={`theme-${mine.id}`}
            data-active={mine.live}
            data-preparing={previewsMineDraft || undefined}
            data-testid="mine-card"
          >
            <div className="th-art">
              <LiveThumb
                themeRef={mine.id}
                stamp={`${mine.version}-${mine.updatedAt}`}
                theme={shown(mine.theme)}
              />
            </div>
            <div className="th-mine__body">
              <div className="th-mine__head">
                <h3 className="th-card__title" id={`theme-${mine.id}`}>
                  {mine.name}
                </h3>
                {mine.live ? (
                  liveBadge
                ) : (
                  <span
                    className="tl-status tl-status--neutral"
                    data-testid="mine-draft-badge"
                  >
                    <Ico d={HISTORY} />
                    {t("draft")}
                  </span>
                )}
                {previewsMineDraft && workingBadge}
              </div>
              <p className="tl-meta" data-testid="mine-based-on">
                {mine.basedOn
                  ? t("basedOn", { name: mine.basedOn })
                  : t("ownTheme")}
              </p>
              <p className="tl-meta" data-testid="mine-version">
                {t("versionLine", {
                  version: mine.version,
                  when: formatWhen(mine.updatedAt, locale),
                })}
              </p>
              <p data-testid="mine-state">
                <b>
                  {mine.live
                    ? mineDiffers
                      ? t("stateLiveDraft", {
                          published: mine.publishedVersion ?? "",
                          version: mine.version,
                        })
                      : t("stateLive", {
                          published: mine.publishedVersion ?? "",
                        })
                    : mine.publishedVersion != null
                      ? t("stateOffline", {
                          published: mine.publishedVersion,
                          version: mine.version,
                        })
                      : t("stateNever", { version: mine.version })}
                </b>
              </p>
              <ThemeSwatches theme={shown(mine.theme)} />
              <div className="th-card__acts th-card__acts--pad">
                {mineNeedsPublish && (
                  <button
                    type="button"
                    className={`tl-btn${notice || preparing ? "" : " tl-btn--primary"}`}
                    onClick={() => openActivate(mine.theme, true)}
                    data-testid="mine-publish"
                  >
                    {mine.live ? t("publishVersion") : t("goLiveVersion")}
                  </button>
                )}
                {mineNeedsPublish && (
                  <button
                    type="button"
                    className="tl-btn"
                    disabled={working !== null}
                    onClick={() => void workOn(mine.theme)}
                    data-testid="theme-work"
                  >
                    {t("workOnDraft")}
                  </button>
                )}
                <Link
                  className="tl-btn"
                  href={`/admin/themes/${encodeURIComponent(mine.id)}`}
                  data-testid="mine-edit"
                >
                  {t("edit")}
                </Link>
                <PreviewButton id={mine.id} testId="mine-preview" />
              </div>
              <div className="th-card__acts">
                <KitMenu theme={mine.theme} />
                <Link
                  className="tl-btn tl-btn--quiet"
                  href={`/admin/themes/${encodeURIComponent(mine.id)}/versions`}
                  data-testid="mine-history"
                >
                  <Ico d={HISTORY} />
                  {t("history", { count: mine.versions })}
                </Link>
                <MoreMenu theme={mine.theme} />
              </div>
            </div>
          </section>
        ) : (
          <div className="tl-empty" data-testid="mine-empty">
            <div className="tl-empty__sheet" aria-hidden="true" />
            <h3 className="tl-empty__title">{t("emptyTitle")}</h3>
            <p className="tl-empty__text">
              {t.rich("emptyBody", { b: (c) => <b>{c}</b> })}
            </p>
            {liveTheme && (
              <p className="tl-help">
                {t("emptyLive", { name: liveTheme.name })}
              </p>
            )}
          </div>
        )}
      </section>

      {/* ---- Repartir d'un modèle ---- */}
      <section
        className="tl-section"
        aria-labelledby="themes-models-title"
        data-testid="models-section"
      >
        <div className="tl-section__head">
          <h2 className="tl-section__title" id="themes-models-title">
            {mine ? t("modelsRestart") : t("modelsTitle")}
          </h2>
          <p className="tl-section__help">
            {mine ? t("modelsHelpReplace") : t("modelsHelpCreate")}
          </p>
        </div>
        <div className="th-cards">
          {models.map((theme) => {
            const isActive = theme.id === activeId;
            const isPreparing = previewTheme?.id === theme.id;
            return (
              <section
                key={theme.id}
                className="tl-panel th-card"
                aria-labelledby={`theme-${theme.id}`}
                data-active={isActive}
                data-preparing={isPreparing || undefined}
                data-model=""
              >
                <div className="th-card__head">
                  <h3 className="th-card__title" id={`theme-${theme.id}`}>
                    {theme.name}
                  </h3>
                  {isActive ? (
                    liveBadge
                  ) : isPreparing ? (
                    workingBadge
                  ) : (
                    <span className="tl-badge tl-badge--outline">
                      {t("modelTag")}
                    </span>
                  )}
                </div>
                <div className="th-art">
                  <ThemeThumb theme={shown(theme)} src={thumbs[theme.id]} />
                </div>
                <ThemeSwatches theme={shown(theme)} />
                {hasCustom && <p className="tl-help">{t("customNote")}</p>}
                <div className="th-card__acts">
                  <button
                    type="button"
                    className="tl-btn tl-btn--sm"
                    onClick={() => chooseModel(theme)}
                    disabled={busy}
                    data-testid="use-model"
                  >
                    {t("useModel")}
                  </button>
                  <PreviewButton id={theme.id} small />
                  <MoreMenu
                    theme={theme}
                    colorsLink
                    workOn={
                      !isActive && working === null
                        ? () => void workOn(theme)
                        : undefined
                    }
                  />
                </div>
              </section>
            );
          })}
        </div>
      </section>

      {/* ---- Mes anciens thèmes ---- */}
      {olds.length > 0 && (
        <section className="tl-section">
          <details
            className="th-fold"
            data-testid="olds-section"
            open={
              Boolean(
                previewTheme &&
                olds.some((o) => o.theme.id === previewTheme.id),
              ) || undefined
            }
          >
            <summary>{t("oldsTitle", { count: olds.length })}</summary>
            <div className="th-fold__body">
              <p className="tl-help">{t("oldsHelp")}</p>
              <div className="th-cards th-cards--2">
                {olds.map(({ theme, updatedAt }) => {
                  const isActive = theme.id === activeId;
                  const isPreparing = previewTheme?.id === theme.id;
                  return (
                    <section
                      key={theme.id}
                      className="tl-panel th-card"
                      aria-labelledby={`theme-${theme.id}`}
                      data-active={isActive}
                      data-preparing={isPreparing || undefined}
                      data-old=""
                    >
                      <div className="th-card__head">
                        <h3 className="th-card__title" id={`theme-${theme.id}`}>
                          {theme.name}
                        </h3>
                        {isActive ? (
                          liveBadge
                        ) : isPreparing ? (
                          workingBadge
                        ) : (
                          <span className="tl-badge tl-badge--outline">
                            {t("oldTag")}
                          </span>
                        )}
                      </div>
                      <div className="th-art">
                        <LiveThumb
                          themeRef={theme.id}
                          stamp={updatedAt}
                          theme={shown(theme)}
                        />
                      </div>
                      <ThemeSwatches theme={shown(theme)} />
                      <p className="tl-meta">
                        {t("modifiedOn", {
                          when: formatWhen(updatedAt, locale),
                        })}
                      </p>
                      <div className="th-card__acts">
                        <button
                          type="button"
                          className="tl-btn tl-btn--sm"
                          onClick={() => adopt(theme)}
                          disabled={busy}
                          data-testid="old-adopt"
                        >
                          {t("adopt")}
                        </button>
                        <PreviewButton id={theme.id} small />
                        <MoreMenu
                          theme={theme}
                          workOn={
                            !isActive && working === null
                              ? () => void workOn(theme)
                              : undefined
                          }
                          onDelete={
                            isActive
                              ? undefined
                              : () => setPending({ kind: "delete", theme })
                          }
                          deleteDisabled={isActive}
                        />
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          </details>
        </section>
      )}

      <ConfirmDialog
        open={pending?.kind === "activate"}
        title={
          pending?.kind === "activate" && pending.mine
            ? t("activateMineTitle", {
                version: mine?.version ?? "",
                name: pending.theme.name,
              })
            : t("activateTitle", {
                name: pending?.kind === "activate" ? pending.theme.name : "",
              })
        }
        confirmLabel={
          pending?.kind === "activate" && pending.mine
            ? t("publish")
            : t("goLive")
        }
        busy={busy}
        onClose={() => {
          setPending(null);
          setError(null);
          setKeepColors(true);
        }}
        onConfirm={() =>
          pending?.kind === "activate" &&
          publish(pending.theme, hasCustom && !keepColors, pending.mine)
        }
        extra={
          pending?.kind === "activate" && (
            <PreviewButton
              id={pending.theme.id}
              label={t("previewFirst")}
              link
            />
          )
        }
      >
        <p className="tl-swap" data-testid="activate-swap">
          <span>
            {pending?.kind === "activate" && pending.mine && mine?.live
              ? t("stateLive", { published: mine.publishedVersion ?? "" })
              : (liveTheme?.name ?? t("noTheme"))}
          </span>
          <span aria-hidden="true">→</span>
          <b>
            {pending?.kind === "activate" && pending.mine
              ? t("swapMine", {
                  name: pending.theme.name,
                  version: mine?.version ?? "",
                })
              : pending?.kind === "activate"
                ? pending.theme.name
                : ""}
          </b>
        </p>
        <p>{t("visitorsSee")}</p>
        {pending?.kind === "activate" &&
          pending.mine &&
          mine?.live &&
          mine.published && (
            <ul className="th-diff" data-testid="activate-changes">
              {SITE_ROLES.filter(
                (r) =>
                  String(pending.theme.tokens.color[r.key]).toLowerCase() !==
                  String(mine.published!.tokens.color[r.key]).toLowerCase(),
              ).map((r) => (
                <li key={r.key}>
                  {t("roleChange", { name: r.name })}{" "}
                  <i
                    style={{ background: mine.published!.tokens.color[r.key] }}
                    aria-hidden="true"
                  />{" "}
                  <span className="tl-mono">
                    {mine.published!.tokens.color[r.key]}
                  </span>{" "}
                  <span aria-hidden="true">→</span>{" "}
                  <i
                    style={{ background: pending.theme.tokens.color[r.key] }}
                    aria-hidden="true"
                  />{" "}
                  <span className="tl-mono">
                    {pending.theme.tokens.color[r.key]}
                  </span>
                </li>
              ))}
            </ul>
          )}
        {hasCustom && (
          <fieldset className="th-radios" data-testid="activate-colors">
            <legend>{t("customLegend")}</legend>
            <p className="tl-help">
              {t("customKeep", {
                names: customNames.slice(0, 3).join(", ").toLowerCase(),
              })}
            </p>
            <label className="tl-radio">
              <input
                type="radio"
                name="keep-colors"
                checked={keepColors}
                onChange={() => setKeepColors(true)}
              />{" "}
              {t("keepThem")}
            </label>
            <label className="tl-radio">
              <input
                type="radio"
                name="keep-colors"
                checked={!keepColors}
                onChange={() => setKeepColors(false)}
              />{" "}
              {t("useNewColors")}
            </label>
          </fieldset>
        )}
        {pending?.kind === "activate" &&
          (() => {
            const ignored = accents.filter((a) =>
              accentProblem(a.accent, pending.theme.tokens.color),
            );
            return ignored.length > 0 ? (
              <div className="tl-banner tl-banner--warn">
                <Ico d={WARN} size={20} />
                <div className="tl-banner__body">
                  <b>{t("accentWarn")}</b>
                  <ul className="th-refs">
                    {ignored.map((a) => (
                      <li key={a.id}>
                        <Link href={`/admin/pages/${a.id}`}>{a.title}</Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : null;
          })()}
        {error && <ErrorBanner message={error} />}
      </ConfirmDialog>

      <ConfirmDialog
        open={pending?.kind === "replace"}
        title={t("replaceTitle", {
          version: mine?.version ?? "",
          name: pending?.kind === "replace" ? pending.model.name : "",
        })}
        confirmLabel={t("replace")}
        busy={busy}
        onClose={() => {
          setPending(null);
          setError(null);
        }}
        onConfirm={() =>
          pending?.kind === "replace" && replaceWith(pending.model, "replace")
        }
        extra={
          pending?.kind === "replace" && (
            <button
              type="button"
              className="tl-btn"
              onClick={() => replaceWith(pending.model, "second")}
              disabled={busy}
              data-testid="replace-second"
            >
              {t("createSecond")}
            </button>
          )
        }
      >
        <p data-testid="replace-text">
          {t("replaceText", { version: mine?.version ?? "" })}
        </p>
        <p>{t("replaceHelp", { version: mine?.version ?? "" })}</p>
        {error && <ErrorBanner message={error} />}
      </ConfirmDialog>

      <ConfirmDialog
        open={pending?.kind === "delete"}
        title={t("deleteTitle", {
          name: pending?.kind === "delete" ? pending.theme.name : "",
        })}
        confirmLabel={t("delete")}
        danger
        busy={busy}
        onClose={() => {
          setPending(null);
          setError(null);
        }}
        onConfirm={() => pending?.kind === "delete" && remove(pending.theme)}
      >
        <p>{t("deleteBody")}</p>
        {pending?.kind === "delete" && pending.theme.id === previewBase && (
          <p>{t("deletePreviewing")}</p>
        )}
        {error && <ErrorBanner message={error} />}
      </ConfirmDialog>
    </>
  );
}

function ErrorBanner({ message }: { message: string }) {
  const t = useTranslations("themes");
  return (
    <div className="tl-banner tl-banner--danger" role="alert">
      <Ico d={WARN} size={20} />
      <div className="tl-banner__body">
        <b>{t("actionFailed")}</b>
        {message !== t("actionFailed") && <p>{message}</p>}
      </div>
    </div>
  );
}
