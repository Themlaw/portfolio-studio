"use client";

/**
 * Formulaire d'une page : informations (titre, adresses, publication, menu, collection, couleur des boutons et liens de
 * la page) et référencement. Le CONTENU (rubriques) se compose dans l'éditeur visuel, qui propose tout ce que ce formulaire
 * offrait (ajouter, déplacer, supprimer, régler chaque composant) : ici, un lien. Les rubriques sont renvoyées telles que chargées, pour
 * que l'enregistrement ne les change pas. « Enregistrer » ne touche QU'AUX infos (lot 51) : le brouillon de contenu de
 * l'éditeur visuel n'est jamais publié ici ; la mise en ligne se fait avec « Publier » dans l'éditeur (ou « En ligne » ci-dessous).
 */
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";

import PageButtonsColorField from "@/app/admin/_fields/PageButtonsColorField";
import { errorAt, MediaPicker } from "@/app/admin/_fields";
import { savePageInfoAction } from "@/app/admin/(espace)/pages/actions";
import type { EditorContext } from "@/blocks/editor-types";
import type { AdminPageEdit } from "@/lib/admin";

import { clone, SaveBar, same, toast, useUnsavedGuard } from "./editing";

type Colors = { bg: string; bgDeep: string; surface: string; onPrimary: string; primary: string };
type EditBlock = { uid: string; type: string; props: Record<string, unknown> };
type State = Omit<AdminPageEdit, "blocks" | "id" | "isHome"> & { blocks: EditBlock[] };

function toState(page: AdminPageEdit): State {
  const { title, slug, meta, published, inMenu, accent, wallpaper, collection, blocks } = page;
  return {
    ...clone({ title, slug, meta, published, inMenu, accent, wallpaper, collection }),
    blocks: blocks.map((b, i) => ({ uid: `b${i}`, type: b.type, props: clone(b.props) })),
  };
}

/** Charge envoyée au serveur : les rubriques telles que chargées (jamais modifiés ici). */
const payload = (s: State) => ({ ...s, blocks: s.blocks.map(({ type, props }) => ({ type, props })) });

/* ---- Lignes de réglage (tl-setting) -------------------------------------- */

