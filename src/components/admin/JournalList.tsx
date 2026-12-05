"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import type { Entry } from "@/lib/journal/store";

type Change = { p: string; a?: string; b?: string; note?: string };
type Summary = { changes?: Change[]; total?: number; reason?: string } | null;

const STATUS_TONE: Record<string, string> = { ok: "ok", refus: "warn", conflit: "warn", erreur: "danger" };
const ICON: Record<string, string[]> = {
  ok: ["M5 12.5l4.5 4.5L19 7.5"],
  warn: ["M12 4l9 16H3z", "M12 10v4M12 17h.01"],
  danger: ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0", "M12 8v5M12 16h.01"],
};

function Svg({ d }: { d: string[] }) {
  return (
    <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.map((x) => (
        <path key={x} d={x} />
      ))}
    </svg>
  );
}

/**
 * Entrées du journal d'édition : un tableau, une entrée par ligne ; le bouton chevron déplie le détail sous la ligne
 * (`aria-expanded`). Lecture seule : les filtres restent des liens et un formulaire GET (adresses partageables).
 */
export default function JournalList({ rows, locale }: { rows: Entry[]; locale: string }) {
  const t = useTranslations("journal");
  const baseId = useId();
  const [open, setOpen] = useState<Set<number>>(() => new Set());
  const when = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Europe/Paris" });
  const toggle = (id: number) =>
    setOpen((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  return (
    <div className="tl-tablewrap" role="region" aria-label={t("listLabel")}>
      <table className="tl-table tl-site-journal" style={{ fontSize: "var(--step--1)" }}>
        <thead>
          <tr>
            <th style={{ width: "1%" }}>
              <span className="tl-sr">{t("details")}</span>
            </th>
            <th>{t("colWhen")}</th>
            <th>{t("fResult")}</th>
            <th>{t("colEntry")}</th>
            <th className="tl-site-hide-sm">{t("fType")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => {
            const isOpen = open.has(e.id);
            const summary = e.summary as Summary;
            const changes = summary?.changes ?? [];
            const hidden = Math.max(0, (summary?.total ?? 0) - changes.length);
            const tone = STATUS_TONE[e.result] ?? "neutral";
            const detailId = `${baseId}-${e.id}`;
            return [
              <tr key={e.id} className={isOpen ? "is-open" : undefined} data-testid="journal-entry" data-result={e.result} data-type={e.type} data-action={e.action}>
                <td>
                  <button type="button" className="tl-iconbtn tl-iconbtn--sm" aria-expanded={isOpen} aria-controls={isOpen ? detailId : undefined} aria-label={t("detailsOf", { label: e.label })} data-testid="journal-toggle" onClick={() => toggle(e.id)}>
                    <svg className="tl-ico tl-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </button>
                </td>
                <td className="tl-mono tl-meta" style={{ whiteSpace: "nowrap" }}>
                  <time dateTime={new Date(e.t).toISOString()}>{when.format(new Date(e.t))}</time>
                </td>
                <td>
                  <span className={`tl-status tl-status--${tone}`}>
                    <Svg d={ICON[tone] ?? ICON.ok} />
                    {t(`result_${e.result}`)}
                  </span>
                </td>
                <td style={{ maxWidth: "34rem" }}>
                  <span className="tl-table__title" style={{ whiteSpace: "normal" }}>
                    {e.label}
                  </span>
                </td>
                <td className="tl-meta tl-site-hide-sm">{t(`type_${e.type}`)}</td>
              </tr>,
              isOpen && (
                <tr key={`${e.id}-d`} className="tl-rowdetail" id={detailId}>
                  <td />
                  <td colSpan={4}>
                    <dl className="tl-dl tl-dl--rows" data-testid="journal-detail">
                      <dt>{t("dType")}</dt>
                      <dd>{t(`type_${e.type}`)}</dd>
                      {e.page && (
                        <>
                          <dt>{t("dPage")}</dt>
                          <dd>{e.page}</dd>
                        </>
                      )}
                      {e.target && e.target !== e.page && (
                        <>
                          <dt>{t("dTarget")}</dt>
                          <dd>{e.target}</dd>
                        </>
                      )}
                      {(e.revFrom !== null || e.revTo !== null) && (
                        <>
                          <dt>{t("dPageVersion")}</dt>
                          <dd>
                            {e.revFrom ?? "?"} → {e.revTo ?? "?"}
                          </dd>
                        </>
                      )}
                      <dt>{t("dAccount")}</dt>
                      <dd>{e.user ?? t("unknownUser")}</dd>
                      {e.ms !== null && (
                        <>
                          <dt>{t("dDuration")}</dt>
                          <dd>{new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits: 20 }).format(e.ms)} ms</dd>
                        </>
                      )}
                      <dt>{t("dSiteVersion")}</dt>
                      <dd>{e.version}</dd>
                      <dt>{t("dTechName")}</dt>
                      <dd>
                        <span className="tl-mono">{e.action}</span>
                      </dd>
                      {summary?.reason && (
                        <>
                          <dt>{t("dReason")}</dt>
                          <dd>{summary.reason}</dd>
                        </>
                      )}
                      {changes.length > 0 && (
                        <>
                          <dt>{t("dChanges")}</dt>
                          <dd>
                            <ul style={{ margin: 0, paddingLeft: "var(--space-4)" }}>
                              {changes.map((c, i) => (
                                <li key={i}>
                                  <span className="tl-mono">{c.p}</span>
                                  {c.a !== undefined && c.b !== undefined ? t("changeBoth", { a: c.a, b: c.b }) : c.b !== undefined ? t("changeTo", { b: c.b }) : c.a !== undefined ? t("changeRemoved", { a: c.a }) : null}
                                  {c.note ? t("changeNote", { note: c.note }) : null}
                                </li>
                              ))}
                              {hidden > 0 && <li>{t("moreChanges", { hidden })}</li>}
                            </ul>
                          </dd>
                        </>
                      )}
                    </dl>
                  </td>
                </tr>
              ),
            ];
          })}
        </tbody>
      </table>
    </div>
  );
}
