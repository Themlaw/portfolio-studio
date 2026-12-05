#!/usr/bin/env node
/**
 * Test anti-perte de la migration 0034 (colonne messages.read_at, état « lu » par message).
 *
 * Crée une base temporaire au schéma d'AVANT (migrations 0000 → 0033, avec le vrai migrateur de drizzle, même règle
 * « folderMillis » que src/lib/db/bootstrap.ts), y insère des lignes représentatives (valeurs nulles, limites, texte
 * étranger), applique TOUTES les migrations, puis vérifie :
 *  - aucune ligne perdue, aucune colonne existante changée (messages et toutes les autres tables) ;
 *  - read_at : rempli pour les messages couverts par l'ancien repère `messagesSeen`, NULL pour les autres ;
 *  - repère absent, illisible ou au-delà du dernier message : aucun faux « lu » / tous lus, sans erreur ;
 *  - un second passage du migrateur ne rejoue pas 0034 (journal et messages inchangés, read_at compris) : c'est le journal
 *    de drizzle qui rend le tout idempotent, pas le SQL de 0034 (le test ne rejoue donc pas le SQL à la main).
 * Toutes les tables du schéma d'avant sont remplies (lignes génériques générées d'après `pragma table_info` : texte, entiers,
 * réels, blobs, valeurs nulles) pour que « intacte » ne soit jamais vrai par construction.
 * Usage : node scripts/test-migration-messages.mjs   (inclus dans npm test)
 */
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = path.join(ROOT, "drizzle");
const TMP = mkdtempSync(path.join(process.env.TEST_TMP ?? tmpdir(), "pf-migration-messages-"));

let failures = 0;
let count = 0;
const ok = (label, pass, detail = "") => {
  count++;
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${!pass && detail ? ` — ${detail}` : ""}`);
};

/** 3 lignes dans chaque table sauf `messages` (valeurs distinctes, une ligne avec toutes les colonnes facultatives à NULL). Renvoie le nombre de tables remplies. */
function fillAllTables(sqlite) {
  let filled = 0;
  const names = sqlite.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not in ('__drizzle_migrations', 'messages')").all();
  for (const { name } of names) {
    const cols = sqlite.prepare(`pragma table_info("${name}")`).all();
    let inserted = 0;
    for (let i = 1; i <= 3; i++) {
      const use = cols.filter((c) => !(c.pk && /int/i.test(c.type) && cols.filter((x) => x.pk).length === 1) && (c.notnull || c.dflt_value === null) && (i !== 2 || c.notnull || c.pk));
      const value = (c) => (/int|bool/i.test(c.type) ? 10 * i + 1 : /real|floa|doub/i.test(c.type) ? i + 0.5 : /blob/i.test(c.type) ? Buffer.from([i, 0, 255]) : `${name}.${c.name}-${i} é'"`);
      try {
        const sql = use.length ? `insert into "${name}" (${use.map((c) => `"${c.name}"`).join(", ")}) values (${use.map(() => "?").join(", ")})` : `insert into "${name}" default values`;
        sqlite.prepare(sql).run(...use.map(value));
        inserted++;
      } catch {
        /* contrainte unique ou ligne déjà semée par une migration : on garde ce qui est inséré */
      }
    }
    if (inserted > 0) filled++;
  }
  return filled;
}