function Setting({ label, help, htmlFor, error, children }: { label: string; help?: string; htmlFor?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className={`tl-setting${error ? " pc-setting--error" : ""}`}>
      <div>
        {htmlFor ? (
          <label className="tl-setting__label" htmlFor={htmlFor}>
            {label}
          </label>
        ) : (
          <span className="tl-setting__label">{label}</span>
        )}
        {help && <p className="tl-setting__help">{help}</p>}
      </div>
      <div className="tl-setting__control">
        {children}
        {error && (
          <p className="tl-field__error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

function Switch({ label, checked, onChange, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="tl-switch">
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

type L = { fr: string; en: string };

/** Champ FR / EN : un seul champ visible, commutateur de langue avec le point « à traduire ». */
function I18nSetting({ label, help, value, onChange, error, multiline, placeholder }: { label: string; help?: string; value: L; onChange: (v: L) => void; error?: string; multiline?: boolean; placeholder?: L }) {
  const t = useTranslations("pageEditor");
  const id = useId();
  const [lang, setLang] = useState<"fr" | "en">("fr");
  const inputId = `${id}-${lang}`;
  const common = {
    id: inputId,
    lang,
    value: value[lang],
    placeholder: placeholder?.[lang],
    "aria-invalid": error ? true : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => onChange({ ...value, [lang]: e.target.value }),
  };
  return (
    <Setting label={label} help={help} htmlFor={inputId} error={error}>
      <div className="tl-field__top">
        <span className="tl-meta">{lang === "fr" ? t("langFr") : t("langEn")}</span>
        <span className="tl-lang" role="group" aria-label={t("langOf", { label })}>
          {(["fr", "en"] as const).map((l) => (
            <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>
              {l.toUpperCase()}
              {!value[l].trim() && <span className="tl-lang__todo" role="img" aria-label={t("langMissing")} />}
            </button>
          ))}
        </span>
      </div>
      {multiline ? <textarea {...common} className="tl-textarea" rows={3} /> : <input {...common} className="tl-input" />}
    </Setting>
  );
}

/** Aperçu d'un lien partagé : image, adresse du site, titre et description comme ils apparaîtront. */
function SharePreview({ image, title, description }: { image?: string; title: string; description: string }) {
  const [host, setHost] = useState("");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- l'adresse du site n'existe qu'au navigateur.
    setHost(location.host);
  }, []);
  return (
    <div className="tl-panel tl-panel--flat pc-share" role="group">
      <span className="pc-share__img">
        {image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" />
        )}
      </span>
      <div className="pc-share__text">
        <span className="tl-meta tl-mono">{host}</span>
        <p className="pc-share__title">{title}</p>
        {description && <p className="tl-help">{description}</p>}
      </div>
    </div>
  );
}


export default function PageEditor({
  page,
  context,
  colors,
  rev: initialRev,
}: {
  page: AdminPageEdit;
  /** Pages du site (choix de la collection que la page présente). */
  context: Pick<EditorContext, "pages" | "media">;
  /** Version du contenu lue au chargement (contrôle optimiste, src/lib/edit/drafts.ts). */
  rev: number;
  colors: Colors | null;
}) {
  const router = useRouter();
  const t = useTranslations("pageEditor");
  const format = useFormatter();
  const [saved, setSaved] = useState(() => toState(page));
  const [state, setState] = useState(saved);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const [rev, setRev] = useState(initialRev);
  const [conflict, setConflict] = useState<string | null>(null);
  /** Page en ligne dont l'adresse change : l'ancienne adresse redirige vers la nouvelle (par défaut oui, PAGES-06). */
  const [keepOld, setKeepOld] = useState(true);
  const slugMoved = !page.isHome && saved.published && (state.slug.fr !== saved.slug.fr || state.slug.en !== saved.slug.en);
  const dirty = !same(payload(state), payload(saved));
  // Erreurs de rubrique renvoyées par la validation du serveur (une rubrique publiée devenue invalide, par exemple).
  const blockProblems = Object.entries(errors).filter(([k]) => k === "blocks" || k.startsWith("blocks."));
  const set = <K extends keyof State>(k: K, v: State[K]) => setState((s) => ({ ...s, [k]: v }));

  /** Enregistre et dit si c'est fait (aussi appelé par « Enregistrer et quitter »). */
  const persist = async (): Promise<boolean> => {
    const result = await savePageInfoAction(page.id, payload(state), rev, keepOld);
    if (!result.ok) {
      if ("code" in result) {
        // Modifiée ailleurs (ou brouillon illisible) : rien n'est écrasé.
        setConflict(result.message);
        setError(result.message);
        return false;
      }
      setError(result.message);
      setErrors(result.fieldErrors ?? {});
      return false;
    }
    setError(null);
    setErrors({});
    setRev(result.data.rev);
    setSaved(clone(state));
    const moved = saved.published && (state.slug.fr !== saved.slug.fr || state.slug.en !== saved.slug.en);
    toast(moved ? (result.data.redirected > 0 ? t("savedRedirect") : t("savedBroken")) : state.published ? t("savedLive") : t("savedNotLive"));
    setKeepOld(true);
    // Hors de la transition : l'état « Enregistré » s'affiche sans attendre le rafraîchissement.
    setTimeout(() => router.refresh(), 0);
    return true;
  };
  const save = () => {
    start(async () => {
      await persist();
    });
  };
  useUnsavedGuard(dirty, undefined, { object: saved.title.fr || t("infos"), save: persist });

  const takenBy = (c: string) => context.pages.find((p) => p.collection === c && p.id !== page.id);
  const tf = useTranslations("fields");
  const collections = (["characters", "backgrounds", "animation"] as const).map((v) => ({ value: v, label: tf(`collection_${v}`) }));
  const taken = collections.filter((o) => takenBy(o.value));
  const shareImage = context.media.find((m) => m.id === state.meta.image)?.thumb ?? undefined;

  return (
    <div className="tl-stack pc-page-editor">
      {conflict && (
        <div className="tl-banner tl-banner--danger" role="alert">
          <div className="tl-banner__body">
            <p>{t("conflict", { message: conflict })}</p>
          </div>
          <button type="button" className="tl-btn tl-btn--sm" onClick={() => window.location.reload()}>
            {t("reload")}
          </button>
        </div>
      )}
      <section className="tl-panel" aria-labelledby="pe-infos">
        <div className="tl-panel__head">
          <h2 className="tl-panel__title" id="pe-infos">
            {t("infos")}
          </h2>
        </div>
        <div className="tl-form pc-form">
          <I18nSetting label={t("titleLabel")} help={t("titleHelp")} value={state.title} onChange={(v) => set("title", v)} error={errorAt(errors, "title")} />
          {page.isHome ? (
            <Setting label={t("addresses")} help={t("homeAddressHelp")}>
              <p className="tl-mono pc-readonly">/fr · /en</p>
            </Setting>
          ) : (
            <>
              {(["fr", "en"] as const).map((l) => {
                const id = `pe-slug-${l}`;
                return (
                  <Setting key={l} label={l === "fr" ? t("slugFr") : t("slugEn")} help={l === "fr" ? t("slugHelpFr", { slug: state.slug.fr || "…" }) : `/en/${state.slug.en || "…"}`} htmlFor={id} error={errors[`slug.${l}`]}>
                    <span className="tl-affix">
                      <span className="tl-affix__part">/{l}/</span>
                      <input id={id} className="tl-input tl-input--mono" value={state.slug[l]} aria-invalid={errors[`slug.${l}`] ? true : undefined} onChange={(e) => set("slug", { ...state.slug, [l]: e.target.value })} />
                    </span>
                  </Setting>
                );
              })}
            </>
          )}
          {slugMoved && (
            <Setting
              label={t("keepOld")}
              help={t("keepOldHelp", { links: format.list([saved.slug.fr !== state.slug.fr ? `/fr/${saved.slug.fr}` : "", saved.slug.en !== state.slug.en ? `/en/${saved.slug.en}` : ""].filter(Boolean)) })}
            >
              <Switch label={t("keepOldSwitch")} checked={keepOld} onChange={setKeepOld} />
            </Setting>
          )}
          <Setting label={t("online")} help={page.isHome ? t("onlineHelpHome") : state.published ? t("onlineHelpLive") : t("onlineHelpOff")} error={errors.published}>
            <Switch label={t("onlineSwitch")} checked={state.published} disabled={page.isHome} onChange={(v) => set("published", v)} />
          </Setting>
          <Setting label={t("inMenu")} help={t("inMenuHelp")}>
            <Switch label={t("menuSwitch")} checked={state.inMenu} onChange={(v) => set("inMenu", v)} />
          </Setting>
          <Setting
            label={tf("pageIsCollection")}
            htmlFor="pe-collection"
            help={tf("pageIsCollectionHelp", { taken: taken.length, list: taken.map((o) => tf("takenItem", { label: o.label, title: takenBy(o.value)!.title })).join(" ; ") })}
            error={errors.collection}
          >
            <select id="pe-collection" className="tl-select tl-select--auto" value={state.collection ?? ""} onChange={(e) => set("collection", (e.target.value || null) as State["collection"])}>
              <option value="">{tf("none")}</option>
              {collections.filter((o) => !takenBy(o.value)).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Setting>
          <div className="pc-legacy-row">
            <PageButtonsColorField value={state.accent} onChange={(v) => set("accent", v)} colors={colors} error={errors.accent} />
          </div>
        </div>
      </section>

      <section className="tl-panel" aria-labelledby="pe-seo">
        <div className="tl-panel__head">
          <h2 className="tl-panel__title" id="pe-seo">
            {t("seo")}
          </h2>
        </div>
        <div className="tl-form pc-form">
          <I18nSetting label={t("seoTitle")} help={t("seoTitleHelp")} value={state.meta.title} onChange={(v) => set("meta", { ...state.meta, title: v })} error={errorAt(errors, "meta.title")} />
          <I18nSetting label={t("descriptionLabel")} help={t("descriptionHelp")} value={state.meta.description} onChange={(v) => set("meta", { ...state.meta, description: v })} error={errorAt(errors, "meta.description")} multiline />
          <div className="pc-legacy-row">
            <MediaPicker
              label={t("shareImage")}
              help={t("shareImageHelp")}
              value={state.meta.image ?? undefined}
              onChange={(v) => set("meta", { ...state.meta, image: v ?? null })}
              error={errorAt(errors, "meta.image")}
              context={context as EditorContext}
            />
          </div>
          <Setting label={t("sharePreview")} help={t("sharePreviewHelp")}>
            <SharePreview image={shareImage} title={state.meta.title.fr || state.title.fr} description={state.meta.description.fr} />
          </Setting>
        </div>
      </section>

      <section className="tl-panel" aria-labelledby="pe-contenu">
        <div className="tl-panel__head">
          <h2 className="tl-panel__title" id="pe-contenu">
            {t("content")}
          </h2>
        </div>
        <div className="tl-stack pc-content-body">
          <p>{t("contentIntro", { summary: state.blocks.length === 0 ? t("contentEmpty") : t("contentCount", { count: state.blocks.length }) })}</p>
          {blockProblems.length > 0 && (
            <div className="tl-banner tl-banner--danger" role="alert">
              <div className="tl-banner__body">
                <b>{t("blockProblem")}</b>
                <ul className="pc-refs">
                  {blockProblems.map(([k, m]) => (
                    <li key={k}>{m}</li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <div>
            <Link className="tl-btn" href={`/admin/pages/${page.id}/editer`} data-testid="lien-editeur">
              {t("editContent")}
            </Link>
          </div>
        </div>
      </section>

      <SaveBar dirty={dirty} saving={saving} onSave={save} error={error} note={dirty ? t("noteDirty") : saved.published ? t("noteLive") : t("noteDraft")} />
    </div>
  );
}
