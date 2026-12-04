import Link from "next/link";

/**
 * En-tête d'un écran de l'admin (`tl-pagehead`) : titre (h1 unique), phrase d'intention, actions à droite
 * (une seule action primaire par vue) et, si l'écran a une corbeille, le lien discret « Corbeille · n »
 * (décision 2 : plus de section corbeille dans les écrans, seulement ce lien).
 */
export default function PageHead({
  title,
  intro,
  actions,
  trash,
}: {
  title: string;
  intro?: string;
  /** Boutons et liens d'action, rendus à droite (en colonne sous le texte en mobile). */
  actions?: React.ReactNode;
  /** Lien vers la corbeille : `label` déjà traduit, ex. « Corbeille · 3 ». */
  trash?: { href: string; label: string };
}) {
  return (
    <header className="tl-pagehead">
      <div className="tl-pagehead__text">
        <h1 className="tl-pagehead__title">{title}</h1>
        {intro && <p className="tl-pagehead__intro">{intro}</p>}
      </div>
      {(actions || trash) && (
        <div className="tl-pagehead__actions">
          {trash && (
            <Link href={trash.href} className="tl-link">
              {trash.label}
            </Link>
          )}
          {actions}
        </div>
      )}
    </header>
  );
}
