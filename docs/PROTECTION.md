# Protection des images (lot 140)

Objectif : aucune collecte en masse des images, aucun usage pour entraîner des modèles. **Une capture d'écran reste toujours possible** : on rend la
collecte automatique inutile, on bloque les robots déclarés et on pose l'opposition juridique (réservation des droits de fouille de textes et de
données, article 4 de la directive DSM, L122-5-3 du Code de la propriété intellectuelle). Tout se règle dans **Réglages → Protection des images**.

## Le réglage

Clé `protection` de la table `settings` (JSON, validé par zod : `src/lib/protection/settings.ts`). **Clé absente ou invalide = niveau Renforcé**
(tout activé) : un site sans réglage enregistré est protégé, aucune migration n'est nécessaire. Lecture champ par champ : un champ invalide prend
la valeur du niveau Renforcé, les autres sont gardés.

| Champ | Rôle | Ouvert | Standard | Renforcé |
|---|---|---|---|---|
| `blockAiBots` | robots de collecte : `robots.txt` + 403 serveur | non | oui | oui |
| `noImageSearch` | `X-Robots-Tag: noindex, noimageindex` sur les images et vidéos de `/media/**` (pas les PDF ni les fichiers), `noimageindex` dans la balise robots, `Googlebot-Image` fermé sur `/media/` | non | oui | oui |
| `tdmReservation` | `/.well-known/tdmrep.json`, en-tête et balise `tdm-reservation`, `noai, noimageai` | non | oui | oui |
| `visitorPass` | `/media/**` exige le cookie posé par une page du site | non | non | oui |
| `rateLimit` | images par minute et par IP (0 = aucune) | 0 | 1200 | 600 |
| `maxWidth` | taille maximale servie au public (960, 1600, 2400 : les largeurs réellement produites) | 2400 | 2400 | 1600 |
| `noRightClick` | pas de clic droit / glisser / appui long sur les images du site public | non | non | oui |
| `allowEmbedding` | affichage depuis d'autres sites (hotlink) | oui | non | non |
| `rightsNotice` | « © nom — Tous droits réservés. Fouille de textes et de données interdite. » en pied de page | non | non | oui |

Un réglage qui ne correspond à aucun préréglage s'affiche « Personnalisé ».

Lecture : le proxy et la route `/media` lisent le réglage **à chaque requête** (`readProtection`, `src/lib/protection/store.ts` : cache mémoire sur
`globalThis`, vidé à l'enregistrement, périmé après 10 s par sécurité). Le rendu des pages passe par `getProtection()` (`src/lib/settings.ts`, cache
étiqueté « settings »). L'enregistrement (`saveProtectionAction`) vide le cache mémoire, expire les étiquettes des réglages, des médias et des projets
et invalide toutes les pages (`revalidatePath("/", "layout")`) : l'effet est immédiat.

## Mécanismes

- **Robots de collecte** (`src/lib/protection/bots.ts`, une seule liste). `robots.txt` (`src/app/robots.ts`, `src/lib/protection/robots.ts`) : un groupe
  `Disallow: /` pour toute la liste ; `Googlebot-Image` ne voit pas `/media/`. Les autres robots gardent `/media/` ouvert (les aperçus de liens en ont
  besoin). Le **blocage serveur** est dans `src/proxy.ts` : User-Agent contenant un nom de la liste (sous-chaîne, casse ignorée) → 403 de quelques octets
  sur tout le site public et sur `/media`, jamais sur `/admin`, ni sur `/robots.txt` et `/.well-known/tdmrep.json` (un robot qui ne peut pas lire
  `robots.txt` le traite comme absent). Les noms trop courts ou trop courants (« Spider », « Code », « Devin »…) restent dans `robots.txt` seulement.
  Les robots d'aperçu de liens (facebookexternalhit, Twitterbot, LinkedInBot, Discordbot, WhatsApp, Slackbot, TelegramBot) et les moteurs ordinaires
  ne sont pas dans la liste. **Mise à jour de la liste** : ajouter le nom dans `BLOCKED_AGENTS` ; source de référence : dépôt public « ai.robots.txt ».
