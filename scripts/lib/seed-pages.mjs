import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";

import Database from "better-sqlite3";

/**
 * Remet les six pages du jeu de départ (Accueil, Personnages, Décors, Animation, À propos, Page introuvable) dans leur état d'origine :
 * contenu (composants), titres, adresses, menu, réglages de page, brouillon de la page et du site retirés. Les suites e2e qui supposent « une base neuve »
 * (e2e-v013, e2e-state…) la rejouent après d'autres suites qui réécrivent ces pages (textes de test, composants posés). Les autres pages,
 * projets et médias ne sont pas touchés. Le jeu de départ est généré à la demande par le code du dépôt dans un dossier temporaire
 * (même amorçage qu'une base vide), les médias 1 à 21 gardant les mêmes identifiants que dans une base amorcée.
 * À appeler AVANT d'ouvrir le navigateur ; le cache public ne relit la base qu'à la prochaine publication.
 */
export function resetSeedPages(dataDir = process.env.DATA_DIR ?? "data") {
  const tmp = mkdtempSync(path.join(tmpdir(), "seed-pages-"));
  try {
    execFileSync(
      process.execPath,
      ["--import", "tsx", "--input-type=module", "-e", 'const m = await import("./src/lib/db/start.ts"); await m.start(); process.exit(0);'],
      { env: { ...process.env, DATA_DIR: tmp, BETTER_AUTH_SECRET: randomBytes(32).toString("base64"), BETTER_AUTH_URL: "http://localhost:1" }, stdio: "ignore" },
    );
    const seed = new Database(path.join(tmp, "portfolio.db"), { readonly: true });
    const pages = seed.prepare("select * from pages where id <= 6 order by id").all();
    const blocks = seed.prepare("select page_id, position, type, props from blocks where page_id <= 6 order by page_id, position").all();
    seed.close();
    const db = new Database(path.join(dataDir, "portfolio.db"));
    db.pragma("busy_timeout = 5000");
    try {
      db.transaction(() => {
        for (const p of pages) {
          db.prepare("update pages set slug = ?, title = ?, meta = ?, nav_order = ?, published = ?, theme_overrides = ?, collection = ?, deleted_at = null, trashed_in_menu = 0, draft = null, draft_updated_at = null, draft_rev = draft_rev + 1, updated_at = unixepoch() where id = ?").run(
            p.slug, p.title, p.meta, p.nav_order, p.published, p.theme_overrides, p.collection, p.id,
          );
          db.prepare("delete from blocks where page_id = ?").run(p.id);
        }
        // Le brouillon du site (en-tête, pied, menu : un seul pour toutes les pages) est lié à une page : il repart de zéro avec elles.
        db.prepare("delete from settings where key = 'siteDraft'").run();
        for (const b of blocks) db.prepare("insert into blocks (page_id, position, type, props) values (?, ?, ?, ?)").run(b.page_id, b.position, b.type, b.props);
      })();
    } finally {
      db.close();
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
