import { NextIntlClientProvider } from "next-intl";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AccessBrand, InfoIcon, Punch } from "@/components/admin/AccessParts";
import LoginForm from "@/components/admin/LoginForm";
import { getSettingsForAdmin } from "@/lib/admin";
import { readAuthConfig } from "@/lib/auth/config";
import { getAdminSession } from "@/lib/auth/guard";
import { retourLabelKey, safeRetour } from "@/lib/auth/retour";
import { intlLocale } from "@/i18n/admin-lang";
import { getAdminLang, getAdminMessages, getAdminT } from "@/i18n/admin-server";
import { siteNameFor } from "@/lib/site-schema";

import "../tl-access.css";

export async function generateMetadata() {
  return { title: (await getAdminT("login"))("title") };
}

/**
 * Messages des erreurs renvoyées par le retour OIDC (?error=<code>). Seuls ces
 * codes connus sont affichés ; aucun texte venu de l'URL n'est jamais repris.
 */
const OAUTH_ERRORS: Record<string, string> = {
  admin_not_allowed: "notAllowed",
  // Même message que admin_not_allowed : ne pas révéler qu'un compte existe
  // déjà avec cet e-mail (le code distinct reste dans les journaux serveur).
  account_not_linked: "notAllowed",
  email_not_verified: "emailNotVerified",
  email_not_found: "emailNotFound",
  state_mismatch: "stateMismatch",
  invalid_code: "invalidCode",
  unable_to_get_user_info: "userInfo",
  please_restart_the_process: "restart",
};

const UNKNOWN_ERROR = "failed";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; retour?: string; expiree?: string }> }) {
  // Page à retrouver après la connexion (B19) : validée ici (chemin relatif de l'admin, sinon /admin), puis revalidée par le formulaire.
  const { error, retour: askedRetour, expiree } = await searchParams;
  const retour = safeRetour(askedRetour);
  if (await getAdminSession()) redirect(retour);
  const t = await getAdminT("login");
  const config = readAuthConfig();
  const site = getSettingsForAdmin();
  const initialError = error ? t(Object.hasOwn(OAUTH_ERRORS, error) ? OAUTH_ERRORS[error] : UNKNOWN_ERROR) : null;

  // Session expirée (le proxy ou la garde ajoutent `expiree`) : bannière d'information ; la page de retour est nommée d'après la
  // table du menu (jamais un texte venu de l'adresse).
  const shell = await getAdminT("shell");
  const labelKey = askedRetour ? retourLabelKey(retour) : null;
  const expiredHint = !askedRetour ? t("sessionExpiredPlain") : labelKey ? t("sessionExpiredBack", { page: shell(labelKey) }) : t("sessionExpiredAnyPage");

  // Sans session, le layout ne fournit aucun catalogue : l'écran de connexion n'embarque que les textes de la méthode active
  // (rien d'Authentik quand seul le mot de passe est activé, rien du formulaire quand seul Authentik l'est). Les textes de la
  // bannière « session expirée » et du lien d'évitement sont rendus par le serveur : ils ne partent pas au navigateur.
  const AUTHENTIK_KEYS = ["notAllowed", "emailNotVerified", "emailNotFound", "stateMismatch", "invalidCode", "userInfo", "restart", "authentikDown", "withAuthentik"];
  const PASSWORD_KEYS = ["email", "password", "signIn", "badCredentials", "invalidEmail", "passwordTooShort", "throttled", "showPassword", "hidePassword"];
  const SERVER_ONLY_KEYS = ["sessionExpired", "sessionExpiredBack", "sessionExpiredPlain", "sessionExpiredAnyPage", "skip", "tagline"];
  const drop = [...SERVER_ONLY_KEYS, ...(config.oidc ? [] : [...AUTHENTIK_KEYS, "passwordDisabled"]), ...(config.passwordEnabled ? [] : PASSWORD_KEYS)];
  const full = ((await getAdminMessages()) as { login?: Record<string, string> }).login ?? {};
  const loginMessages = Object.fromEntries(Object.entries(full).filter(([k]) => !drop.includes(k)));
  const lang = await getAdminLang();
  return (
    <NextIntlClientProvider locale={intlLocale(lang)} messages={{ login: loginMessages }}>
      <a className="tl-skip" href="#contenu">
        {t("skip")}
      </a>
      <main className="tl-access" id="contenu">
        <div className="tl-panel">
          <Punch />
          <div className="tl-panel__body tl-access__body">
            <AccessBrand name={siteNameFor(site.site.name, "fr") || "Portfolio"} tagline={t("tagline")} />
            <div>
              <h1 className="tl-access__title">{t("title")}</h1>
              <p className="tl-muted tl-access__intro">{t("intro")}</p>
            </div>
            {expiree === "1" && (
              <div className="tl-banner tl-banner--info" role="status">
                <InfoIcon />
                <div className="tl-banner__body">
                  <b>{t("sessionExpired")}</b>
                  <p>{expiredHint}</p>
                </div>
              </div>
            )}
            <LoginForm oidc={Boolean(config.oidc)} password={config.passwordEnabled} initialError={initialError} retour={retour} />
            <p className="tl-access__foot">
              <Link href="/">{t("backToSite")}</Link>
            </p>
          </div>
        </div>
      </main>
    </NextIntlClientProvider>
  );
}
