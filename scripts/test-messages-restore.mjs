#!/usr/bin/env node
/**
 * Annulation de la suppression d'un message (décision A3, src/lib/messages-restore.ts), sans serveur HTTP :
 * suppression puis rétablissement (ligne identique), double rétablissement, page supprimée entre-temps, jeton modifié (1 octet),
 * jeton expiré ou venu du futur, jeton signé avec un autre secret, id forgé, entrées absurdes.
 * Usage : node --import tsx scripts/test-messages-restore.mjs   (inclus dans npm test)
 */
import { createHmac } from "node:crypto";
import path from "node:path";

import Database from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { eq } from "drizzle-orm";

process.env.BETTER_AUTH_SECRET = "secret-de-test-messages-restore-0123456789";

const schema = await import("../src/lib/db/schema.ts");
const { checkRestoreToken, issueRestoreToken, reinsertMessage, RESTORE_WINDOW_MS } = await import("../src/lib/messages-restore.ts");

let failures = 0;
let count = 0;
const ok = (label, pass, detail = "") => {
  count++;
  if (!pass) failures++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${label}${!pass && detail ? ` — ${detail}` : ""}`);
};

const sqlite = new Database(":memory:");
sqlite.pragma("foreign_keys = ON");
const db = drizzle(sqlite, { schema });
migrate(db, { migrationsFolder: path.join(new URL("..", import.meta.url).pathname, "drizzle") });

const raw = (id) => sqlite.prepare("select * from messages where id = ?").get(id);
const pageId = db.insert(schema.pages).values({ slug: { fr: "contact", en: "contact" }, title: { fr: "Contact", en: "Contact" } }).returning({ id: schema.pages.id }).get().id;
const insert = (o) =>
  sqlite
    .prepare("insert into messages (page_id, block_id, subject, fields, reply_to, ip_hash, created_at, read_at) values (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(o.page ?? null, o.block ?? null, o.subject, o.fields ?? "[]", o.replyTo ?? null, o.ip ?? "h", o.createdAt ?? 1_700_000_000, o.readAt ?? null).lastInsertRowid;
const del = (id) => {
  const row = db.select().from(schema.messages).where(eq(schema.messages.id, id)).get();
  db.delete(schema.messages).where(eq(schema.messages.id, id)).run();
  return row;
};
const NOW = 1_800_000_000_000;

// 1. suppression puis rétablissement : ligne identique (valeurs nulles, limites, texte étranger, date de lecture)
for (const [name, o] of [
  ["complet", { page: pageId, block: 7, subject: "Éàü 😀 « guillemets » ' \" ;--", fields: JSON.stringify([{ label: "Ton message", value: "a\nb ; DROP TABLE messages;" }]), replyTo: "a@b.fr", ip: "ip1", createdAt: 1_790_000_000, readAt: 1_790_000_500 }],
  ["valeurs nulles", { subject: "Sans rien", createdAt: 0 }],
  ["date très lointaine", { subject: "2100", createdAt: 4_102_444_800 }],
]) {
  const id = Number(insert(o));
  const before = raw(id);
  const token = issueRestoreToken(del(id), NOW);
  ok(`${name} : supprimé`, raw(id) === undefined);
  const check = checkRestoreToken(token, NOW + 1000);
  ok(`${name} : jeton valide`, check.ok);
  ok(`${name} : une ligne réinsérée`, check.ok && reinsertMessage(db, check.row) === 1);
  ok(`${name} : ligne identique (même id, mêmes colonnes)`, JSON.stringify(raw(id)) === JSON.stringify(before), JSON.stringify([before, raw(id)]));
  // 2. double rétablissement
  ok(`${name} : seconde annulation avec le même jeton : rien n'est inséré`, check.ok && reinsertMessage(db, check.row) === 0 && sqlite.prepare("select count(*) n from messages where id = ?").get(id).n === 1);
}

// 3. page supprimée entre-temps : page_id vide, le reste identique
{
  const id = Number(insert({ page: pageId, subject: "Page disparue", ip: "ip2", createdAt: 1_791_000_000 }));
  const before = raw(id);
  const token = issueRestoreToken(del(id), NOW);
  sqlite.prepare("delete from pages where id = ?").run(pageId);
  const check = checkRestoreToken(token, NOW + 5000);
  ok("page supprimée : rétablissement accepté", check.ok && reinsertMessage(db, check.row) === 1);
  ok("page supprimée : page_id vide, le reste identique", raw(id).page_id === null && JSON.stringify({ ...raw(id), page_id: before.page_id }) === JSON.stringify(before));
}

