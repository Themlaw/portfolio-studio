"use client";

/** Historique des versions de Mon thème (lot 60) : vignette réelle, date, résumé, [Prévisualiser] [Revenir à cette version] [Garder une copie à part]. */
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  keepVersionCopyAction,
  pinVersionAction,
  revertVersionAction,
} from "@/app/admin/(espace)/themes/actions";
import type { VersionInfo } from "@/lib/themes/versions";
import type { Theme } from "@/themes/schema";

import { Ico } from "./Ico";
import { PreviewButton } from "./ThemeList";

const STAR = [
  "M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z",
];
import LiveThumb from "./LiveThumb";
import { ConfirmDialog, toast } from "./editing";
import { formatWhen } from "./theme-format";

type Mine = {
  id: string;
  name: string;
  version: number;
  publishedVersion: number | null;
  live: boolean;
};

export default function ThemeVersions({
  mine,
  versions,
  themes = {},
}: {
  mine: Mine;
  versions: VersionInfo[];
  /** Maquette de chaque version (numéro → thème) : fond provisoire de la vignette. */ themes?: Record<
    number,
    Theme
  >;
}) {
  const router = useRouter();
  const t = useTranslations("themeVersions");
  const locale = useLocale();
  const [busy, startTransition] = useTransition();
  const [asking, setAsking] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const differs =
    mine.publishedVersion != null && mine.publishedVersion !== mine.version;
  const state = mine.live
    ? differs
      ? t("stateLiveDraft", {
          published: mine.publishedVersion ?? "",
          version: mine.version,
        })
      : t("stateLive", { published: mine.publishedVersion ?? "" })
    : mine.publishedVersion != null
      ? t("stateOffline", {
          published: mine.publishedVersion,
          version: mine.version,
        })
      : t("stateNever", { version: mine.version });

  const revert = (n: number, publish: boolean) =>
    startTransition(async () => {
      setError(null);
      const result = await revertVersionAction(mine.id, n, publish);
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setAsking(null);
      toast(
        t(publish ? "revertedLive" : "revertedDraft", {
          n,
          version: result.data.version,
        }),
      );
      router.refresh();
    });
  const keep = (n: number) =>
    startTransition(async () => {
      const result = await keepVersionCopyAction(mine.id, n);
      if (!result.ok) return toast(result.message, "error");
      toast(t("copyKept", { name: result.data.name }));
      router.refresh();
    });
  const pin = (n: number, pinned: boolean) =>
    startTransition(async () => {
      const result = await pinVersionAction(mine.id, n, pinned);
      if (!result.ok) return toast(result.message, "error");
      toast(t(pinned ? "pinned" : "unpinned", { n }));
      router.refresh();
    });

  return (
    <>
      <p data-testid="versions-state">
        <b>{state}</b>
      </p>
      <ol className="th-vers" data-testid="versions-list">
        {versions.map((v) => (
          <li
            key={v.n}
            className="tl-panel th-ver"
            data-version={v.n}
            data-current={v.current || undefined}
            data-published={v.published || undefined}
          >
            <div className="th-art">
              <LiveThumb
                themeRef={`${mine.id}@${v.n}`}
                stamp={v.createdAt}
                theme={themes[v.n]}
              />
            </div>
            <div className="th-ver__body">
              <div className="th-mine__head">
                <h2 className="th-card__title">{t("version", { n: v.n })}</h2>
                {v.published &&
                  (mine.live ? (
                    <span className="tl-status tl-status--ok">
                      <Ico d={["M5 12.5l4.5 4.5L19 7.5"]} />
                      {t("live")}
                    </span>
                  ) : (
                    <span className="tl-badge tl-badge--outline">
                      {t("lastPublished")}
                    </span>
                  ))}
                {v.current && (
                  <span
                    className="tl-badge tl-badge--neutral"
                    data-testid="version-current"
                  >
                    {t("current")}
                  </span>
                )}
                {v.pinned && (
                  <span className="tl-badge" title={t("pinnedTitle")}>
                    <Ico d={STAR} /> {t("pinnedTag")}
                  </span>
                )}
              </div>
              <p className="tl-meta">{formatWhen(v.createdAt, locale)}</p>
              <p data-testid="version-summary">{v.summary}</p>
              <div className="th-card__acts">
                <PreviewButton
                  id={`${mine.id}@${v.n}`}
                  testId="version-preview"
                />
                {!v.current && (
                  <button
                    type="button"
                    className="tl-btn"
                    disabled={busy}
                    onClick={() =>
                      mine.live
                        ? (setError(null), setAsking(v.n))
                        : revert(v.n, false)
                    }
                    data-testid="version-revert"
                  >
                    {t("revert")}
                  </button>
                )}
                <button
                  type="button"
                  className="tl-btn"
                  disabled={busy}
                  onClick={() => keep(v.n)}
                  data-testid="version-copy"
                >
                  {t("keepCopy")}
                </button>
                <button
                  type="button"
                  className="tl-btn tl-btn--quiet"
                  disabled={busy}
                  onClick={() => pin(v.n, !v.pinned)}
                  data-testid="version-pin"
                  aria-pressed={v.pinned}
                >
                  <Ico d={STAR} />
                  {v.pinned ? t("unpin") : t("pin")}
                </button>
              </div>
            </div>
          </li>
        ))}
      </ol>

      <ConfirmDialog
        open={asking !== null}
        title={t("askTitle", { n: asking ?? "" })}
        confirmLabel={t("revertNoPublish")}
        busy={busy}
        onClose={() => {
          setAsking(null);
          setError(null);
        }}
        onConfirm={() => asking !== null && revert(asking, false)}
        extra={
          asking !== null && (
            <button
              type="button"
              className="tl-btn"
              disabled={busy}
              onClick={() => revert(asking, true)}
              data-testid="revert-publish"
            >
              {t("revertPublish")}
            </button>
          )
        }
      >
        <p>
          {t("askBody", {
            published: mine.publishedVersion ?? "",
            n: asking ?? "",
          })}
        </p>
        <p className="tl-muted">{t("askHelp")}</p>
        {error && <ErrorNote message={error} />}
      </ConfirmDialog>
      {error && asking === null && <ErrorNote message={error} />}
    </>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <div className="tl-banner tl-banner--danger" role="alert">
      <Ico d={["M12 4l9 16H3z", "M12 10v4M12 17h.01"]} size={20} />
      <div className="tl-banner__body">
        <p>{message}</p>
      </div>
    </div>
  );
}
