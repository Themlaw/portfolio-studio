import "@/app/admin/tl-contenu.css";
import "@/app/admin/tl-messages.css";

import Link from "next/link";

import { DeleteMessage, FullInbox, MessagesMenu, ReadMarker } from "@/components/admin/MessageActions";
import PageHead from "@/components/admin/PageHead";
import { intlLocale } from "@/i18n/admin-lang";
import { getAdminLang, getAdminT } from "@/i18n/admin-server";
import { countMessages, countUnreadMessages, getHomePageId, listMessages, messagesEmailConfigured, MESSAGES_CAP } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth/guard";

export async function generateMetadata() {
  return { title: (await getAdminT("messages"))("title") };
}
export const dynamic = "force-dynamic";

const ICON_REPLY = ["M9 14L4 9l5-5", "M4 9h9a7 7 0 0 1 7 7v3"];
const Icon = ({ d }: { d: string[] }) => (
  <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d.map((p) => (
      <path key={p} d={p} />
    ))}
  </svg>
);

/**
 * Messages reçus par les formulaires de contact des pages. Aucun serveur d'envoi d'e-mail n'est configuré : c'est ici qu'ils
 * arrivent. Liste + volet de lecture (`?m=<numéro>`) ; sur mobile, la lecture prend tout l'écran. Ouvrir un message le marque lu.
 */
export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ m?: string | string[] }> }) {
  await requireAdmin();
  const t = await getAdminT("messages");
  const lang = await getAdminLang();
  const locale = intlLocale(lang);
  const messages = listMessages();
  const total = countMessages();
  const unread = countUnreadMessages();
  const asked = Number((await searchParams).m);
  const selected = Number.isInteger(asked) ? messages.find((m) => m.id === asked) : undefined;

  const full = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });
  const timeFmt = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
  const dayFmt = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short" });
  const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  const now = new Date();
  const yesterdayDate = new Date(now);
  yesterdayDate.setDate(now.getDate() - 1);
  const short = (d: Date) => (dayKey(d) === dayKey(now) ? timeFmt.format(d) : dayKey(d) === dayKey(yesterdayDate) ? t("yesterday") : dayFmt.format(d));
  const sender = (m: (typeof messages)[number]) => m.fields[0]?.value || m.replyTo || m.subject;
  const meta = (m: (typeof messages)[number]) => [sender(m), m.page ? t("onPage", { page: m.page }) : ""].filter(Boolean).join(" · ");

  const homeId = messages.length === 0 ? getHomePageId() : null;

  return (
    <div className="ms-page" data-open={selected ? "" : undefined}>
      <PageHead title={t("title")} intro={t("intro")} />
      <div className="tl-stack">
        <div className="tl-stack ms-banners">
          {total >= MESSAGES_CAP && <FullInbox total={total} />}
          {!messagesEmailConfigured() && (
            <div className="tl-banner tl-banner--info" role="status" data-testid="messages-no-email">
              <svg className="tl-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M12 11v5M12 8h.01" />
              </svg>
              <div className="tl-banner__body">
                <b>{t("noEmail")}</b>
                <p>{t("noEmailText")}</p>
              </div>
            </div>
          )}
        </div>
        {messages.length === 0 ? (
          <section className="tl-panel">
            <div className="tl-empty">
              <div className="tl-empty__sheet">
                <span className="tl-punch" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
              <h2 className="tl-empty__title">{t("emptyTitle")}</h2>
              <p className="tl-empty__text">{t("emptyText")}</p>
              <Link className="tl-btn tl-btn--primary" href={homeId ? `/admin/pages/${homeId}` : "/admin/pages"}>
                {t("openEditor")}
              </Link>
            </div>
          </section>
        ) : (
          <div className="tl-split tl-split--list ms-split">
            <section className="tl-panel ms-list" aria-labelledby="ml-h" style={{ position: "relative" }}>
              <div className="tl-panel__head">
                <h2 className="tl-panel__title" id="ml-h">
                  {t("received")}
                  {unread > 0 && (
                    <>
                      {" "}
                      <span className="tl-count" data-testid="messages-unread-count">
                        {unread}
                      </span>
                    </>
                  )}
                </h2>
                <MessagesMenu unread={unread} total={total} />
              </div>
              <p className="tl-help ms-summary">{t("summary", { total, cap: MESSAGES_CAP })}</p>
              <ul className="tl-list" aria-label={t("listAria")} data-testid="messages">
                {messages.map((m) => (
                  <li key={m.id}>
                    <Link
                      className="tl-item tl-item--link ms-item"
                      href={`/admin/messages?m=${m.id}`}
                      aria-current={m.id === selected?.id ? "true" : undefined}
                      data-testid="message-item"
                      data-unread={m.readAt === null ? "" : undefined}
                    >
                      {m.readAt === null ? <span className="tl-unread" role="img" aria-label={t("unread")} /> : <span className="ms-dot-gap" aria-hidden="true" />}
                      <span className="ms-item__text">
                        <span className="tl-item__title ms-item__title" data-read={m.readAt !== null ? "" : undefined}>
                          {m.subject}
                        </span>
                        <span className="tl-item__meta ms-item__meta">{meta(m)}</span>
                      </span>
                      <span className="tl-item__time">{short(m.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            {selected ? (
              <div className="ms-reading">
                <Link className="tl-crumb ms-back" href="/admin/messages">
                  <Icon d={["M15 6l-6 6 6 6"]} />
                  {t("title")}
                </Link>
                <article className="tl-reader" aria-labelledby="msg-h" data-testid="message-reader">
                  <ReadMarker id={selected.id} unread={selected.readAt === null} />
                  <div className="tl-reader__head">
                    <h2 className="tl-reader__title" id="msg-h">
                      {selected.subject}
                      {selected.readAt === null && (
                        <>
                          {" "}
                          <span className="tl-badge">{t("badgeNew")}</span>
                        </>
                      )}
                    </h2>
                    <p className="tl-reader__from">{[sender(selected), selected.replyTo && sender(selected) !== selected.replyTo ? selected.replyTo : ""].filter(Boolean).join(" · ")}</p>
                    <p className="tl-meta">{[full.format(selected.createdAt), selected.page ? t("onPage", { page: selected.page }) : ""].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="tl-reader__body">
                    <dl className="ms-fields">
                      {selected.fields.map((f, i) => (
                        <div key={i}>
                          <dt className="tl-meta">{f.label}</dt>
                          <dd>{f.value}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                  <div className="tl-reader__foot ms-foot">
                    {selected.replyTo ? (
                      <a
                        className="tl-btn tl-btn--primary ms-reply"
                        href={`mailto:${encodeURIComponent(selected.replyTo).replace("%40", "@")}?subject=${encodeURIComponent(`Re: ${selected.subject}`)}`}
                      >
                        <Icon d={ICON_REPLY} />
                        {t("replyTo", { email: selected.replyTo })}
                      </a>
                    ) : (
                      <span className="tl-meta">{t("noReply")}</span>
                    )}
                    <DeleteMessage id={selected.id} />
                  </div>
                </article>
              </div>
            ) : (
              <div className="tl-panel ms-choose">
                <div className="tl-empty">
                  <div className="tl-empty__sheet">
                    <span className="tl-punch" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                  </div>
                  <h3 className="tl-empty__title">{t("chooseTitle")}</h3>
                  <p className="tl-empty__text">{t("chooseText")}</p>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
