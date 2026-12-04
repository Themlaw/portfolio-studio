/**
 * Pièces communes des écrans d'accès (connexion, 403, erreur totale) : réglette de perforations, marque, icône d'alerte.
 * Sans état ni crochet : utilisables côté serveur comme côté navigateur.
 */

export function Punch() {
  return (
    <div className="tl-access__punch">
      <span className="tl-punch" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </div>
  );
}

/** Marque : tenons dans la pastille + nom du site et sous-titre. */
export function AccessBrand({ name, tagline }: { name: string; tagline: string }) {
  return (
    <div className="tl-brand">
      <span className="tl-brand__mark">
        <span className="tl-pegs" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      </span>
      <span className="tl-brand__name">
        <b>{name}</b>
        <small>{tagline}</small>
      </span>
    </div>
  );
}

/** Triangle d'alerte de 20 px (tracé des planches). */
export function AlertIcon() {
  return (
    <svg className="tl-ico--20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l10 18H2z" />
      <path d="M12 10v5M12 18h.01" />
    </svg>
  );
}

/** Bulle d'information de 20 px (bannière « Session expirée »). */
export function InfoIcon() {
  return (
    <svg className="tl-ico--20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0" />
      <path d="M12 11v5M12 8h.01" />
    </svg>
  );
}