- **Pass visiteur** (`src/lib/protection/pass.ts`). Le proxy pose sur les pages (GET/HEAD de tout ce qui n'est ni `/api`, `/media`, `/og`, fichier
  statique) le cookie `media-pass` : `HttpOnly; SameSite=Lax; Path=/media` (+ `Secure` en production), valeur `<tranche>.<HMAC>`. Tranche de 12 h, pass accepté
  pendant sa tranche et la suivante (12 à 24 h), cookie renouvelé quand la tranche change. Clé dérivée de `BETTER_AUTH_SECRET` (HMAC, jamais le secret).
  La route `/media` refuse (403, `no-store`) sans pass valide, sauf session admin (vérifiée en base, seulement quand une règle refuserait), éléments du kit
  de thème, fichiers, PDF et sons (liens de partage `/l/<nom>` : leur propre réglage de téléchargement s'applique). Un navigateur dont les cookies sont bloqués
  n'est pas privé de ses images : une demande que le navigateur annonce lui-même de même origine (`Sec-Fetch-Site: same-origin`, destination image, vidéo ou son ;
  destination vide avec `Range` pour la lecture vidéo) vaut preuve de visite. Un média qui a un lien de partage actif avec téléchargement est servi sans pass ni
  limite de taille : le bouton « Télécharger » donne le fichier pleine taille (`fullImageUrl`, `src/lib/media.ts`). Les liens de partage affichent
  leur image avec le pass posé par leur page. `Cache-Control` des médias : `private, max-age=86400` quand le pass est actif ou qu'une exemption (admin, lien de partage) a servi la demande, sinon `public, max-age=31536000, immutable`.
  Renouvellement côté client (`src/components/ProtectionGuard.tsx`) : une image ou une vidéo du site refusée est rechargée (une fois par échec ; l'essai est rendu après un chargement réussi, donc une seconde expiration est rattrapée) après `GET /api/pass` ; en cas de 429, une seule nouvelle demande part après `Retry-After` (borné à 10 s) ; le pass est
  aussi renouvelé au retour sur un onglet resté caché plus de 6 h.
- **Aperçu de partage** (`src/app/og/[file]/route.ts`). `og:image` et `twitter:image` pointent vers `/og/<média>-<signature>.jpg` : JPEG de 1200 × 630 au
  plus, sans pass ni limite de débit, adresse signée par le site (pas d'énumération). Mémoire de 48 aperçus, 2 fabrications à la fois (503 sinon).
  Les dimensions annoncées sont calculées sans lire le fichier (`src/lib/protection/preview.ts`).
- **Limite de débit** (`src/lib/protection/rate.ts`). Compteur en mémoire par IP (IPv6 réduite à /64), fenêtre glissante d'une minute à deux tranches,
  `/media/**` seulement, 429 + `Retry-After`. Les reprises de lecture par plage (début > 0) ne comptent pas. La purge ne parcourt la table qu'une fois par fenêtre ; plafond dur de 50 000 adresses. Mémoire bornée (purge des entrées périmées, 50 000 adresses au plus). IP : `X-Forwarded-For` selon
  `AUTH_TRUSTED_PROXY_HOPS`, comme le reste du site ; **sans adresse connue (accès direct), aucune limite** (un compteur commun bloquerait des humains).
  La session admin n'est jamais limitée. Calibrage : la page la plus chargée du jeu de test fait moins de 25 requêtes `/media` ; la limite par défaut (600) laisse
  une marge de plus de dix fois pour la visionneuse et les srcset.
- **Taille maximale** (`src/lib/protection/media.ts`). Les variantes au-delà de `maxWidth` (côté le plus long : largeur annoncée par la clé du fichier, ou le plus grand côté d'un recadrage ; l'affiche pleine taille d'une vidéo est toujours retirée) disparaissent des
  `srcset`, de la visionneuse et des recadrages, et la route répond 404 au public. Au moins la plus petite variante de chaque format est toujours gardée.
  Les animations (bande d'images) ne sont jamais filtrées. L'admin garde tout.
- **Clic droit** : `ProtectionGuard` (client seulement, rien dans le HTML en cache) annule `contextmenu` et `dragstart` sur `img`, `video`, `canvas`,
  `picture` (et sur une image recouverte, hors liens et champs), et pose `data-protect-media` sur `<html>` ; `src/app/media-frame.css` y met
  `user-select: none`, `-webkit-touch-callout: none`, `-webkit-user-drag: none`. Jamais dans un cadre (toile de l'éditeur, aperçu de thème), ni pour l'artiste
  connectée (cookie indicateur `portfolio-admin`), ni dans l'admin. Clic, clavier et glisser des carrousels (événements pointeur) ne sont pas touchés.
- **Hotlink** : `/media/**` répond 403 pour `Sec-Fetch-Site: cross-site` avec `Sec-Fetch-Dest: image|video`, ou un `Referer` d'un autre hôte que le
  site (`Host`, `X-Forwarded-Host`, `PUBLIC_BASE_URL`). Sans ces en-têtes, le pass visiteur décide.
- **Réservation TDM** : `/.well-known/tdmrep.json` (`[{"location":"/","tdm-reservation":1}]`, 404 si coupée), en-tête `tdm-reservation: 1` sur les
  pages et les médias, `<meta name="tdm-reservation" content="1">`, `noai, noimageai` dans une balise robots à part. Jamais de `noindex` sur les pages.
  `/.well-known/tdmrep.json` est dans `LEGACY_SKIP` du proxy (avant, tout `/.well-known/*` partait en 307 vers une langue).

## Mise en production

- Aucune migration, aucune variable d'environnement nouvelle. `BETTER_AUTH_SECRET` (déjà obligatoire) sert à dériver les clés du pass et des aperçus :
  **le changer invalide les pass en cours (renouvelés à la page suivante) et les adresses `/og/` déjà collées dans des réseaux (les aperçus se refont au prochain partage)**.
- Le reverse proxy doit transmettre `X-Forwarded-For` (limite de débit), `X-Forwarded-Host` ou `Host` (hotlink) et `X-Forwarded-Proto: https` (cookie `Secure`).
  Il ne doit pas mettre en cache public des pages avec `Set-Cookie` (les pages annoncent déjà `max-age=0, must-revalidate`) ni les médias (`private` avec le pass).
- Le niveau Renforcé est celui d'un site **sans réglage enregistré** : à la mise en ligne, le site passe tout de suite en Renforcé ; ouvrir
  Réglages → Protection des images pour le changer.
- Un robot d'aperçu (réseaux, messageries) ne voit jamais `/media` : il lit `/og/…`. Les partages déjà faits gardent leurs anciennes images tant que le
  réseau ne les a pas relues.

## Limites connues

Une capture d'écran, les outils du navigateur, un navigateur piloté par un script qui garde ses cookies, un robot qui ne se déclare pas et un humain
patient restent possibles. La protection réduit la collecte en masse et déclare le refus ; pour protéger le style même si une image est copiée, passer les
images dans Glaze avant l'envoi. La liste des robots est maintenue à la main. `bingbot` n'a pas de robot d'images séparé : l'exclusion des moteurs d'images
passe par `X-Robots-Tag` et la balise robots (respectés par Bing).

## Tests

- `scripts/test-protection140.mjs` (unitaire, dans `npm test`) : réglage, détection des User-Agent, `robots.txt`, signature et expiration du pass, limite de débit,
  filtrage des variantes, hotlink, aperçu.
- `scripts/e2e-protection140.mjs` (suite `protection140` de `scripts/test-all-local.sh`) : parcours complet sur un site réel, administration comprise.