try {
  const journal = JSON.parse(readFileSync(path.join(SRC, "meta", "_journal.json"), "utf8"));
  const tagIndex = journal.entries.findIndex((e) => e.tag === "0034_messages_read_at");
  ok("0034 est au journal, juste après 0033, et son fichier existe", tagIndex === 34 && journal.entries[33].tag === "0033_upload_purpose" && readdirSync(SRC).includes("0034_messages_read_at.sql"));
  const sqlText = readFileSync(path.join(SRC, "0034_messages_read_at.sql"), "utf8");
  ok("0034 est additive (aucun DROP, RENAME, DELETE, recréation de table)", !/\b(DROP|RENAME|DELETE|CREATE\s+TABLE|INSERT)\b/i.test(sqlText.replace(/--[^\n]*/g, "")), sqlText);

  // Dossier de migrations « d'avant » : mêmes fichiers, journal coupé avant 0034.
  const before = path.join(TMP, "avant");
  mkdirSync(path.join(before, "meta"), { recursive: true });
  for (const e of journal.entries.slice(0, tagIndex)) copyFileSync(path.join(SRC, `${e.tag}.sql`), path.join(before, `${e.tag}.sql`));
  writeFileSync(path.join(before, "meta", "_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.slice(0, tagIndex) }));

  /** Une base au schéma d'avant, avec ses lignes ; `seen` = valeur brute du repère `messagesSeen` (undefined : absent). */
  const scenario = (name, seen) => {
    const file = path.join(TMP, `${name}.db`);
    const sqlite = new Database(file);
    sqlite.pragma("journal_mode = WAL");
    migrate(drizzle(sqlite), { migrationsFolder: before });
    ok(`${name} : schéma d'avant sans read_at`, !sqlite.prepare("pragma table_info(messages)").all().some((c) => c.name === "read_at"));
    sqlite.pragma("foreign_keys = OFF"); // lignes de remplissage sans lien entre tables : seul compte leur contenu avant / après
    const filled = fillAllTables(sqlite);
    const page = sqlite.prepare("select id from pages limit 1").get();
    const insert = sqlite.prepare("insert into messages (id, page_id, block_id, subject, fields, reply_to, ip_hash, created_at) values (?, ?, ?, ?, ?, ?, ?, ?)");
    const rows = [
      [1, page?.id ?? null, 4, "Question sur une commande", JSON.stringify([{ label: "Ton nom", value: "Alice" }, { label: "Ton message", value: "Bonjour !" }]), "alice@example.org", "h1", 1_700_000_000],
      [2, null, null, "Sans réponse possible", "[]", null, "h2", 0], // nuls, date minimale
      [3, null, 9, "Éàü 😀 « guillemets » ' \" ;--", JSON.stringify([{ label: "Ton message", value: "ligne 1\nligne 2 ; DROP TABLE messages; --" }]), "a@b.fr", "h3", 4_102_444_800], // texte étranger, année 2100
      [7, null, null, "Après un trou de numérotation", JSON.stringify([{ label: "Ton message", value: "x".repeat(5000) }]), null, "h7", 1_790_000_000],
      [8, null, null, "Dernier", "[]", "z@example.org", "h8", 1_790_000_100],
    ];
    for (const r of rows) insert.run(...r);
    if (seen !== undefined) sqlite.prepare("insert into settings (key, value) values ('messagesSeen', ?)").run(seen);
    sqlite.prepare("insert into settings (key, value) values ('autre', '{\"a\":null}')").run();

    const tables = sqlite.prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name <> '__drizzle_migrations'").all().map((t) => t.name);
    const dump = (tableNames, cols) =>
      Object.fromEntries(
        tableNames.map((t) => {
          const list = cols?.[t] ?? "*";
          return [t, sqlite.prepare(`select ${list} from "${t}" order by rowid`).all()];
        }),
      );
    const snapshot = dump(tables);
    const migrationsBefore = sqlite.prepare("select count(*) n from __drizzle_migrations").get().n;

    migrate(drizzle(sqlite), { migrationsFolder: SRC });

    const messageCols = sqlite.prepare("pragma table_info(messages)").all();
    const readAt = messageCols.find((c) => c.name === "read_at");
    ok(`${name} : colonne read_at ajoutée, entier nullable sans défaut`, !!readAt && readAt.type.toLowerCase() === "integer" && readAt.notnull === 0 && readAt.dflt_value === null, JSON.stringify(readAt));
    ok(`${name} : une migration de plus au journal`, sqlite.prepare("select count(*) n from __drizzle_migrations").get().n === migrationsBefore + 1);

    // Toutes les colonnes d'avant, toutes les tables : identiques.
    const oldCols = Object.fromEntries(Object.keys(snapshot).map((t) => [t, Object.keys(snapshot[t][0] ?? {})]));
    const after = dump(tables, Object.fromEntries(Object.entries(oldCols).map(([t, c]) => [t, c.length ? c.map((x) => `"${x}"`).join(", ") : "*"])));
    for (const t of tables) ok(`${name} : table ${t} intacte (${snapshot[t].length} ligne(s))`, JSON.stringify(after[t]) === JSON.stringify(snapshot[t]));
    ok(`${name} : 5 messages conservés, ${tables.length} tables`, sqlite.prepare("select count(*) n from messages").get().n === rows.length && tables.length > 10);
    const empty = tables.filter((t) => t !== "messages" && snapshot[t].length === 0);
    ok(`${name} : aucune table vide avant la migration (contrôles « intacte » non triviaux)`, empty.length === 0, empty.join(", "));
    ok(`${name} : le remplissage a touché ${filled} tables`, filled === tables.length - 1, `${filled}/${tables.length}`);
    ok(`${name} : le repère messagesSeen est conservé tel quel`, sqlite.prepare("select value from settings where key = 'messagesSeen'").get()?.value === seen);

    const reads = Object.fromEntries(sqlite.prepare("select id, read_at from messages").all().map((r) => [r.id, r.read_at]));
    const second = () => {
      migrate(drizzle(sqlite), { migrationsFolder: SRC });
      return JSON.stringify(sqlite.prepare("select * from messages order by id").all());
    };
    const firstDump = JSON.stringify(sqlite.prepare("select * from messages order by id").all());
    ok(`${name} : second passage du migrateur : 0034 n'est pas rejouée (journal et lignes de messages inchangés)`, second() === firstDump && sqlite.prepare("select count(*) n from __drizzle_migrations").get().n === migrationsBefore + 1);
    sqlite.close();
    return reads;
  };

  const isRead = (v) => typeof v === "number" && v > 1_700_000_000;
  let r = scenario("repere-3", "3");
  ok("repère 3 : messages 1, 2, 3 lus ; 7 et 8 non lus", [1, 2, 3].every((i) => isRead(r[i])) && r[7] === null && r[8] === null, JSON.stringify(r));
  r = scenario("repere-trou", "5");
  ok("repère 5 (numéro sans message) : 1, 2, 3 lus ; 7 et 8 non lus", [1, 2, 3].every((i) => isRead(r[i])) && r[7] === null && r[8] === null, JSON.stringify(r));
  r = scenario("repere-au-dela", "100");
  ok("repère 100 (au-delà du dernier) : tous lus", [1, 2, 3, 7, 8].every((i) => isRead(r[i])), JSON.stringify(r));
  r = scenario("repere-absent", undefined);
  ok("repère absent : aucun message lu", Object.values(r).every((v) => v === null), JSON.stringify(r));
  r = scenario("repere-zero", "0");
  ok("repère 0 : aucun message lu", Object.values(r).every((v) => v === null), JSON.stringify(r));
  r = scenario("repere-illisible", '"abc"');
  ok("repère illisible (texte) : aucun message lu, aucune erreur", Object.values(r).every((v) => v === null), JSON.stringify(r));
  r = scenario("repere-nul", "null");
  ok("repère null : aucun message lu", Object.values(r).every((v) => v === null), JSON.stringify(r));
} finally {
  rmSync(TMP, { recursive: true, force: true });
}

if (failures) {
  console.error(`test-migration-messages : ${failures} échec(s) sur ${count}`);
  process.exit(1);
}
console.log(`test-migration-messages : OK (${count} contrôles)`);
