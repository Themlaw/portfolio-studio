"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";

import { authClient } from "@/lib/auth/client";
import { safeRetour } from "@/lib/auth/retour";

import { AlertIcon } from "./AccessParts";

/** Une erreur affichée dans la zone d'alerte : « warn » pour une limite (ce n'est pas une erreur de saisie), « danger » sinon. */
type Problem = { message: string; tone: "danger" | "warn"; field?: "email" };

/** Messages précis par code d'erreur Better Auth (jamais un message générique). */
function passwordError(error: { status?: number; code?: string; message?: string }, t: (key: string) => string): Problem {
  if (error.status === 429) return { message: t("tooMany"), tone: "warn" };
  switch (error.code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return { message: t("badCredentials"), tone: "danger" };
    case "INVALID_EMAIL":
      return { message: t("invalidEmail"), tone: "danger", field: "email" };
    case "PASSWORD_TOO_SHORT":
      return { message: t("passwordTooShort"), tone: "danger" };
    case "EMAIL_PASSWORD_DISABLED":
    case "PASSWORD_DISABLED":
      return { message: t("passwordDisabled"), tone: "danger" };
    case "ACCOUNT_THROTTLED":
      // Le serveur donne le délai restant (« réessaie dans 23 s »).
      return { message: error.message ?? t("throttled"), tone: "warn" };
    default:
      return { message: t("failed"), tone: "danger" };
  }
}

const EYE = ["M2 12s3.5-6.5 10-6.5S22 12 22 12s-3.5 6.5-10 6.5S2 12 2 12z", "M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0"];
const EYE_OFF = ["M3 3l18 18", "M10.6 6a9.7 9.7 0 0 1 1.4-.1C18.5 5.9 22 12 22 12a17 17 0 0 1-3.3 4", "M6.4 7.5C3.9 9.3 2 12 2 12s3.5 6.1 10 6.1c1.5 0 2.8-.3 4-.8", "M9.9 10a2.5 2.5 0 0 0 3.5 3.5"];

/**
 * Corps de la carte de connexion (les enfants de la grille `tl-access__body`). `retour` : page à retrouver après la connexion,
 * déjà validée côté serveur et REVALIDÉE ici (aucune redirection ouverte).
 */
export default function LoginForm({
  oidc,
  password,
  initialError,
  retour,
}: {
  oidc: boolean;
  password: boolean;
  initialError: string | null;
  retour: string;
}) {
  const router = useRouter();
  const t = useTranslations("login");
  const [problem, setProblem] = useState<Problem | null>(initialError ? { message: initialError, tone: "danger" } : null);
  const [pending, setPending] = useState<"password" | "authentik" | null>(null);
  const [shown, setShown] = useState(false);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  // Avant hydratation, aucun envoi possible : un envoi natif du formulaire
  // mettrait le mot de passe dans l'URL (GET) ou dans les journaux.
  const ready = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const busy = pending !== null || !ready;
  const target = safeRetour(retour);

  async function onPassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setPending("password");
    setProblem(null);
    const { error } = await authClient.signIn.email({
      email: String(data.get("email") ?? ""),
      password: String(data.get("password") ?? ""),
    });
    setPending(null);
    if (error) {
      const next = passwordError(error, t);
      setProblem(next);
      // L'e-mail saisi est gardé ; le mot de passe est vidé et reçoit le focus (l'e-mail, s'il est en cause).
      if (next.field === "email") {
        emailRef.current?.focus();
      } else if (passwordRef.current) {
        passwordRef.current.value = "";
        passwordRef.current.focus();
      }
      return;
    }
    router.replace(target);
    router.refresh();
  }

  async function onAuthentik() {
    setPending("authentik");
    setProblem(null);
    const { error } = await authClient.signIn.social({
      provider: "authentik",
      callbackURL: target,
      errorCallbackURL: "/admin/connexion",
    });
    if (error) {
      setPending(null);
      setProblem(
        error.status === 429
          ? { message: t("tooMany"), tone: "warn" }
          : { message: t("authentikDown", { code: String(error.status ?? "?") }), tone: "danger" },
      );
    }
  }

  const emailInvalid = problem?.field === "email";

  return (
    <>
      {/* Zone d'alerte (toujours présente, même vide), annoncée aux lecteurs d'écran. */}
      <div className="tl-access__alert" role="alert" aria-live="assertive">
        {problem && (
          <div className={`tl-banner tl-banner--${problem.tone}`} role="presentation">
            <AlertIcon />
            <div className="tl-banner__body">
              <b>{problem.message}</b>
            </div>
          </div>
        )}
      </div>
      {oidc && (
        <button type="button" className="tl-btn tl-btn--primary tl-btn--block" onClick={onAuthentik} disabled={busy} aria-busy={pending === "authentik" || undefined}>
          {pending === "authentik" ? t("signingIn") : t("withAuthentik")}
        </button>
      )}
      {oidc && password && (
        <div className="tl-access__sep" aria-hidden="true">
          {t("or")}
        </div>
      )}
      {password && (
        <form className="tl-access__form" method="post" onSubmit={onPassword} noValidate>
          <div className="tl-field">
            <label className="tl-label" htmlFor="email">
              {t("email")}
            </label>
            <input
              ref={emailRef}
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              required
              className="tl-input"
              aria-invalid={emailInvalid || undefined}
              aria-describedby={emailInvalid ? "email-error" : undefined}
            />
            {emailInvalid && (
              <span className="tl-field__error" id="email-error">
                <AlertIcon />
                {problem.message}
              </span>
            )}
          </div>
          <div className="tl-field">
            <label className="tl-label" htmlFor="password">
              {t("password")}
            </label>
            <div className="tl-access__pw">
              <input ref={passwordRef} id="password" name="password" type={shown ? "text" : "password"} autoComplete="current-password" required className="tl-input" />
              {/* Afficher / masquer (A1) : même champ, le focus reste sur le bouton. */}
              <button
                type="button"
                className="tl-iconbtn tl-iconbtn--sm tl-access__eye"
                aria-pressed={shown}
                aria-controls="password"
                aria-label={shown ? t("hidePassword") : t("showPassword")}
                title={shown ? t("hidePassword") : t("showPassword")}
                onClick={() => setShown((v) => !v)}
                disabled={!ready}
              >
                <svg className="tl-ico--20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  {(shown ? EYE_OFF : EYE).map((d) => (
                    <path key={d} d={d} />
                  ))}
                </svg>
              </button>
            </div>
          </div>
          <button type="submit" className={`tl-btn tl-btn--block${oidc ? "" : " tl-btn--primary"}`} disabled={busy} aria-busy={pending === "password" || undefined}>
            {pending === "password" ? t("signingIn") : t("signIn")}
          </button>
        </form>
      )}
      {!oidc && !password && (
        <div className="tl-banner tl-banner--danger" role="presentation">
          <AlertIcon />
          <div className="tl-banner__body">
            <b>{t("noMethod")}</b>
          </div>
        </div>
      )}
    </>
  );
}
