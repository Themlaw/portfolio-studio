import { sql } from "./grille31d.mjs";

/**
 * Remet la base de test dans l'état « neuve » que supposent les suites de thèmes :
 * seuls les 8 modèles livrés, pas de « Mon thème », pas d'historique de versions,
 * pas de couleurs personnalisées ni de thème précédent. Le thème en ligne reste
 * celui d'avant s'il est un modèle livré, sinon on revient à « galerie-lumineuse ».
 * Les suites e2e se polluent entre elles (la copie de Mon thème de e2e-themes55
 * ou les anciens thèmes de e2e-montheme60 survivent à leur run) : à appeler
 * au début, et à la fin, des suites qui comptent les thèmes.
 */
export function resetThemes() {
  sql((db) => {
    db.transaction(() => {
      db.prepare("delete from theme_versions").run();
      db.prepare("delete from themes where preset = 0").run();
      db.prepare("update themes set mine = 0, based_on = null, version = 0, published_version = null, live_data = null where preset = 1").run();
      const active = db.prepare("select value from settings where key = 'activeThemeId'").get();
      const id = active ? JSON.parse(active.value) : null;
      if (!id || !db.prepare("select 1 from themes where id = ? and preset = 1").get(id)) {
        db.prepare("insert into settings (key, value) values ('activeThemeId', ?) on conflict(key) do update set value = excluded.value").run(JSON.stringify("galerie-lumineuse"));
      }
      db.prepare("delete from settings where key in ('previousThemeId', 'styles')").run();
    })();
  });
}
