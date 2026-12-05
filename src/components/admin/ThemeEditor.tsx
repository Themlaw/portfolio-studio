"use client";

/**
 * Éditeur de thème guidé (lot 61) : un en-tête collant (nom, état, UN seul bouton « Enregistrer »), cinq étapes dans la colonne de
 * gauche, UNE ouverte à la fois (Couleurs, Textes, Cartes et cadres, Papier et motifs, Logo), l'aperçu en direct à droite (cadre de
 * l'accueil en draft mode, mis à jour par postMessage sans rechargement ; rechargé après chaque enregistrement pour les formes rendues
 * côté serveur). Sous 1100px, l'aperçu passe dans un onglet. « Précédent / Suivant » en bas de chaque étape, « Publier » à la dernière.
 *
 * Réglages avancés : chaque étape a son « Affiner (avancé) » replié, avec le compteur de réglages modifiés. Les réglages simplifiés
 * (Arrondi, Espacements) ne remplacent jamais les valeurs précises d'un thème tant qu'on n'y touche pas (src/themes/guided.ts).
 *
 * Couleurs (lots 19b, 29, 61) : les quatre couleurs de base (panneau « Couleurs » de l'éditeur visuel, en mode thème, survol = surlignage
 * dans l'aperçu), la lisibilité en une ligne, puis « Affiner » pour les autres couleurs (un seul bloc : plus de second éditeur de palette).
 * Un thème livré (`preset`) ne s'enregistre pas : à la première modification, on propose une copie modifiable et l'édition continue
 * dessus. Le thème en ligne demande une confirmation avant de publier.
 */
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import {
  activateThemeAction,
  closeEditSessionAction,
  duplicateThemeAction,
  saveThemeAction,
} from "@/app/admin/(espace)/themes/actions";
import { ColorsPanel, GUIDED_ROLES } from "./editor/SiteLookPanel";
import { pairsReadability } from "@/components/edit/readability";
import { useReadability } from "@/components/edit/useReadability";
import { themeTypeCss } from "@/lib/look";
import {
  customNuances,
  roundLevelOf,
  ROUND_LEVELS,
  spaceLevelOf,
  SPACE_LEVELS,
} from "@/themes/guided";
import { themeAttributes, themeToCss } from "@/themes/css";
import { FONT_STACKS } from "@/themes/font-stacks";
import type { FontId, KitAssets, Theme } from "@/themes/schema";

import {
  clone,
  ConfirmDialog,
  SaveBar,
  same,
  toast,
  useUnsavedGuard,
} from "./editing";
import { Advanced } from "./guide/controls";
import LogoStep from "./guide/LogoStep";
import PaperStep, { type PaperTab } from "./guide/PaperStep";
import ShapesStep from "./guide/ShapesStep";
import TextStep from "./guide/TextStep";
import KitDownloadButton from "./KitDownloadButton";
import { Ico } from "./Ico";
import PaletteEditor from "./PaletteEditor";
import type { SitePalette } from "@/lib/look";
import {
  applySitePalette,
  SITE_NUANCES,
  SITE_ROLES,
  sitePalettePairs,
} from "@/themes/site-palette";
import type { NuanceKey } from "@/themes/palette";
import type { BaseKey } from "@/themes/palette";
import { resolvePalette } from "@/themes/palette";

/* ---- Aperçu ------------------------------------------------------------- */

export type PreviewPage = { id: number; title: string };
export type HighlightLegend = {
  role: BaseKey | null;
  count: number;
  uses: string[];
};

