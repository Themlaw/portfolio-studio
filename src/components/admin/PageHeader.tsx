import PageHead from "./PageHead";

/** En-tête d'un écran de l'admin : titre, phrase d'intention, action principale (voir PageHead). */
export default function PageHeader({
  title,
  intro,
  action,
}: {
  title: string;
  intro?: string;
  action?: React.ReactNode;
}) {
  return <PageHead title={title} intro={intro} actions={action} />;
}
