import Link from "next/link";

import "../tl-dashboard.css";

import DashboardRetry from "@/components/admin/DashboardRetry";
import FirstSteps from "@/components/admin/FirstSteps";
import LiveThumb from "@/components/admin/LiveThumb";
import PageHeader from "@/components/admin/PageHeader";
import { intlLocale } from "@/i18n/admin-lang";
import { getAdminLang, getAdminT } from "@/i18n/admin-server";
import { countUnreadMessages, getAdminCounts, getHomePageId, getOnboarding, lastSeenMessageId, getThemeOverview, listMediaForAdmin, listMessages, listPagesForAdmin } from "@/lib/admin";
import { countActiveShareLinks, getLiveThemeInfo, lastBackupAt } from "@/lib/admin-dashboard";
import { requireAdmin } from "@/lib/auth/guard";
import { BASE_KEYS, ROLE_NAMES } from "@/themes/palette";

export async function generateMetadata() {
  return { title: (await getAdminT("dashboard"))("title") };
}
export const dynamic = "force-dynamic";

const TZ = "Europe/Paris";
const ico = { className: "tl-ico", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;

/** Lit un bloc : en cas d'échec, le bloc seul affiche son erreur (le reste du tableau de bord tient). */
function safe<T>(read: () => T): { ok: true; value: T } | { ok: false } {
  try {
    return { ok: true, value: read() };
  } catch (error) {
    console.error("[admin] tableau de bord : lecture en échec :", (error as Error).message);
    return { ok: false };
  }
}
async function safeAsync<T>(read: () => Promise<T>): Promise<{ ok: true; value: T } | { ok: false }> {
  try {
    return { ok: true, value: await read() };
  } catch (error) {
    console.error("[admin] tableau de bord : lecture en échec :", (error as Error).message);
    return { ok: false };
  }
}

export default async function Dashboard() {
  const session = await requireAdmin();
  const t = await getAdminT("dashboard");
  const lang = await getAdminLang();
  const locale = intlLocale(lang);

  const counts = safe(getAdminCounts);
  const themeOverview = safe(getThemeOverview);
  const themeInfo = safe(getLiveThemeInfo);
  const links = safe(countActiveShareLinks);
  const backup = await safeAsync(lastBackupAt);
  const pages = safe(listPagesForAdmin);
  const media = safe(listMediaForAdmin);
  const unread = safe(countUnreadMessages);
  const messages = safe(() => listMessages(4));
  const seen = safe(lastSeenMessageId);
  const onboarding = safe(getOnboarding);
  const home = safe(getHomePageId);

  /* ---- dates (heure de Paris) ---- */
  const dayKey = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const timeFmt = new Intl.DateTimeFormat(locale, { timeZone: TZ, hour: "2-digit", minute: "2-digit" });
  const dateFmt = new Intl.DateTimeFormat(locale, { timeZone: TZ, day: "numeric", month: "short" });
  const now = new Date();
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getTime() - 86_400_000));
  /** « 10:08 » aujourd'hui, « hier », sinon « 2 déc. ». */
  const short = (d: Date) => (dayKey(d) === today ? timeFmt.format(d) : dayKey(d) === yesterday ? t("yesterday") : dateFmt.format(d));
  /** « aujourd'hui à 10:08 », « hier à 10:08 », « le 2 déc. à 10:08 ». */
  const long = (d: Date) => (dayKey(d) === today ? t("whenToday", { time: timeFmt.format(d) }) : dayKey(d) === yesterday ? t("whenYesterday", { time: timeFmt.format(d) }) : t("whenOn", { date: dateFmt.format(d), time: timeFmt.format(d) }));
  const backupWhen = (ms: number) => {
    const d = new Date(ms);
    const time = timeFmt.format(d);
    return dayKey(d) === today ? t("backupToday", { time }) : dayKey(d) === yesterday ? t("backupYesterday", { time }) : t("backupOn", { date: dateFmt.format(d), time });
  };

  /* ---- données dérivées ---- */
  const pageList = pages.ok ? pages.value.filter((p) => !p.special) : [];
  const drafts = pageList.filter((p) => !p.published);
  const published = pageList.some((p) => p.published);
  const imageRows = media.ok ? media.value : [];
  const noAlt = imageRows.filter((m) => m.kind === "image" && m.status === "ready" && !(m.alt.fr || "").trim()).length;
  const aboutLeft = onboarding.ok && !onboarding.value.steps.find((s) => s.key === "about")?.done;
  const unreadN = unread.ok ? unread.value : 0;
  const messageList = messages.ok ? messages.value : [];
  const hasProjectsOrMedia = counts.ok ? counts.value.projects > 0 || counts.value.media > 0 : true;
  const stepsDone = onboarding.ok ? onboarding.value.steps.every((s) => s.done) : true;
  const firstUse = onboarding.ok && !onboarding.value.hidden && !stepsDone && !hasProjectsOrMedia;
  const firstName = (session.user.name ?? "").trim().split(/\s+/)[0] ?? "";

  const sender = (m: (typeof messageList)[number]) => m.fields[0]?.value || m.replyTo || m.subject;

  /* ---- À faire ---- */
  type Todo = { key: string; lead: React.ReactNode; leadWarn?: boolean; title: string; meta: string; href: string; cta: string };
  const todos: Todo[] = [];
  if (unreadN > 0) {
    const latest = messageList[0];
    todos.push({ key: "messages", lead: unreadN, title: t("newMessages", { count: unreadN }), meta: latest ? t("todoMessagesMeta", { name: sender(latest), when: long(latest.createdAt) }) : "", href: "/admin/messages", cta: t("todoMessagesCta") });
  }
  if (noAlt > 0) todos.push({ key: "alt", lead: noAlt, leadWarn: true, title: t("todoAlt", { count: noAlt }), meta: t("todoAltMeta"), href: "/admin/medias", cta: t("todoAltCta") });
  if (drafts.length > 0)
    todos.push({
      key: "drafts",
      lead: (
        <svg {...ico}>
          <path d="M6 3h8l4 4v14H6z" />
          <path d="M14 3v4h4" />
        </svg>
      ),
      title: drafts.length === 1 ? t("todoDraftOne", { title: drafts[0].title }) : t("todoDraftMany", { count: drafts.length }),
      meta: drafts.length === 1 ? t("todoDraftOneMeta") : t("todoDraftManyMeta"),
      href: "/admin/pages",
      cta: t("todoDraftCta"),
    });
  if (aboutLeft)
    todos.push({
      key: "about",
      lead: (
        <svg {...ico}>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5" />
        </svg>
      ),
      title: t("todoAbout"),
      meta: t("todoAboutMeta"),
      href: "/admin/reglages",
      cta: t("todoAboutCta"),
    });
  // Premier usage : « Premiers pas » porte déjà « À propos » ; pas de doublon.
  const shownTodos = firstUse ? todos.filter((x) => x.key !== "about") : todos;

  const error = (id: string, panel: string, title: string) => (
    <section className="tl-panel" id={id} aria-label={panel}>
      <div className="tl-panel__head">
        <h2 className="tl-panel__title">{panel}</h2>
      </div>
      <div className="tl-banner tl-banner--danger" role="alert">
        <svg {...ico}>
          <path d="M12 3l10 18H2z" />
          <path d="M12 10v5M12 18h.01" />
        </svg>
        <div className="tl-banner__body">
          <b>{title}</b>
          <p>{t("errRest")}</p>
        </div>
        <div className="tl-banner__actions">
          <DashboardRetry panelId={id} />
        </div>
      </div>
    </section>
  );

  /* ---- Site en ligne ---- */
  const liveBlock = () => {
    if (!themeOverview.ok || !themeInfo.ok || !counts.ok) return error("dash-live", t("liveTitle"), t("errLive"));
    const info = themeInfo.value;
    const active = themeOverview.value.themes.find((th) => th.id === themeOverview.value.activeId);
    const factList = [
      { href: "/admin/pages", n: counts.value.pages, label: t("factPages", { count: counts.value.pages }), action: t("linkPages") },
      { href: "/admin/pages#projets", n: counts.value.projects, label: t("factProjects", { count: counts.value.projects }), action: t("linkProjects") },
      { href: "/admin/medias", n: counts.value.media, label: t("factMedia", { count: counts.value.media }), action: t("linkMedia") },
      { href: "/admin/liens", n: links.ok ? links.value : 0, label: t("factLinks", { count: links.ok ? links.value : 0 }), action: t("linkLinks") },
    ];
    const status = !active ? (
      <span className="tl-status tl-status--warn">
        <svg {...ico}>
          <path d="M12 3l10 18H2z" />
          <path d="M12 10v5M12 18h.01" />
        </svg>
        {t("liveDefault")}
      </span>
    ) : published ? (
      <span className="tl-status tl-status--ok">
        <svg {...ico}>
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        {t("livePublished")}
      </span>
    ) : (
      <span className="tl-status tl-status--neutral">{t("liveNotPublished")}</span>
    );
    const kind = !info ? "" : info.mine ? t("liveMine", { version: info.publishedVersion ?? info.version }) : info.preset ? t("liveModel") : t("liveOwn");
    return (
      <section className="tl-panel" id="dash-live" aria-labelledby="h-live" data-testid="dash-live">
        <div className="tl-panel__head">
          <h2 className="tl-panel__title" id="h-live">
            {t("liveTitle")}
          </h2>
          {status}
        </div>
        <div className="tl-live">
          <span className="tl-live__shot">{active && <LiveThumb themeRef={active.id} theme={active} />}</span>
          <span className="tl-live__text">
            <span className="tl-live__name">{active ? active.name : t("liveDefault")}</span>
            <span className="tl-meta">{active ? kind : t("liveNoTheme")}</span>
            {active && (
              <span className="tl-swatches">
                <svg viewBox="0 0 6 1" preserveAspectRatio="none" role="img" aria-label={t("liveSwatches", { name: active.name })}>
                  {BASE_KEYS.map((k, i) => (
                    <rect key={k} x={i} width="1" height="1" fill={active.tokens.color[k]}>
                      <title>{ROLE_NAMES[k]}</title>
                    </rect>
                  ))}
                </svg>
              </span>
            )}
          </span>
          {!active && (
            <div className="tl-banner tl-banner--warn" role="status" style={{ gridColumn: "1 / -1" }}>
              <svg {...ico}>
                <path d="M12 3l10 18H2z" />
                <path d="M12 10v5M12 18h.01" />
              </svg>
              <div className="tl-banner__body">
                <b>{t("noActiveTheme")}</b>
              </div>
            </div>
          )}
          <span className="tl-live__foot">
            <span className="tl-meta">
              {published ? (
                backup.ok && backup.value ? (
                  <>
                    <svg {...ico}>
                      <rect x="3" y="4" width="18" height="5" rx="1" />
                      <path d="M5 9v11h14V9" />
                      <path d="M10 13h4" />
                    </svg>{" "}
                    {t("backupLast", { when: backupWhen(backup.value) })}
                  </>
                ) : (
                  t("backupNone")
                )
              ) : (
                t("liveVisibleSoon")
              )}
            </span>
            <Link className="tl-btn tl-btn--sm" href="/admin/themes">
              {t("changeLook")}
            </Link>
          </span>
        </div>
        <div className="tl-facts">
          {factList.map((f) => (
            <Link key={f.href} href={f.href} title={f.action} aria-label={t("factAria", { action: f.action, count: f.n, label: f.label })}>
              <b>{f.n}</b>
              <span>{f.label}</span>
            </Link>
          ))}
        </div>
      </section>
    );
  };

  /* ---- Messages ---- */
  const messagesBlock = () => {
    if (!messages.ok || !unread.ok) return error("dash-messages-err", t("messagesCard"), t("errMessages"));
    return (
      <section className="tl-panel" aria-labelledby="h-msg" data-testid="dash-messages" data-unread={unreadN}>
        <div className="tl-panel__head">
          <h2 className="tl-panel__title" id="h-msg">
            {t("messagesCard")}
            {unreadN > 0 && (
              <>
                <span className="tl-count" aria-hidden="true">
                  {unreadN}
                </span>
                <span className="tl-sr">{t("newMessages", { count: unreadN })}</span>
              </>
            )}
          </h2>
          {messageList.length > 0 && (
            <Link href="/admin/messages" aria-label={t("messagesAllAria")}>
              {t("messagesAll")}
            </Link>
          )}
        </div>
        {messageList.length === 0 ? (
          <div className="tl-panel__body">
            <p className="tl-help">{t("messagesNone")}</p>
          </div>
        ) : (
          <>
            <ul className="tl-list">
              {messageList.map((m) => (
                <li key={m.id}>
                  <Link className="tl-item tl-item--link" href="/admin/messages">
                    {seen.ok && m.id > seen.value ? <span className="tl-unread" role="img" aria-label={t("unread")} /> : <span aria-hidden="true" />}
                    <span>
                      <span className="tl-item__title">{sender(m)}</span>
                      <span className="tl-item__meta">{m.subject}</span>
                    </span>
                    <span className="tl-item__time">{short(m.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {unreadN === 0 && <p className="tl-help" style={{ padding: "var(--space-3) var(--space-4)" }}>{t("newMessages", { count: 0 })}</p>}
          </>
        )}
      </section>
    );
  };

  /* ---- Derniers médias ---- */
  const mediaBlock = () => {
    if (!media.ok) return error("dash-media", t("mediaTitle"), t("errMedia"));
    const total = media.value.length;
    const recent = media.value.slice(0, 6);
    return (
      <section className="tl-panel" aria-labelledby="h-media" data-testid="dash-media">
        <div className="tl-panel__head">
          <h2 className="tl-panel__title" id="h-media">
            {t("mediaTitle")}
          </h2>
          {total > 0 && (
            <Link href="/admin/medias">
              {t("mediaLink", { count: total })}
            </Link>
          )}
        </div>
        {total === 0 ? (
          <div className="tl-empty">
            <div className="tl-empty__sheet">
              <span className="tl-punch" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            </div>
            <h3 className="tl-empty__title">{t("mediaEmptyTitle")}</h3>
            <p className="tl-empty__text">{t("mediaEmptyText")}</p>
            <Link className="tl-btn" href="/admin/medias">
              <svg {...ico}>
                <path d="M12 16V4M7 9l5-5 5 5" />
                <path d="M4 16v4h16v-4" />
              </svg>
              {t("mediaEmptyCta")}
            </Link>
          </div>
        ) : (
          <div className="tl-strip">
            {recent.map((m) => {
              const missing = m.kind === "image" && m.status === "ready" && !(m.alt.fr || "").trim();
              return (
                <figure className="tl-thumb" key={m.id}>
                  <Link className="tl-crop" href="/admin/medias" aria-label={t("mediaOpen", { name: m.name })}>
                    <span className="tl-thumb__art" style={m.color ? { background: m.color } : undefined}>
                      {m.thumb && (
                        // eslint-disable-next-line @next/next/no-img-element -- vignette déjà à sa taille (variante WebP), servie par /media.
                        <img src={m.thumb} alt="" loading="lazy" decoding="async" style={{ display: "block", width: "100%", height: "100%", objectFit: "cover" }} />
                      )}
                    </span>
                  </Link>
                  <figcaption className="tl-thumb__cap">
                    <span className="tl-thumb__name" title={m.name}>
                      {m.name}
                    </span>
                    {missing ? (
                      <span className="tl-thumb__missing">
                        <svg {...ico}>
                          <path d="M12 3l10 18H2z" />
                          <path d="M12 10v5M12 18h.01" />
                        </svg>
                        {t("mediaNoAlt")}
                      </span>
                    ) : m.kind === "image" ? (
                      <span className="tl-thumb__meta">{t("mediaDescribed")}</span>
                    ) : null}
                  </figcaption>
                </figure>
              );
            })}
          </div>
        )}
      </section>
    );
  };

  const todoBlock = () => {
    if (!pages.ok || !media.ok || !unread.ok || !onboarding.ok) return error("dash-todo", t("todoTitle"), t("errTodo"));
    return (
      <section className="tl-panel" aria-labelledby="h-todo" data-testid="dash-todo">
        <div className="tl-panel__head">
          <h2 className="tl-panel__title" id="h-todo">
            {t("todoTitle")}
          </h2>
          {shownTodos.length > 0 ? (
            <span className="tl-status tl-status--warn">
              <svg {...ico}>
                <path d="M12 3l10 18H2z" />
                <path d="M12 10v5M12 18h.01" />
              </svg>
              {t("todoCount", { count: shownTodos.length })}
            </span>
          ) : (
            <span className="tl-status tl-status--ok">
              <svg {...ico}>
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
              {t("todoUpToDate")}
            </span>
          )}
        </div>
        {shownTodos.length > 0 ? (
          <ul className="tl-list">
            {shownTodos.map((x) => (
              <li className="tl-item" key={x.key} data-todo={x.key}>
                <span className={`tl-item__lead${x.leadWarn ? " tl-item__lead--warn" : ""}`} aria-hidden="true">
                  {x.lead}
                </span>
                <span>
                  <span className="tl-item__title">{x.title}</span>
                  {x.meta && <span className="tl-item__meta">{x.meta}</span>}
                </span>
                <Link className="tl-btn tl-btn--sm" href={x.href}>
                  {x.cta}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <div className="tl-panel__body">
            <p className="tl-help">{t("todoNone")}</p>
          </div>
        )}
      </section>
    );
  };

  const homeId = home.ok ? home.value : null;
  return (
    <>
      <PageHeader
        title={firstUse ? (firstName ? t("welcome", { name: firstName }) : t("welcomeNoName")) : t("title")}
        intro={firstUse ? t("welcomeIntro") : t("intro")}
        action={
          <>
            {homeId !== null && !firstUse && (
              <Link className="tl-btn tl-btn--primary" href={`/admin/pages/${homeId}/editer`}>
                <svg {...ico}>
                  <path d="M4 20l1-4L16 5l3 3L8 19z" />
                  <path d="M14 7l3 3" />
                </svg>
                {t("editHome")}
              </Link>
            )}
            <a className="tl-btn" href="/" target="_blank" rel="noopener">
              {t("viewSite")}
              <svg {...ico}>
                <path d="M14 4h6v6" />
                <path d="M20 4l-9 9" />
                <path d="M18 14v6H4V6h6" />
              </svg>
            </a>
          </>
        }
      />
      <div className="tl-split tl-dash">
        <div className="tl-stack">
          {onboarding.ok && (
            <div data-slot="steps">
              <FirstSteps onboarding={onboarding.value} emphasis={firstUse} />
            </div>
          )}
          {!(firstUse && shownTodos.length === 0) && <div data-slot="todo">{todoBlock()}</div>}
          <div data-slot="media">{mediaBlock()}</div>
        </div>
        <div className="tl-stack">
          <div data-slot="live">{liveBlock()}</div>
          <div data-slot="messages">{messagesBlock()}</div>
        </div>
      </div>
    </>
  );
}
