-- 0034 (lot « Messages ») : état « lu » par message. Migration additive : une colonne nullable (NULL = non lu).
ALTER TABLE `messages` ADD COLUMN `read_at` integer;--> statement-breakpoint
-- Les messages déjà couverts par l'ancien repère global « vu » (réglage `messagesSeen`, un numéro de message en JSON)
-- sont remplis comme lus : aucun ancien message ne réapparaît en non lu. Ne remplit que la NOUVELLE colonne.
UPDATE `messages` SET `read_at` = unixepoch() WHERE `read_at` IS NULL AND `id` <= COALESCE((SELECT CAST(`value` AS INTEGER) FROM `settings` WHERE `key` = 'messagesSeen'), 0);