function Preview({
  theme,
  themeId,
  reloadKey,
  highlight,
  onLegend,
  pages,
  pushRef,
}: {
  theme: Theme;
  themeId: string;
  reloadKey: number;
  /** Envoi immédiat d'un thème au cadre, depuis un gestionnaire d'évènement (avant le rendu React : l'aperçu suit la saisie). */
  pushRef: { current: ((t: Theme) => void) | null };
  /** Rôle de couleur à surligner dans le cadre (null : rien). */
  highlight: BaseKey | null;
  onLegend: (legend: HighlightLegend) => void;
  pages: PreviewPage[];
}) {
  const t = useTranslations("themeEditor");
  const frame = useRef<HTMLIFrameElement>(null);
  // Page montrée : l'accueil, ou une page au choix (avec CE thème en essai, pas celui en ligne).
  const [pageId, setPageId] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [scale, setScale] = useState(0.5);
  const width = device === "desktop" ? 1280 : 390;
  const frameName = `apercu-${themeId}`;

  // Chargement (et rechargement après enregistrement) : formulaire natif vers
  // /admin/apercu, cible = le cadre. Draft mode + ce thème, sur l'accueil.
  useEffect(() => {
    form.current?.submit();
  }, [reloadKey, pageId]);

  const post = useCallback((t: Theme) => {
    frame.current?.contentWindow?.postMessage(
      {
        type: "portfolio:theme",
        css: [themeToCss(t), themeTypeCss(t)].filter(Boolean).join("\n"),
        attrs: themeAttributes(t),
      },
      window.location.origin,
    );
  }, []);
  const send = useCallback(() => post(theme), [post, theme]);
  useEffect(() => {
    pushRef.current = post;
    return () => {
      pushRef.current = null;
    };
  }, [post, pushRef]);

  // Surlignage d'un rôle (même code que la toile de l'éditeur visuel, côté cadre : PreviewBridge).
  const sendHighlight = useCallback(() => {
    frame.current?.contentWindow?.postMessage(
      { type: "portfolio:highlight", role: highlight },
      window.location.origin,
    );
  }, [highlight]);
  useEffect(() => {
    sendHighlight();
  }, [sendHighlight]);

  useEffect(() => {
    const t = setTimeout(send, 60);
    return () => clearTimeout(t);
  }, [send]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (
        e.origin !== window.location.origin ||
        e.source !== frame.current?.contentWindow
      )
        return;
      if (e.data?.type === "portfolio:ready") {
        send();
        sendHighlight();
      } else if (
        e.data?.type === "portfolio:highlight-info" &&
        Array.isArray(e.data.uses)
      ) {
        onLegend({
          role: e.data.role,
          count: Number(e.data.count) || 0,
          uses: e.data.uses
            .filter((u: unknown) => typeof u === "string")
            .slice(0, 8),
        });
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [send, sendHighlight, onLegend]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setScale(Math.min(1, el.clientWidth / width)),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, [width]);

  return (
    <div className="tl-sitepreview">
      <div className="tl-sitepreview__bar">
        <label className="th-previewpage">
          <span className="tl-muted">{t("previewLabel")}</span>
          <select
            className="tl-select tl-select--auto"
            aria-label={t("previewPage")}
            value={pageId}
            onChange={(e) => setPageId(Number(e.target.value))}
          >
            <option value={0}>{t("home")}</option>
            {pages.map((pg) => (
              <option key={pg.id} value={pg.id}>
                {pg.title}
              </option>
            ))}
          </select>
        </label>
        <div className="tl-seg" role="group" aria-label={t("previewWidth")}>
          <button
            type="button"
            aria-pressed={device === "desktop"}
            onClick={() => setDevice("desktop")}
          >
            {t("desktop")}
          </button>
          <button
            type="button"
            aria-pressed={device === "mobile"}
            onClick={() => setDevice("mobile")}
          >
            {t("mobile")}
          </button>
        </div>
      </div>
      <form
        ref={form}
        method="post"
        action="/admin/apercu"
        target={frameName}
        hidden
      >
        <input type="hidden" name="id" value={themeId} />
        {pageId > 0 && <input type="hidden" name="page" value={pageId} />}
        <input type="hidden" name="retour" value="/admin/themes" />
      </form>
      <div ref={box} className="tl-sitepreview__box th-previewbox">
        <iframe
          ref={frame}
          name={frameName}
          title={t("previewTitle")}
          className="th-previewframe"
          style={{
            width,
            height: `${100 / scale}%`,
            transform: `scale(${scale})`,
          }}
        />
      </div>
    </div>
  );
}

/* ---- Éditeur ------------------------------------------------------------ */

/** Couleurs tenues d'un thème livré vers sa copie (sessionStorage : l'édition continue sur la copie, sans rien enregistrer). */
const carryKey = (copyId: string) => `portfolio:couleurs-copie:${copyId}`;

export const STEPS = [
  { id: "couleurs" },
  { id: "textes" },
  { id: "cartes" },
  { id: "papier" },
  { id: "logo" },
] as const;
export type StepId = (typeof STEPS)[number]["id"];
const stepOf = (v: unknown): StepId =>
  STEPS.find((s) => s.id === v)?.id ?? "couleurs";

/** Lisibilité en une ligne (« Lisible » / « Difficile à lire sur le fond »), le détail dépliable. Jamais bloquant. */
function Readability({
  colors,
  palette,
}: {
  colors: Theme["tokens"]["color"];
  palette: Theme["tokens"]["palette"];
}) {
  const t = useTranslations("themeEditor");
  const read = useReadability();
  const pairs = sitePalettePairs(colors, palette, undefined);
  const bad = pairs.filter((p) => !p.ok);
  return (
    <div
      className={`tl-banner ${bad.length === 0 ? "tl-banner--ok" : "tl-banner--warn"} th-read`}
      data-ok={bad.length === 0}
      data-testid="readability"
    >
      <Ico
        d={
          bad.length === 0
            ? ["M5 12.5l4.5 4.5L19 7.5"]
            : ["M12 4l9 16H3z", "M12 10v4M12 17h.01"]
        }
        size={20}
      />
      <div className="tl-banner__body">
        <p role="status">
          {bad.length === 0
            ? t.rich("readable", { b: (c) => <b className="th-inl">{c}</b> })
            : t.rich("unreadable", {
                list: `${bad
                  .slice(0, 3)
                  .map((p) => p.label.toLowerCase())
                  .join(", ")}${bad.length > 3 ? "…" : ""}`,
                b: (c) => <b className="th-inl">{c}</b>,
              })}
        </p>
        <details className="th-read__detail">
          <summary>{t("seeDetail")}</summary>
          <ul>
            {pairs.map((p) => (
              <li key={p.label} data-ok={p.ok} title={read.tip(p.ratio)}>
                {t("pairLine", {
                  mark: p.ok ? "✓" : "✗",
                  label: p.label,
                  verdict: read.word(pairsReadability([p])),
                })}
              </li>
            ))}
          </ul>
        </details>
      </div>
    </div>
  );
}

export default function ThemeEditor({
  initial,
  isActive,
  sitePalette = {},
  pages = [],
  editorHref,
  activeName,
  initialStep,
  initialTab,
  wallpapers,
  favicon,
  mine = null,
}: {
  initial: Theme;
  isActive: boolean;
  sitePalette?: SitePalette;
  pages?: PreviewPage[];
  /** Éditeur de page (surcharge des couleurs du site) : cible du lien de l'avertissement. */
  editorHref?: string;
  /** Nom du thème actuellement en ligne (fenêtre « Publier » d'un thème hors ligne). */
  activeName?: string;
  /** Étape ouverte à l'arrivée (`?etape=`), et onglet de l'étape « Papier et motifs » (`?onglet=papiers-peints`). */
  initialStep?: string;
  initialTab?: string;
  /** Bibliothèque des papiers peints (page « Papiers peints » d'avant, rendue par le serveur : onglet de l'étape 4). */
  wallpapers?: ReactNode;
  /** Icône de l'onglet (lot 83), rendue par le serveur : le même composant que dans Réglages → Référencement (un seul réglage de site). */
  favicon?: ReactNode;
  /**
   * Mon thème (lot 60) : « Enregistrer » crée ou met à jour la version en cours (un brouillon), jamais le site public ; « Publier cette version »
   * (en-tête et dernière étape) met la version en ligne. `isActive` vaut alors false (aucune confirmation « en ligne » à l'enregistrement).
   */
  mine?: {
    version: number;
    publishedVersion: number | null;
    live: boolean;
    published: Theme | null;
  } | null;
}) {
  const router = useRouter();
  const t = useTranslations("themeEditor");
  const preset = initial.preset;
  const [step, setStep] = useState<StepId>(() => stepOf(initialStep));
  const [paperTab, setPaperTab] = useState<PaperTab>(
    initialTab === "papiers-peints" ? "papiers-peints" : "fond",
  );
  const [hl, setHl] = useState<BaseKey | null>(null);
  const [legend, setLegend] = useState<HighlightLegend | null>(null);
  const [copying, startCopying] = useTransition();
  const [confirmLive, setConfirmLive] = useState(false);
  const [confirmPublish, setConfirmPublish] = useState(false);
  const pushRef = useRef<((t: Theme) => void) | null>(null);
  const [saved, setSaved] = useState(initial);
  const [theme, setTheme] = useState(() => clone(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [version, setVersion] = useState(mine?.version ?? 0);
  const isMine = Boolean(mine);
  const differs = Boolean(
    mine && mine.publishedVersion != null && mine.publishedVersion !== version,
  );
  const needsPublish = Boolean(mine && (!mine.live || differs));
  const [tab, setTab] = useState<"reglages" | "apercu">("reglages");
  const [reloadKey, setReloadKey] = useState(0);
  const dirty = !same(theme, saved);
  // Un thème livré ne s'enregistre pas : ses essais de couleurs ne retiennent pas la page.
  useUnsavedGuard(dirty && !preset, undefined, { object: initial.name });

  // Mon thème : à la sortie de l'éditeur, la séance d'édition est close (le prochain enregistrement crée une nouvelle version).
  useEffect(() => {
    if (!isMine) return;
    const id = initial.id;
    return () => {
      void closeEditSessionAction(id);
    };
  }, [isMine, initial.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- le numéro de version suit celui du serveur après un rafraîchissement.
    if (mine) setVersion(mine.version);
  }, [mine]);

  // Copie créée depuis un thème livré : les couleurs choisies sont reprises, non enregistrées.
  useEffect(() => {
    if (preset) return;
    try {
      const raw = sessionStorage.getItem(carryKey(initial.id));
      if (!raw) return;
      sessionStorage.removeItem(carryKey(initial.id));
      const carried = JSON.parse(raw) as {
        color?: Theme["tokens"]["color"];
        palette?: Theme["tokens"]["palette"];
      };
      if (!carried.color) return;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- reprise unique, après le montage : le stockage n'existe pas côté serveur.
      setTheme((t) => {
        const tokens = { ...t.tokens, color: carried.color! };
        if (carried.palette) tokens.palette = carried.palette;
        else delete tokens.palette;
        return { ...t, tokens };
      });
    } catch {
      /* stockage indisponible : la copie s'ouvre telle quelle */
    }
  }, [initial.id, preset]);

  const colors = theme.tokens.color;
  const setPalette = (
    color: Theme["tokens"]["color"],
    palette: Theme["tokens"]["palette"],
  ) =>
    setTheme((t) => {
      const tokens = { ...t.tokens, color };
      if (palette) tokens.palette = palette;
      else delete tokens.palette;
      return { ...t, tokens };
    });
  const setTokens = <K extends keyof Theme["tokens"]>(
    k: K,
    v: Partial<Theme["tokens"][K]>,
  ) =>
    setTheme((t) => ({
      ...t,
      tokens: { ...t.tokens, [k]: { ...t.tokens[k], ...v } },
    }));
  const setKit = (kit: KitAssets) =>
    setTheme((t) => {
      const assets = { ...t.assets };
      if (Object.keys(kit).length) assets.kit = kit;
      else delete assets.kit;
      return { ...t, assets };
    });

  /** Un correctif du panneau « Couleurs » ({ rôle: couleur }) posé sur les couleurs courantes (nuances dépendantes recalculées). */
  const patchBases = (patch: SitePalette) => {
    const next = applySitePalette(
      theme.tokens.color,
      theme.tokens.palette,
      patch,
    );
    const tokens = { ...theme.tokens, color: next.color };
    if (next.palette) tokens.palette = next.palette;
    else delete tokens.palette;
    const updated = { ...theme, tokens };
    // L'aperçu d'abord (même évènement, sans attendre le rendu de tout l'éditeur), puis l'état du formulaire.
    pushRef.current?.(updated);
    setTheme(updated);
  };
  /** Noms (en minuscules) des couleurs que le site remplace : rôles, puis nuances. */
  const overrideNames = (sp: SitePalette) =>
    [
      ...SITE_ROLES.filter((r) => sp[r.key]).map((r) => r.name),
      ...(Object.keys(SITE_NUANCES) as NuanceKey[])
        .filter((k) => sp[k])
        .map((k) => SITE_NUANCES[k].name),
    ]
      .map((n) => n.toLowerCase())
      .join(", ");
  const colorsChanged =
    !same(theme.tokens.color, saved.tokens.color) ||
    !same(theme.tokens.palette ?? null, saved.tokens.palette ?? null);

  // Thème livré : on garde un brouillon de couleurs en mémoire, la copie est proposée tout de suite.
  const makeCopy = () =>
    startCopying(async () => {
      const result = await duplicateThemeAction(initial.id);
      if (!result.ok) return toast(result.message, "error");
      try {
        sessionStorage.setItem(
          carryKey(result.data.id),
          JSON.stringify({
            color: theme.tokens.color,
            palette: theme.tokens.palette,
          }),
        );
      } catch {
        /* sans stockage, la copie s'ouvre avec les couleurs du thème livré */
      }
      toast(t("copyCreated", { copyName: `${initial.name} (copie)` }));
      router.push(`/admin/themes/${result.data.id}`);
    });

  /** Enregistrer : le thème en ligne demande d'abord une confirmation quand ses couleurs changent. */
  const save = () => {
    if (isActive && colorsChanged) {
      setConfirmLive(true);
      return;
    }
    persist();
  };
  const persist = () => {
    setConfirmLive(false);
    startSaving(async () => {
      const result = await saveThemeAction(initial.id, theme, isActive);
      if (!result.ok) {
        setError(result.message);
        setErrors(result.fieldErrors ?? {});
        return;
      }
      setError(null);
      setErrors({});
      setSaved(clone(theme));
      setReloadKey((k) => k + 1);
      if (isMine) {
        const v = (result.data as { version?: number } | null)?.version;
        if (v) setVersion(v);
        toast(t("savedDraft", { version: v ?? version }));
      } else toast(isActive ? t("savedLive") : t("saved"));
      // Hors de la transition : l'état « Enregistré » s'affiche sans attendre le rafraîchissement.
      setTimeout(() => router.refresh(), 0);
    });
  };

  /** « Publier » (dernière étape) : un thème en ligne s'enregistre (= publie) ; un thème hors ligne est enregistré puis mis en ligne. */
  const publish = () => {
    if (preset) return;
    if (isMine && !needsPublish && !dirty) return;
    if (isActive) {
      if (dirty) save();
      return;
    }
    setConfirmPublish(true);
  };
  const publishNow = () => {
    setConfirmPublish(false);
    startSaving(async () => {
      if (dirty) {
        const result = await saveThemeAction(initial.id, theme, false);
        if (!result.ok) {
          setError(result.message);
          setErrors(result.fieldErrors ?? {});
          return;
        }
        const v = isMine
          ? (result.data as { version?: number } | null)?.version
          : undefined;
        if (v) setVersion(v);
        setSaved(clone(theme));
        setReloadKey((k) => k + 1);
      }
      const live = await activateThemeAction(initial.id);
      if (!live.ok) {
        setError(live.message);
        return;
      }
      setError(null);
      setErrors({});
      toast(
        isMine
          ? t("publishedVersion", { version })
          : t("publishedTheme", { name: theme.name }),
      );
      setTimeout(() => router.refresh(), 0);
    });
  };

  const go = (id: StepId) => {
    setStep(id);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("etape", id);
      if (id !== "papier") url.searchParams.delete("onglet");
      window.history.replaceState(window.history.state, "", url);
    } catch {
      /* adresse non modifiable : l'étape reste choisie à l'écran */
    }
    // Le haut de l'étape ouverte reste en vue sous l'en-tête collant.
    requestAnimationFrame(() =>
      document
        .getElementById(`etape-${id}`)
        ?.scrollIntoView({ block: "start", behavior: "auto" }),
    );
  };
  const changePaperTab = (t: PaperTab) => {
    setPaperTab(t);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("etape", "papier");
      if (t === "papiers-peints") url.searchParams.set("onglet", t);
      else url.searchParams.delete("onglet");
      window.history.replaceState(window.history.state, "", url);
    } catch {
      /* adresse non modifiable */
    }
  };

  const tabsId = useId();
  const nuanceCount = customNuances(colors, theme.tokens.palette).length;
  const round = roundLevelOf(theme.tokens.radius, theme.variants.button);
  const space = spaceLevelOf(theme.tokens.space);
  const resolved = resolvePalette(colors, theme.tokens.palette);
  const logo = theme.assets.kit?.signature;

  /** Une ligne de résumé sous le titre de chaque étape : ce qui est choisi, d'un coup d'œil. */
  const summaries: Record<StepId, ReactNode> = {
    couleurs: (
      <span className="tl-colorchips tl-colorchips--tight" aria-hidden="true">
        {GUIDED_ROLES.map((k) => (
          <span
            key={k}
            className="tl-colorchip tl-colorchip--sm"
            style={{ ["--c" as string]: resolved[k] }}
          />
        ))}
      </span>
    ),
    textes: `${FONT_STACKS[theme.tokens.font.display as FontId].label} · ${FONT_STACKS[theme.tokens.font.body as FontId].label}`,
    cartes: t("summaryRound", {
      label: ROUND_LEVELS[round.index].label,
      precise: round.exact ? "no" : "yes",
    }),
    papier: t("summaryPaper", {
      texture: theme.variants.texture === "none" ? "none" : "dots",
      label: SPACE_LEVELS[space.index].label,
      precise: space.exact ? "no" : "yes",
    }),
    logo: logo
      ? logo.colors === true
        ? t("logoColors")
        : t("logoTextColor")
      : t("logoNone"),
  };

  /** Étapes 2 à 5 d'un thème livré : lecture seule, une copie modifiable est proposée. */
  const locked = preset ? (
    <div
      className="tl-banner tl-banner--info"
      role="note"
      data-testid="step-locked"
    >
      <Ico
        d={["M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0", "M12 11v6M12 7.5h.01"]}
        size={20}
      />
      <div className="tl-banner__body">
        <p>
          {t.rich("lockedNote", { b: (c) => <b className="th-inl">{c}</b> })}
        </p>
      </div>
      <button
        type="button"
        className="tl-btn tl-btn--sm"
        onClick={makeCopy}
        disabled={copying}
        data-testid="step-locked-copy"
      >
        {copying ? t("copying") : t("makeCopy")}
      </button>
    </div>
  ) : null;

  const INFO = ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0", "M12 11v6M12 7.5h.01"];
  const WARN = ["M12 4l9 16H3z", "M12 10v4M12 17h.01"];
  const hasOverride = Object.keys(sitePalette).length > 0;

  const stepContent: Record<StepId, ReactNode> = {
    couleurs: (
      <>
        {hasOverride && (
          <div
            className="tl-banner tl-banner--info"
            role="note"
            data-testid="da-site-override"
          >
            <Ico d={INFO} size={20} />
            <div className="tl-banner__body">
              <p>
                {t.rich("siteOverride", {
                  count: Object.keys(sitePalette).length,
                  names: overrideNames(sitePalette),
                  b: (c) => <b className="th-inl">{c}</b>,
                })}{" "}
                {editorHref ? (
                  <Link href={editorHref} data-testid="da-site-override-link">
                    {t("openPageEditor")}
                  </Link>
                ) : (
                  t("removeOverrides")
                )}
              </p>
            </div>
          </div>
        )}
        {preset && (
          <div
            className="tl-banner tl-banner--info"
            role="note"
            data-testid="da-preset-note"
          >
            <Ico d={INFO} size={20} />
            <div className="tl-banner__body">
              <p>
                {t.rich("presetNote", {
                  b: (c) => <b className="th-inl">{c}</b>,
                })}
              </p>
            </div>
          </div>
        )}
        {preset && colorsChanged && (
          <div
            className="tl-banner tl-banner--warn"
            role="alert"
            data-testid="da-copy-prompt"
          >
            <Ico d={WARN} size={20} />
            <div className="tl-banner__body">
              <b>{t("notSaved")}</b>
              <p>{t("copyHelp", { copyName: `${initial.name} (copie)` })}</p>
            </div>
            <div className="th-banner-acts">
              <button
                type="button"
                className="tl-btn tl-btn--sm"
                onClick={makeCopy}
                disabled={copying}
                data-testid="da-copy"
              >
                {copying ? t("copying") : t("makeCopy")}
              </button>
              <button
                type="button"
                className="tl-btn tl-btn--quiet tl-btn--sm"
                onClick={() => setTheme(clone(saved))}
              >
                {t("discard")}
              </button>
            </div>
          </div>
        )}
        <p className="tl-help">{t("colorsIntro")}</p>
        <ColorsPanel
          mode="theme"
          guided
          theme={{
            name: theme.name,
            color: colors,
            palette: theme.tokens.palette ?? null,
          }}
          baseline={saved.tokens.color}
          value={{}}
          onChange={patchBases}
          onHighlight={setHl}
          info={legend}
        />
        <Readability colors={colors} palette={theme.tokens.palette} />
        {!preset && (
          <>
            <Advanced
              id="couleurs"
              count={nuanceCount}
              hint={t("advancedHint")}
            >
              {hasOverride && (
                <p
                  className="tl-note"
                  role="note"
                  data-testid="site-palette-notice"
                >
                  {t("sitePaletteNotice", {
                    count: Object.keys(sitePalette).length,
                    names: overrideNames(sitePalette),
                  })}
                </p>
              )}
              <PaletteEditor
                colors={colors}
                palette={theme.tokens.palette}
                onChange={setPalette}
                errors={errors}
                hideBases={[...GUIDED_ROLES]}
                sample={false}
                intro={null}
              />
            </Advanced>
            <p className="tl-help" data-testid="da-state">
              {colorsChanged
                ? isActive
                  ? t("stateLive")
                  : t("stateChanged")
                : t("stateSaved")}
            </p>
          </>
        )}
      </>
    ),
    textes: preset ? (
      locked
    ) : (
      <TextStep
        theme={theme}
        onAir={(air) => setTokens("layout", { textAir: air })}
        onFont={(role, font) => setTokens("font", { [role]: font })}
        onType={(next) =>
          setTheme((t) => {
            const tokens = { ...t.tokens };
            if (next) tokens.type = next;
            else delete tokens.type;
            return { ...t, tokens };
          })
        }
      />
    ),
    cartes: preset ? (
      locked
    ) : (
      <ShapesStep
        theme={theme}
        sitePalette={sitePalette}
        setTheme={setTheme}
        setTokens={setTokens}
      />
    ),
    papier: (
      <PaperStep
        theme={theme}
        locked={locked}
        setTheme={setTheme}
        setTokens={setTokens}
        tab={paperTab}
        onTab={changePaperTab}
        wallpapers={wallpapers}
      />
    ),
    logo: (
      <LogoStep
        theme={theme}
        themeId={initial.id}
        onKit={setKit}
        locked={locked}
        favicon={favicon}
      />
    ),
  };

  const status = preset
    ? t("statusPreset")
    : mine
      ? mine.live
        ? differs
          ? t("statusLiveDraft", {
              published: mine.publishedVersion ?? "",
              version,
            })
          : t("statusLive", { published: mine.publishedVersion ?? "" })
        : mine.publishedVersion != null
          ? t("statusOffline", { published: mine.publishedVersion, version })
          : t("statusDraftNever")
      : isActive
        ? t("statusOnline")
        : t("statusDraft");
  const live = isActive || Boolean(mine?.live);
  const publishLabel = (isMine ? !needsPublish && !dirty : isActive && !dirty)
    ? t("published")
    : isMine
      ? t("publishVersion")
      : t("publish");
  const roleDiff = (
    before: Theme["tokens"]["color"],
    after: Theme["tokens"]["color"],
  ) =>
    SITE_ROLES.filter(
      (r) =>
        String(after[r.key]).toLowerCase() !==
        String(before[r.key]).toLowerCase(),
    ).map((r) => (
      <li key={r.key}>
        {t("roleChange", { name: r.name })}{" "}
        <i style={{ background: before[r.key] }} aria-hidden="true" />{" "}
        <span className="tl-mono">{before[r.key]}</span>{" "}
        <span aria-hidden="true">→</span>{" "}
        <i style={{ background: after[r.key] }} aria-hidden="true" />{" "}
        <span className="tl-mono">{after[r.key]}</span>
      </li>
    ));

  return (
    <div className="th-ed" data-tab={tab} data-step={step}>
      <header className="th-ed__head" data-testid="guide-head">
        <div className="th-ed__title">
          {preset ? (
            <h1 className="th-ed__name">{theme.name}</h1>
          ) : (
            <div className="th-ed__namefield">
              <h1 className="th-hidden-title">{t("editTitle")}</h1>
              <input
                id="theme-name"
                className="tl-input th-ed__nameinput"
                aria-label={t("themeName")}
                aria-invalid={errors.name ? true : undefined}
                value={theme.name}
                maxLength={60}
                onChange={(e) =>
                  setTheme((t) => ({ ...t, name: e.target.value }))
                }
              />
              {errors.name && <p className="tl-field__error">{errors.name}</p>}
            </div>
          )}
          <span
            className={`tl-status ${preset ? "tl-status--neutral" : live ? "tl-status--ok" : "tl-status--warn"}`}
            data-state={preset ? "preset" : live ? "live" : "draft"}
            data-testid="guide-status"
          >
            {status}
          </span>
          {mine && (
            <span
              className="tl-badge tl-badge--outline"
              data-testid="guide-version"
            >
              {t("version", { version })}
            </span>
          )}
        </div>
        <div className="th-ed__acts">
          <details className="th-kitmenu" data-testid="kit-menu">
            <summary className="tl-btn tl-btn--quiet">
              <Ico d={["M12 3l9 5-9 5-9-5z", "M3 13l9 5 9-5"]} />
              {t("drawInPhotoshop")}
            </summary>
            <div className="tl-popover th-kitmenu__pop">
              <p className="tl-help">
                {t("kitHelp", { dirty: dirty && !preset ? "yes" : "no" })}
              </p>
              <KitDownloadButton themeId={initial.id} />
              <Link
                className="tl-btn tl-btn--quiet"
                href={`/admin/themes/${encodeURIComponent(initial.id)}/kit`}
              >
                {t("kitSend")}
              </Link>
            </div>
          </details>
          {!preset && (
            <>
              {isMine && needsPublish && (
                // Un seul primaire : « Enregistrer » tant qu'il y a des changements, puis « Publier cette version ».
                <button
                  type="button"
                  className={`tl-btn${dirty ? "" : " tl-btn--primary"}`}
                  onClick={() => setConfirmPublish(true)}
                  disabled={saving}
                  data-testid="mine-bar-publish"
                >
                  {mine?.live ? t("publishVersion") : t("goLiveVersion")}
                </button>
              )}
              {isMine && (
                <Link
                  className="tl-btn tl-btn--quiet"
                  href={`/admin/themes/${encodeURIComponent(initial.id)}/versions`}
                  data-testid="guide-history"
                >
                  <Ico
                    d={["M3 12a9 9 0 1 0 3-6.7", "M3 4v5h5", "M12 8v4l3 2"]}
                  />
                  {t("history")}
                </Link>
              )}
            </>
          )}
        </div>
        {!preset && (
          <div className="th-ed__save">
            {dirty && (
              <button
                type="button"
                className="tl-btn tl-btn--quiet"
                onClick={() => setTheme(clone(saved))}
                disabled={saving}
                data-testid="guide-cancel"
              >
                {t("cancel")}
              </button>
            )}
            <SaveBar
              className="th-ed__savebar"
              dirty={dirty}
              saving={saving}
              onSave={save}
              error={error}
              testId="da-save"
              note={
                isMine
                  ? t("saveNoteMine")
                  : isActive
                    ? t("saveNoteLive")
                    : undefined
              }
            />
          </div>
        )}
      </header>

      <div
        className="tl-tabs tl-tabs--fill th-ed__tabs"
        role="tablist"
        aria-label={t("editorLabel")}
      >
        <button
          type="button"
          role="tab"
          id={`${tabsId}-r`}
          aria-selected={tab === "reglages"}
          aria-controls={`${tabsId}-rp`}
          onClick={() => setTab("reglages")}
        >
          {t("tabSettings")}
        </button>
        <button
          type="button"
          role="tab"
          id={`${tabsId}-a`}
          aria-selected={tab === "apercu"}
          aria-controls={`${tabsId}-ap`}
          onClick={() => setTab("apercu")}
        >
          {t("tabPreview")}
        </button>
      </div>

      <div className="th-ed__cols">
        <div
          className="th-ed__settings"
          id={`${tabsId}-rp`}
          role="tabpanel"
          aria-labelledby={`${tabsId}-r`}
        >
          <div className="tl-steps">
            {STEPS.map((s, i) => {
              const open = step === s.id;
              const next = STEPS[i + 1];
              const prev = STEPS[i - 1];
              return (
                <section
                  key={s.id}
                  id={`etape-${s.id}`}
                  className={`tl-step${open ? " is-open" : ""}`}
                  data-step={s.id}
                  data-open={open || undefined}
                  aria-labelledby={`t-step-${s.id}`}
                  {...(s.id === "couleurs"
                    ? { "data-testid": "da-section" }
                    : {})}
                >
                  <h2 id={`t-step-${s.id}`} className="th-ed__steph">
                    <button
                      type="button"
                      className="tl-step__btn"
                      aria-expanded={open}
                      aria-controls={`panel-${s.id}`}
                      onClick={() => go(s.id)}
                      data-testid={`step-tab-${s.id}`}
                    >
                      <span className="tl-step__num" aria-hidden="true">
                        {i + 1}
                      </span>
                      <span className="tl-step__title">
                        {t(`steps.${s.id}`)}
                      </span>
                      <span className="tl-step__sum">{summaries[s.id]}</span>
                    </button>
                  </h2>
                  <div
                    id={`panel-${s.id}`}
                    className="tl-step__body"
                    hidden={!open}
                  >
                    {stepContent[s.id]}
                    <div className="tl-step__nav">
                      {prev ? (
                        <button
                          type="button"
                          className="tl-btn"
                          onClick={() => go(prev.id)}
                          data-testid="step-prev"
                        >
                          {t("prev")}
                        </button>
                      ) : (
                        <span />
                      )}
                      {next ? (
                        <button
                          type="button"
                          className="tl-btn"
                          onClick={() => go(next.id)}
                          data-testid="step-next"
                        >
                          {t("next", { title: t(`steps.${next.id}`) })}
                        </button>
                      ) : preset ? null : (
                        <button
                          type="button"
                          className="tl-btn"
                          onClick={publish}
                          disabled={
                            saving ||
                            (isMine
                              ? !needsPublish && !dirty
                              : isActive && !dirty)
                          }
                          data-testid="step-publish"
                        >
                          {publishLabel}
                        </button>
                      )}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
          <p className="tl-help">
            <Link href="/admin/themes">{t("allThemes")}</Link>
          </p>
        </div>

        <div
          className="th-ed__preview"
          id={`${tabsId}-ap`}
          role="tabpanel"
          aria-labelledby={`${tabsId}-a`}
        >
          <Preview
            theme={theme}
            themeId={initial.id}
            reloadKey={reloadKey}
            highlight={hl}
            onLegend={setLegend}
            pages={pages}
            pushRef={pushRef}
          />
        </div>
      </div>

      <ConfirmDialog
        open={confirmLive}
        title={t("liveTitle", { name: theme.name })}
        confirmLabel={t("saveAndPublish")}
        busy={saving}
        onClose={() => setConfirmLive(false)}
        onConfirm={persist}
      >
        <p>{t.rich("liveWarning", { b: (c) => <b>{c}</b> })}</p>
        <ul className="th-diff">
          {roleDiff(saved.tokens.color, theme.tokens.color)}
        </ul>
      </ConfirmDialog>

      <ConfirmDialog
        open={confirmPublish}
        title={
          mine
            ? t("publishTitleMine", {
                version: dirty ? version + 1 : version,
                name: theme.name,
              })
            : t("publishTitle", { name: theme.name })
        }
        confirmLabel={t("publish")}
        busy={saving}
        onClose={() => setConfirmPublish(false)}
        onConfirm={publishNow}
      >
        {mine ? (
          <>
            <p className="tl-swap" data-testid="activate-swap">
              <span>
                {mine.live && mine.publishedVersion != null
                  ? t("statusLive", { published: mine.publishedVersion })
                  : (activeName ?? t("currentLiveTheme"))}
              </span>
              <span aria-hidden="true">→</span>
              <b>
                {t("swapMine", {
                  name: theme.name,
                  version: dirty ? version + 1 : version,
                })}
              </b>
            </p>
            <p>
              {t("visitorsSeeVersion")}
              {dirty ? ` ${t("savedFirstVersion")}` : ""}
            </p>
            {mine.live && mine.published && (
              <ul className="th-diff" data-testid="activate-changes">
                {roleDiff(mine.published.tokens.color, theme.tokens.color)}
              </ul>
            )}
          </>
        ) : (
          <p>
            {t.rich("visitorsSeeTheme", {
              replacing: activeName ? "yes" : "no",
              activeName: activeName ?? "",
              b: (c) => <b>{c}</b>,
            })}
            {dirty ? ` ${t("savedFirst")}` : ""}
          </p>
        )}
      </ConfirmDialog>
    </div>
  );
}
