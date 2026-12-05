import Link from "next/link";

import JournalList from "@/components/admin/JournalList";
import PageHeader from "@/components/admin/PageHeader";
import { facets, listEntries, type Filters } from "@/lib/journal/store";
import { requireAdmin } from "@/lib/auth/guard";
import { getAdminLang, getAdminT } from "@/i18n/admin-server";
import { intlLocale } from "@/i18n/admin-lang";

import "@/app/admin/tl-site.css";

export async function generateMetadata() {
  return { title: (await getAdminT("journal"))("title") };
}
export const dynamic = "force-dynamic";

const PER_PAGE = 100;

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** Décalage de Paris (minutes) à un instant donné : minuit heure de Paris, été comme hiver. */
function parisOffsetMin(t: number): number {
  const tz = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", timeZoneName: "shortOffset" }).formatToParts(new Date(t)).find((x) => x.type === "timeZoneName")?.value ?? "GMT+1";
  const m = /GMT([+-]\d+)(?::(\d+))?/.exec(tz);
  return m ? Number(m[1]) * 60 + (m[2] ? Math.sign(Number(m[1])) * Number(m[2]) : 0) : 60;
}
const dayStart = (s: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d);
  return utc - parisOffsetMin(utc) * 60_000;
};

/** Journal d'édition (lot 97) : qui a modifié quoi, quand, avec quel résultat. Lecture seule, filtres par un formulaire GET. */
export default async function JournalPage({ searchParams }: { searchParams: Promise<Params> }) {
  await requireAdmin();
  const t = await getAdminT("journal");
  const locale = intlLocale(await getAdminLang());
  const q = await searchParams;
  const pageRaw = one(q.page);
  const type = one(q.type);
  const result = one(q.resultat);
  const du = one(q.du);
  const au = one(q.au);
  const p = Math.max(1, Number(one(q.p)) || 1);
  const from = dayStart(du);
  const toStart = dayStart(au);
  const filters: Filters = {
    pageId: pageRaw === "none" ? "none" : Number(pageRaw) > 0 ? Number(pageRaw) : null,
    type: type || null,
    result: result || null,
    from,
    to: toStart === null ? null : toStart + 86_400_000,
  };
  const f = facets();
  const { rows, total } = listEntries(filters, PER_PAGE, (p - 1) * PER_PAGE);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const params: Record<string, string> = { page: pageRaw, type, resultat: result, du, au };
  const href = (n: number, without?: string) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== without) u.set(k, v);
    if (n > 1) u.set("p", String(n));
    const s = u.toString();
    return `/admin/journal${s ? `?${s}` : ""}`;
  };
  const day = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Paris" });
  const dayLabel = (iso: string) => {
    const t0 = dayStart(iso);
    return t0 === null ? iso : day.format(new Date(t0 + 12 * 3_600_000));
  };
  const chips: { key: string; label: string }[] = [];
  if (pageRaw) chips.push({ key: "page", label: t("chipPage", { v: pageRaw === "none" ? t("optNoPageShort") : (f.pages.find((x) => String(x.id) === pageRaw)?.title ?? pageRaw) }) });
  if (type) chips.push({ key: "type", label: t("chipType", { v: t(`type_${type}`) }) });
  if (result) chips.push({ key: "resultat", label: t("chipResult", { v: t(`result_${result}`) }) });
  if (du) chips.push({ key: "du", label: t("chipFrom", { v: dayLabel(du) }) });
  if (au) chips.push({ key: "au", label: t("chipTo", { v: dayLabel(au) }) });
  const filtered = chips.length > 0;
  const from1 = total === 0 ? 0 : (p - 1) * PER_PAGE + 1;
  const to1 = Math.min(total, p * PER_PAGE);
  const arrow = (d: string) => (
    <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
  return (
    <>
      <PageHeader title={t("title")} intro={t("intro")} />
      <form method="get" className="tl-panel" aria-label={t("filtersLabel")} data-testid="journal-filters">
        <div className="tl-panel__body tl-site-filters">
          <div className="tl-field">
            <label className="tl-label" htmlFor="f-page">
              {t("fPage")}
            </label>
            <select name="page" id="f-page" defaultValue={pageRaw} className="tl-select">
              <option value="">{t("optAllF")}</option>
              <option value="none">{t("optNoPage")}</option>
              {f.pages.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </div>
          <div className="tl-field">
            <label className="tl-label" htmlFor="f-type">
              {t("fType")}
            </label>
            <select name="type" id="f-type" defaultValue={type} className="tl-select">
              <option value="">{t("optAllM")}</option>
              {f.types.map((ty) => (
                <option key={ty} value={ty}>
                  {t(`type_${ty}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="tl-field">
            <label className="tl-label" htmlFor="f-res">
              {t("fResult")}
            </label>
            <select name="resultat" id="f-res" defaultValue={result} className="tl-select">
              <option value="">{t("optAllM")}</option>
              {["ok", "refus", "conflit", "erreur"].map((k) => (
                <option key={k} value={k}>
                  {t(`result_${k}`)}
                </option>
              ))}
            </select>
          </div>
          <div className="tl-field">
            <label className="tl-label" htmlFor="f-du">
              {t("fFrom")}
            </label>
            <input type="date" name="du" id="f-du" defaultValue={du} className="tl-input" />
          </div>
          <div className="tl-field">
            <label className="tl-label" htmlFor="f-au">
              {t("fTo")}
            </label>
            <input type="date" name="au" id="f-au" defaultValue={au} className="tl-input" />
          </div>
          <div className="tl-row tl-site-filters__go">
            <button type="submit" className="tl-btn tl-btn--primary">
              {t("filter")}
            </button>
            <Link className="tl-btn tl-btn--quiet" href="/admin/journal">
              {t("showAll")}
            </Link>
          </div>
        </div>
      </form>
      {filtered && (
        <div className="tl-toolbar" style={{ margin: "var(--space-3) 0 0" }} data-testid="journal-chips">
          {chips.map((c) => (
            <Link key={c.key} className="tl-chip" href={href(1, c.key)} aria-pressed="true" aria-label={t("removeFilter", { label: c.label })}>
              {c.label}
              <span className="tl-chip__x" aria-hidden="true">
                {arrow("M6 6l12 12M18 6L6 18")}
              </span>
            </Link>
          ))}
        </div>
      )}
      <p className="tl-meta tl-site-count" role="status" data-testid="journal-count" data-total={total}>
        {total === 0 ? (filtered ? t("noEntries") : t("count", { n: 0 })) : pages > 1 ? t("countPages", { count: t("count", { n: total }), p, pages }) : t("count", { n: total })}
      </p>
      {total === 0 && !filtered && (
        <div className="tl-panel" data-testid="journal-vide">
          <div className="tl-empty">
            <div className="tl-empty__sheet">
              <span className="tl-punch" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
            <h3 className="tl-empty__title">{t("emptyTitle")}</h3>
            <p className="tl-empty__text">{t("emptyText")}</p>
          </div>
        </div>
      )}
      {total === 0 && filtered && (
        <div className="tl-noresult" role="status" data-testid="journal-filtre-vide">
          <p className="tl-noresult__title">{t("noResultTitle")}</p>
          <p>{t("noResultText")}</p>
          <Link className="tl-btn tl-btn--sm" href="/admin/journal">
            {t("showAll")}
          </Link>
        </div>
      )}
      {total > 0 && <JournalList rows={rows} locale={locale} />}
      {pages > 1 && (
        <nav className="tl-pager" aria-label={t("pagerLabel")}>
          <span className="tl-pager__info">{t("range", { from: from1, to: to1, total, p, pages })}</span>
          <span className="tl-row">
            {p > 1 ? (
              <Link className="tl-btn tl-btn--sm" href={href(p - 1)}>
                {arrow("M15 6l-6 6 6 6")}
                {t("newer")}
              </Link>
            ) : (
              <span className="tl-btn tl-btn--sm" aria-disabled="true">
                {arrow("M15 6l-6 6 6 6")}
                {t("newer")}
              </span>
            )}
            {p < pages ? (
              <Link className="tl-btn tl-btn--sm" href={href(p + 1)}>
                {t("older")}
                {arrow("M9 6l6 6-6 6")}
              </Link>
            ) : (
              <span className="tl-btn tl-btn--sm" aria-disabled="true">
                {t("older")}
                {arrow("M9 6l6 6-6 6")}
              </span>
            )}
          </span>
        </nav>
      )}
    </>
  );
}
