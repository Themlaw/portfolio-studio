"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition, type KeyboardEvent } from "react";

import { saveProtectionAction } from "@/app/admin/(espace)/reglages/actions";
import { LEVELS, MAX_WIDTHS, PRESETS, levelOf, type Level, type Preset, type Protection } from "@/lib/protection/settings";

import { clone, ConfirmDialog, SaveBar, same, toast, useUnsavedGuard } from "./editing";
import { Setting } from "./SettingsParts";

const RATES = [0, 120, 240, 600, 1200];

/**
 * Nombre de protections actives sur 9, calculé sur la configuration réelle : les trois réglages de robots, le pass visiteur, l'interdiction
 * d'afficher sur d'autres sites, une limite par minute, le clic droit bloqué, la mention de droits, et une taille réduite sous le maximum.
 * Ouvert 0, Standard 5, Renforcé 9 dans la v1.5.0.
 */
export function countProtections(p: Protection): number {
  return [p.blockAiBots, p.noImageSearch, p.tdmReservation, p.visitorPass, p.rateLimit > 0, p.maxWidth < MAX_WIDTHS[MAX_WIDTHS.length - 1], p.noRightClick, !p.allowEmbedding, p.rightsNotice].filter(Boolean).length;
}

/**
 * « Protection des images » : un niveau (Ouvert, Standard, Renforcé) puis le détail de chaque réglage, avec une phrase qui dit
 * ce qu'il fait et ce qu'il ne fait pas. Modifier un réglage fait passer le niveau à « Personnalisé ». L'enregistrement est immédiat
 * sur le site ; passer au niveau « Ouvert » demande une confirmation.
 */
