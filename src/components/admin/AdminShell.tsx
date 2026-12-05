"use client";

import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { signOutAction } from "@/app/admin/actions";

import { useDismiss } from "../edit/useDismiss";
import { Toaster } from "./editing";
import { QueueIndicator, UploadQueueProvider } from "./UploadQueue";

/** Icône de 20 px (tracé de la planche 02-Coquille). */
function Ico({ d }: { d: string[] }) {
  return (
    <svg className="tl-ico--20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.map((p) => (
        <path key={p} d={p} />
      ))}
    </svg>
  );
}

const ICONS = {
  home: ["M4 11l8-7 8 7", "M6 9.5V20h12V9.5"],
  projects: ["M3 6.5h6l2 2h10V19H3z"],
  media: ["M3 5h18v14H3z", "M3 16l5-5 4 4 3-3 6 6", "M14 8.5a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0-3 0"],
  messages: ["M3 5h18v14H3z", "M3 7l9 6 9-6"],
  more: ["M4 12h.01", "M12 12h.01", "M20 12h.01"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  ext: ["M14 4h6v6", "M20 4l-9 9", "M18 14v6H4V6h6"],
  out: ["M15 4h4v16h-4", "M10 8l-4 4 4 4", "M6 12h10"],
  pages: ["M6 3h8l4 4v14H6z", "M14 3v4h4"],
  links: ["M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1", "M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"],
  themes: ["M12 3a9 9 0 1 0 0 18c1.2 0 1.6-.9 1.2-1.8-.5-1 .2-2.2 1.3-2.2H17a4 4 0 0 0 4-4c0-5.5-4-10-9-10z"],
  wallpapers: ["M3 3h18v18H3z", "M3 9h18M3 15h18M9 3v6M15 9v6M9 15v6"],
  frames: ["M3 3h18v18H3z", "M7 7h10v10H7z"],
  fonts: ["M5 19L11 5h2l6 14", "M7.5 14h9"],
  settings: ["M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0", "M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"],
  backups: ["M3 4h18v5H3z", "M5 9v11h14V9", "M10 13h4"],
  journal: ["M8 6h13M8 12h13M8 18h13", "M3.5 6h.01M3.5 12h.01M3.5 18h.01"],
  trash: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13"],
  account: ["M8 8a4 4 0 1 0 8 0a4 4 0 1 0-8 0", "M4 21c1-4.5 4.5-6.5 8-6.5s7 2 8 6.5"],
} as const;

type Item = { href: string; label: string; icon: keyof typeof ICONS };
/** Groupes de la barre latérale (planche 02-Coquille). `label` : clé de l'espace de noms « shell ». */
const GROUPS: { title?: string; items: Item[] }[] = [
  { items: [{ href: "/admin", label: "navDashboard", icon: "home" }] },
  {
    title: "groupContent",
    items: [
      { href: "/admin/pages", label: "navPages", icon: "pages" },
      { href: "/admin/projets", label: "navProjects", icon: "projects" },
      { href: "/admin/medias", label: "navMedia", icon: "media" },
      { href: "/admin/liens", label: "navLinks", icon: "links" },
    ],
  },
  {
    title: "groupAppearance",
    items: [
      { href: "/admin/themes", label: "navThemes", icon: "themes" },
      { href: "/admin/papiers-peints", label: "navWallpapers", icon: "wallpapers" },
      { href: "/admin/cadres", label: "navFrames", icon: "frames" },
      { href: "/admin/polices", label: "navFonts", icon: "fonts" },
    ],
  },
  { title: "groupExchanges", items: [{ href: "/admin/messages", label: "navMessages", icon: "messages" }] },
  {
    title: "groupSite",
    items: [
      { href: "/admin/reglages", label: "navSettings", icon: "settings" },
      { href: "/admin/sauvegardes", label: "navBackups", icon: "backups" },
      { href: "/admin/journal", label: "navJournal", icon: "journal" },
      { href: "/admin/corbeille", label: "navTrash", icon: "trash" },
      { href: "/admin/compte", label: "navAccount", icon: "account" },
    ],
  },
];
const ALL = GROUPS.flatMap((g) => g.items);

/** Onglets du bas en mobile ; tout le reste vit dans la feuille « Plus ». */
const TABS: { href: string; label: string; icon: keyof typeof ICONS }[] = [
  { href: "/admin", label: "tabHome", icon: "home" },
  { href: "/admin/projets", label: "tabProjects", icon: "projects" },
  { href: "/admin/medias", label: "tabMedia", icon: "media" },
  { href: "/admin/messages", label: "tabMessages", icon: "messages" },
];
const MORE_GROUPS = GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !TABS.some((t) => t.href === i.href) ) })).filter((g) => g.title && g.items.length);