// 4. jeton modifié d'un octet (corps, signature), tronqué, rallongé
{
  const id = Number(insert({ subject: "Jeton", createdAt: 1_791_000_000 }));
  const token = issueRestoreToken(del(id), NOW);
  const [body, sig] = token.split(".");
  const flip = (s, i) => s.slice(0, i) + (s[i] === "A" ? "B" : "A") + s.slice(i + 1);
  ok("jeton intact accepté", checkRestoreToken(token, NOW + 1).ok);
  ok("1 octet changé dans le corps : refusé", checkRestoreToken(`${flip(body, 10)}.${sig}`, NOW + 1).ok === false);
  ok("1 octet changé dans la signature : refusé", checkRestoreToken(`${body}.${flip(sig, 5)}`, NOW + 1).ok === false);
  ok("dernier caractère du corps changé : refusé", checkRestoreToken(`${flip(body, body.length - 1)}.${sig}`, NOW + 1).ok === false);
  ok("signature tronquée ou absente : refusé", checkRestoreToken(`${body}.${sig.slice(1)}`, NOW + 1).ok === false && checkRestoreToken(body, NOW + 1).ok === false);
  ok("jeton rallongé : refusé", checkRestoreToken(`${token}A`, NOW + 1).ok === false && checkRestoreToken(`${token}.x`, NOW + 1).ok === false);

  // 5. expiré / futur
  ok("à 5 minutes pile : accepté", checkRestoreToken(token, NOW + RESTORE_WINDOW_MS).ok);
  const late = checkRestoreToken(token, NOW + RESTORE_WINDOW_MS + 1);
  ok("après 5 minutes : refusé (expiré)", !late.ok && late.reason === "expired");
  const future = checkRestoreToken(token, NOW - 61_000);
  ok("daté du futur (horloge) : refusé", !future.ok);

  // 6. forgeries : signature d'un autre secret, corps remplacé, id forgé
  const forge = (payload, secretLabelKey) => {
    const b = Buffer.from(JSON.stringify(payload)).toString("base64url");
    return `${b}.${createHmac("sha256", secretLabelKey).update(b).digest("base64url")}`;
  };
  const evil = { v: 1, at: NOW, m: { id: Number.MAX_SAFE_INTEGER, pageId: null, blockId: null, subject: "Faux", fields: "[]", replyTo: null, ipHash: "x", createdAt: NOW, readAt: null } };
  ok("id forgé signé avec une clé quelconque : refusé", checkRestoreToken(forge(evil, "pas-la-bonne-cle"), NOW + 1).ok === false);
  ok("id forgé avec la signature d'un vrai jeton : refusé", checkRestoreToken(`${Buffer.from(JSON.stringify(evil)).toString("base64url")}.${sig}`, NOW + 1).ok === false);
  ok("id forgé sans signature : refusé", checkRestoreToken(Buffer.from(JSON.stringify(evil)).toString("base64url"), NOW + 1).ok === false);
  const otherSecret = (() => {
    const before = process.env.BETTER_AUTH_SECRET;
    process.env.BETTER_AUTH_SECRET = "un-autre-secret-0123456789-abcdefghijkl";
    const t = issueRestoreToken({ ...evil.m, createdAt: new Date(NOW), readAt: null, id: 5 }, NOW);
    process.env.BETTER_AUTH_SECRET = before;
    return t;
  })();
  ok("jeton émis avec un autre secret : refusé", checkRestoreToken(otherSecret, NOW + 1).ok === false);
  ok("le jeton n'est pas valable comme jeton de contact (étiquette dédiée)", !checkRestoreToken(forge(evil, "contact-token"), NOW + 1).ok);
}

// 7. entrées absurdes
for (const v of [undefined, null, 5, {}, [], "", ".", "..", "a.b", "é.é", "x".repeat(500_000)]) ok(`entrée absurde refusée (${typeof v}${typeof v === "string" ? ` ${v.length}` : ""})`, checkRestoreToken(v, NOW).ok === false);

// 8. la séquence d'ids n'a pas été touchée par les rétablissements
{
  const seq = sqlite.prepare("select seq from sqlite_sequence where name = 'messages'").get().seq;
  ok("sqlite_sequence reste au dernier id réellement inséré (5 messages créés) (aucun id forgé n'a été inséré)", seq === 5, String(seq));
}

if (failures) {
  console.error(`test-messages-restore : ${failures} échec(s) sur ${count}`);
  process.exit(1);
}
console.log(`test-messages-restore : OK (${count} contrôles)`);