export default function ProtectionForm({ initial, bots, siteName }: { initial: Protection; /** Robots de collecte bloqués (liste du serveur). */ bots: string[]; siteName: string }) {
  const router = useRouter();
  const t = useTranslations("protection");
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(() => clone(initial));
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const [dialog, setDialog] = useState<null | "open" | "compare" | "bots">(null);
  const dirty = !same(value, saved);
  const level = levelOf(value);
  const top = MAX_WIDTHS[MAX_WIDTHS.length - 1];
  const set = (patch: Partial<Protection>) => setValue((v) => ({ ...v, ...patch }));

  /** Flèches : on passe au niveau suivant ou précédent (un seul arrêt de tabulation sur le groupe, comme un groupe de boutons radio). */
  const onLevelKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const dir = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const presets = LEVELS as readonly Preset[];
    const at = presets.indexOf(level as Preset);
    const next = presets[at < 0 ? (dir > 0 ? 0 : presets.length - 1) : (at + dir + presets.length) % presets.length];
    setValue({ ...PRESETS[next] });
    e.currentTarget.querySelector<HTMLElement>(`[data-testid="protection-level-${next}"]`)?.focus();
  };
  const rates = RATES.includes(value.rateLimit) ? RATES : [...RATES, value.rateLimit].sort((a, b) => a - b);

  /** Enregistre et dit si c'est fait (aussi appelé par « Enregistrer et quitter »). */
  const write = async (): Promise<boolean> => {
    const result = await saveProtectionAction(value);
    if (!result.ok) {
      setError(result.message);
      return false;
    }
    setError(null);
    setSaved(clone(value));
    toast(t("saved"));
    setTimeout(() => router.refresh(), 0);
    return true;
  };
  /** Passer à « Ouvert » (plus aucune protection) se confirme avant d'enregistrer. */
  const needsConfirm = () => levelOf(value) === "open" && levelOf(saved) !== "open";
  const persist = async (): Promise<boolean> => {
    if (needsConfirm()) {
      setDialog("open");
      return false;
    }
    return write();
  };
  const save = () =>
    start(async () => {
      await persist();
    });
  useUnsavedGuard(dirty, undefined, { object: t("title"), save: persist });

  const cards: Level[] = [...LEVELS, "custom"];
  const rateLabel = (r: number) => (r === 0 ? t("rateNone") : t("ratePerMinute", { count: r }));
  const levelHelp = (l: Level) =>
    t(`level.${l}.help`, { width: l === "custom" ? top : PRESETS[l as Preset].maxWidth, rate: l === "custom" ? 0 : PRESETS[l as Preset].rateLimit });

  const sw = (field: "blockAiBots" | "noImageSearch" | "tdmReservation" | "visitorPass" | "allowEmbedding" | "noRightClick" | "rightsNotice", { invert = false, not = false }: { invert?: boolean; not?: boolean } = {}) => {
    const id = `prot-${field}`;
    const on = invert ? !value[field] : value[field];
    return (
      <Setting
        key={field}
        label={t(`fields.${field}.label`)}
        labelId={`${id}-label`}
        help={
          <>
            {t(`fields.${field}.help`, { count: bots.length })}
            {not && (
              <>
                <br />
                <span className="tl-meta">{t("notDoes", { text: t(`fields.${field}.not`) })}</span>
              </>
            )}
          </>
        }
      >
        <label className="tl-switch">
          <input type="checkbox" role="switch" checked={on} aria-labelledby={`${id}-label`} aria-describedby={field === "rightsNotice" ? `${id}-help` : undefined} data-testid={`protection-switch-${field}`} onChange={() => set({ [field]: !value[field] })} />
          <span>{t("on")}</span>
        </label>
        {field === "rightsNotice" && (
          <span className="tl-meta" id={`${id}-help`}>
            {t("fields.rightsNotice.exampleFr", { name: siteName })}
            <br />
            {t("fields.rightsNotice.exampleEn", { name: siteName })}
          </span>
        )}
      </Setting>
    );
  };

  const yesNo = (b: boolean) => (b ? t("yes") : t("no"));
  const presetCells = (f: (p: Protection) => string) => LEVELS.map((l) => <td key={l} className="tl-meta">{f(PRESETS[l])}</td>);

  return (
    <>
      <div className="tl-section__head tl-site-head">
        <h2 className="tl-section__title">{t("title")}</h2>
        <p className="tl-section__help">{t("intro")}</p>
      </div>
      <form
        className="tl-form"
        aria-label={t("title")}
        data-testid="protection-form"
        style={{ maxWidth: "none" }}
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <div className="tl-stack" style={{ gap: "var(--space-5)" }}>
          <div className="tl-banner tl-banner--info" role="note" data-testid="protection-honest">
            <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0" />
              <path d="M12 11v5M12 8h.01" />
            </svg>
            <div className="tl-banner__body">
              <b>{t("honestTitle")}</b>
              <p>{t("honestBody")}</p>
            </div>
          </div>

          <fieldset className="tl-site-fieldset">
            <legend className="tl-setting__label" id="prot-level-label">
              {t("levelLabel")}
            </legend>
            <div className="tl-site-levels" role="radiogroup" aria-labelledby="prot-level-label" onKeyDown={onLevelKey}>
              {cards.map((l) => (
                <button
                  key={l}
                  type="button"
                  role="radio"
                  className={`tl-site-level${level === l ? " is-selected" : ""}`}
                  tabIndex={level === l ? 0 : -1}
                  aria-checked={level === l}
                  aria-disabled={l === "custom" && level !== "custom" ? true : undefined}
                  data-testid={`protection-level-${l}`}
                  onClick={() => l !== "custom" && setValue({ ...PRESETS[l] })}
                >
                  <span className="tl-site-level__radio" aria-hidden="true" />
                  <span>
                    <b>
                      {t(`level.${l}.name`)}
                      {l === "reinforced" && <span className="tl-badge">{t("recommended")}</span>}
                    </b>
                    <small>{levelHelp(l)}</small>
                    {l !== "custom" && <small className="tl-meta">{t("count", { n: countProtections(PRESETS[l]) })}</small>}
                    {l === "custom" && level === "custom" && <small className="tl-meta">{t("count", { n: countProtections(value) })}</small>}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>
          <div className="tl-row">
            <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" onClick={() => setDialog("compare")} data-testid="protection-compare">
              {t("compare")}
            </button>
            <button type="button" className="tl-btn tl-btn--sm tl-btn--quiet" onClick={() => setDialog("bots")} data-testid="protection-bots">
              {t("showBots")}
            </button>
            <span className="tl-meta" aria-live="polite" data-testid="protection-count">
              {t("count", { n: countProtections(value) })}
            </span>
          </div>
          {level === "open" && (
            <div className="tl-banner tl-banner--warn" role="status" data-testid="protection-open-warning">
              <div className="tl-banner__body">
                <p>{t("openWarn")}</p>
              </div>
            </div>
          )}

          <section className="tl-section" aria-labelledby="pg1">
            <div className="tl-section__head tl-site-head">
              <h3 className="tl-section__title" id="pg1">
                {t("groups.robots.title")}
              </h3>
              <p className="tl-section__help">{t("groups.robots.help")}</p>
            </div>
            <div className="tl-panel">
              {sw("blockAiBots", { not: true })}
              {sw("noImageSearch", { not: true })}
              {sw("tdmReservation", { not: true })}
            </div>
          </section>

          <section className="tl-section" aria-labelledby="pg2">
            <div className="tl-section__head tl-site-head">
              <h3 className="tl-section__title" id="pg2">
                {t("groups.access.title")}
              </h3>
              <p className="tl-section__help">{t("groups.access.help")}</p>
            </div>
            <div className="tl-panel">
              {sw("visitorPass", { not: true })}
              {sw("allowEmbedding", { invert: true })}
              <Setting label={t("fields.rateLimit.label")} help={t("fields.rateLimit.help")} htmlFor="prot-rate">
                <select id="prot-rate" className="tl-select tl-select--auto" style={{ justifySelf: "start" }} data-testid="protection-rate" value={value.rateLimit} onChange={(e) => set({ rateLimit: Number(e.target.value) })}>
                  {rates.map((r) => (
                    <option key={r} value={r}>
                      {rateLabel(r)}
                    </option>
                  ))}
                </select>
              </Setting>
              <Setting label={t("fields.maxWidth.label")} help={t("fields.maxWidth.help")} labelId="prot-width-label">
                <div className="tl-seg" role="radiogroup" aria-labelledby="prot-width-label" data-testid="protection-maxwidth">
                  {MAX_WIDTHS.map((w) => (
                    <button key={w} type="button" role="radio" aria-checked={value.maxWidth === w} data-testid={`protection-maxwidth-${w}`} onClick={() => set({ maxWidth: w })}>
                      {t("widthPx", { px: w })}
                    </button>
                  ))}
                </div>
              </Setting>
            </div>
          </section>

          <section className="tl-section" aria-labelledby="pg3">
            <div className="tl-section__head tl-site-head">
              <h3 className="tl-section__title" id="pg3">
                {t("groups.site.title")}
              </h3>
              <p className="tl-section__help">{t("groups.site.help")}</p>
            </div>
            <div className="tl-panel">
              {sw("noRightClick", { not: true })}
              {sw("rightsNotice")}
            </div>
          </section>

          <SaveBar dirty={dirty} saving={saving} onSave={save} error={error} testId="protection-save" />
        </div>
      </form>

      <ConfirmDialog
        open={dialog === "open"}
        title={t("openTitle")}
        confirmLabel={t("openConfirm")}
        busy={saving}
        onClose={() => setDialog(null)}
        onConfirm={() =>
          start(async () => {
            await write();
            setDialog(null);
          })
        }
      >
        <p>{t("openBody")}</p>
      </ConfirmDialog>
      <ConfirmDialog open={dialog === "compare"} title={t("compareTitle")} onClose={() => setDialog(null)}>
        <div className="tl-tablewrap tl-site-wide" data-testid="protection-compare-table">
          <table className="tl-table">
            <thead>
              <tr>
                <th>{t("compareSetting")}</th>
                {LEVELS.map((l) => (
                  <th key={l}>{t(`level.${l}.name`)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>{t("compareRows.blockAiBots")}</td>
                {presetCells((p) => yesNo(p.blockAiBots))}
              </tr>
              <tr>
                <td>{t("compareRows.noImageSearch")}</td>
                {presetCells((p) => yesNo(p.noImageSearch))}
              </tr>
              <tr>
                <td>{t("compareRows.tdmReservation")}</td>
                {presetCells((p) => yesNo(p.tdmReservation))}
              </tr>
              <tr>
                <td>{t("compareRows.visitorPass")}</td>
                {presetCells((p) => yesNo(p.visitorPass))}
              </tr>
              <tr>
                <td>{t("compareRows.allowEmbedding")}</td>
                {presetCells((p) => yesNo(!p.allowEmbedding))}
              </tr>
              <tr>
                <td>{t("compareRows.rateLimit")}</td>
                {presetCells((p) => (p.rateLimit === 0 ? t("rateNone") : String(p.rateLimit)))}
              </tr>
              <tr>
                <td>{t("compareRows.maxWidth")}</td>
                {presetCells((p) => t("widthPx", { px: p.maxWidth }))}
              </tr>
              <tr>
                <td>{t("compareRows.noRightClick")}</td>
                {presetCells((p) => yesNo(p.noRightClick))}
              </tr>
              <tr>
                <td>{t("compareRows.rightsNotice")}</td>
                {presetCells((p) => yesNo(p.rightsNotice))}
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4} className="tl-meta" style={{ height: "auto" }}>
                  {t("compareFoot", {
                    open: `${t("level.open.name")} ${t("count", { n: countProtections(PRESETS.open) })}`,
                    standard: `${t("level.standard.name")} ${t("count", { n: countProtections(PRESETS.standard) })}`,
                    reinforced: `${t("level.reinforced.name")} ${t("count", { n: countProtections(PRESETS.reinforced) })}`,
                    width: top,
                  })}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </ConfirmDialog>
      <ConfirmDialog open={dialog === "bots"} title={t("botsTitle")} onClose={() => setDialog(null)}>
        <div className="tl-site-wide" data-testid="protection-bots-list">
          <p>{t("botsIntro", { count: bots.length })}</p>
          <div className="tl-row" style={{ flexWrap: "wrap", gap: "var(--space-2)", marginTop: "var(--space-3)" }}>
            {bots.map((b) => (
              <span key={b} className="tl-badge tl-badge--outline tl-mono">
                {b}
              </span>
            ))}
          </div>
        </div>
      </ConfirmDialog>
    </>
  );
}