function isCurrent(pathname: string, href: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

const Pegs = ({ v = false }: { v?: boolean }) => (
  <span className={`tl-pegs${v ? " tl-pegs--v" : ""}`} aria-hidden="true">
    <i />
    <i />
    <i />
  </span>
);

/** Initiales de l'avatar : deux premières lettres de la partie locale de l'e-mail. */
const initials = (email: string) => (email.split("@")[0].replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").map((w) => w[0]).join("").slice(0, 2) || "?").toUpperCase();

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Cadre de l'admin : barre latérale fixe (≥ 56rem) ; en dessous, barre du haut + onglets du bas
 * et feuille « Plus ». Contenu à droite.
 */
export default function AdminShell({
  siteName,
  userEmail,
  unreadMessages = 0,
  children,
}: {
  siteName: string;
  userEmail: string;
  /** Messages arrivés depuis la dernière visite de la page Messages : pastille sur « Messages » (lot 52). */
  unreadMessages?: number;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const t = useTranslations("shell");
  // La feuille « Plus » est ouverte « pour une page donnée » : naviguer la referme.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const sheet = useRef<HTMLDivElement>(null);
  const moreButton = useRef<HTMLButtonElement>(null);
  const close = () => setOpenOn(null);
  // Un clic en dehors, Échap ; le bouton « Plus » bascule lui-même (aria-expanded).
  useDismiss(sheet, close, { enabled: open });
  const wasOpen = useRef(false);
  useEffect(() => {
    if (open) {
      sheet.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    } else if (wasOpen.current) {
      moreButton.current?.focus();
    }
    wasOpen.current = open;
  }, [open]);
  // Focus piégé dans la feuille.
  const trap = (e: React.KeyboardEvent) => {
    if (e.key !== "Tab") return;
    const els = [...(sheet.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])];
    if (!els.length) return;
    const first = els[0];
    const last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const here = ALL.filter((i) => isCurrent(pathname, i.href)).sort((a, b) => b.href.length - a.href.length)[0];
  const title = here ? t(here.label) : siteName;
  // Une page rangée dans « Plus » allume le bouton Plus.
  const inMore = !!here && !TABS.some((tab) => tab.href === here.href);
  const unreadLabel = t("newMessages", { count: unreadMessages });
  const badge = unreadMessages > 99 ? "99+" : String(unreadMessages);

  return (
    <UploadQueueProvider>
      <>
        <a className="tl-skip" href="#contenu">
          {t("skip")}
        </a>
        <div className="tl-shell">
          <aside className="tl-side" id="a-sidebar" aria-label={t("administrationNav")}>
            <Link href="/admin" className="tl-brand">
              <span className="tl-brand__mark">
                <Pegs />
              </span>
              <span className="tl-brand__name">
                <b>{siteName}</b>
                <small>{t("tagline")}</small>
              </span>
            </Link>
            <nav className="tl-nav" aria-label={t("sectionsNav")}>
              {GROUPS.map((g, gi) => (
                <div key={gi}>
                  {g.title && <h2 className="tl-nav__group">{t(g.title)}</h2>}
                  <ul className="tl-nav__list">
                    {g.items.map((item) => {
                      const current = isCurrent(pathname, item.href);
                      return (
                        <li key={item.href}>
                          <Link href={item.href} className="tl-nav__link" aria-current={current ? "page" : undefined}>
                            <Pegs v />
                            {t(item.label)}
                            {item.href === "/admin/messages" && unreadMessages > 0 && !current && (
                              <span className="tl-count" data-testid="messages-badge" title={unreadLabel}>
                                {badge}
                                <span className="sr-only"> {unreadLabel}</span>
                              </span>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </nav>
            {/* File d'envoi globale : visible seulement s'il y a des envois. */}
            <div className="tl-side__queue">
              <QueueIndicator variant="side" />
            </div>
            <div className="tl-side__foot">
              <div className="tl-account">
                <span className="tl-avatar" aria-hidden="true">
                  {initials(userEmail)}
                </span>
                <span className="tl-account__id">
                  <span title={userEmail}>{userEmail}</span>
                </span>
              </div>
              <div className="tl-row">
                <a className="tl-btn tl-btn--sm" href="/" target="_blank" rel="noopener">
                  {t("viewSite")} <Ico d={[...ICONS.ext]} />
                </a>
                <form action={signOutAction}>
                  <button type="submit" className="tl-btn tl-btn--sm tl-btn--quiet">
                    {t("signOut")}
                  </button>
                </form>
              </div>
            </div>
          </aside>

          <div className="tl-main">
            <header className="tl-topbar">
              <Link href="/admin" className="tl-brand" aria-label={t("dashboardOf", { site: siteName })}>
                <span className="tl-brand__mark">
                  <Pegs />
                </span>
              </Link>
              <span className="tl-topbar__title">{title}</span>
              <QueueIndicator variant="top" />
              <a className="tl-iconbtn" href="/" target="_blank" rel="noopener" aria-label={t("viewSiteNewTab")}>
                <Ico d={[...ICONS.ext]} />
              </a>
            </header>
            <main id="contenu" className="tl-content">
              <div className="tl-page">{children}</div>
            </main>
            <nav className="tl-tabbar" aria-label={t("mainNav")}>
              {TABS.map((tab) => (
                <Link key={tab.href} href={tab.href} className="tl-tab" aria-current={isCurrent(pathname, tab.href) ? "page" : undefined}>
                  <Pegs />
                  <Ico d={[...ICONS[tab.icon]]} />
                  {tab.href === "/admin/messages" && unreadMessages > 0 && (
                    <span className="tl-tab__dot" title={unreadLabel}>
                      {badge}
                      <span className="sr-only"> {unreadLabel}</span>
                    </span>
                  )}
                  <span>{t(tab.label)}</span>
                </Link>
              ))}
              <button
                ref={moreButton}
                type="button"
                className="tl-tab"
                aria-expanded={open}
                aria-controls="a-more"
                aria-current={inMore ? "page" : undefined}
                onClick={() => setOpenOn(open ? null : pathname)}
              >
                <Pegs />
                <Ico d={[...ICONS.more]} />
                <span>{t("tabMore")}</span>
              </button>
            </nav>
          </div>
        </div>

        {open && (
          <div className="tl-veil tl-veil--sheet tl-veil--shell">
            <div ref={sheet} className="tl-sheet" id="a-more" role="dialog" aria-modal="true" aria-labelledby="a-more-title" onKeyDown={trap}>
              <div className="tl-sheet__grip">
                <span className="tl-pegs tl-pegs--muted" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
              </div>
              <div className="tl-sheet__head">
                <h2 className="tl-sheet__title" id="a-more-title">
                  {t("moreTitle")}
                </h2>
                <button type="button" className="tl-iconbtn" aria-label={t("close")} onClick={close}>
                  <Ico d={[...ICONS.close]} />
                </button>
              </div>
              {MORE_GROUPS.map((g) => (
                <div key={g.title}>
                  <h3 className="tl-sheet__group">{t(g.title!)}</h3>
                  {g.items.map((item) => (
                    <Link key={item.href} href={item.href} className="tl-sheet__link" aria-current={isCurrent(pathname, item.href) ? "page" : undefined} onClick={close}>
                      <Ico d={[...ICONS[item.icon]]} />
                      {t(item.label)}
                    </Link>
                  ))}
                </div>
              ))}
              <h3 className="tl-sheet__group">{userEmail}</h3>
              <a className="tl-sheet__link" href="/" target="_blank" rel="noopener" onClick={close}>
                <Ico d={[...ICONS.ext]} />
                {t("viewSite")}
              </a>
              <form action={signOutAction}>
                <button type="submit" className="tl-sheet__link tl-btn--block">
                  <Ico d={[...ICONS.out]} />
                  {t("signOut")}
                </button>
              </form>
            </div>
          </div>
        )}
        <Toaster />
      </>
    </UploadQueueProvider>
  );
}
