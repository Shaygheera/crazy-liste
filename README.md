# Crazy Liste

Application personnelle pour rechercher et suivre films, séries et anime avec TMDB.
Tout tient dans un seul fichier : **`crazy-liste.html`** (styles et JavaScript inclus, aucune compilation, aucune police externe : la police Geist, sous licence SIL OFL, est intégrée au fichier).

## Ouvrir l'application

**En ligne (recommandé)** : https://shaygheera.github.io/crazy-liste/ — fonctionne sur ordinateur et téléphone, avec la synchronisation.

**En local** : double-clique sur `crazy-liste.html` (Chrome ou Edge recommandés). Internet est nécessaire pour les données TMDB et les affiches. Ta bibliothèque, elle, reste disponible hors ligne.

Raccourci : la touche **/** place le curseur dans la recherche.

## Configurer TMDB

- Le code ne contient aucune clé TMDB (le dépôt est public). Colle ta clé une fois dans Réglages : connecté avec Google, tes autres appareils la reçoivent automatiquement.
- Pour utiliser ta propre clé : **Réglages › Connexion TMDB**, colle une clé API v3 (32 caractères) ou un jeton d'accès v4, puis **Tester et enregistrer**. La clé n'est enregistrée que si TMDB l'accepte.
- Une clé placée dans une page web n'est jamais secrète : elle reste lisible dans le fichier et dans le navigateur.

### Relais TMDB (clé cachée, connexion Google suffisante)

Avec le relais, personne n'a de clé à fournir : il suffit de se connecter avec Google. Le relais est un petit serveur Cloudflare Workers (offre gratuite, dossier `relay/`) qui garde la clé TMDB en secret. Le site lui envoie le ticket de connexion Google de la personne (jeton d'identité Firebase). Le relais vérifie sa signature, le projet et l'expiration, puis interroge TMDB avec sa clé. Sans ticket valide, il refuse (401), et il ne laisse passer que les parties de TMDB utilisées par l'appli, en lecture seule.

- Mise en place (une fois, depuis `relay/`) : `npx wrangler login`, `npx wrangler deploy`, puis `npx wrangler secret put TMDB_KEY` (la clé se colle dans le terminal, elle n'est jamais dans le code).
- Ensuite, l'adresse du relais va dans `relais.json` (`{ "url": "https://…workers.dev" }`) : la publication l'insère dans le site. Sans ce fichier, le site fonctionne comme avant (chacun colle sa clé).
- Pour réserver le relais à certains comptes : `ALLOWED_EMAILS` dans `relay/wrangler.toml` (adresses séparées par des virgules), puis `npx wrangler deploy`.
- Une clé personnelle collée dans Réglages reste prioritaire : elle est utilisée directement, sans le relais.

## Version Jeux

Un bouton en haut à droite bascule entre **Films & séries** et **Jeux**. Les deux univers ont le même design, le même menu (avec leurs propres pages) et la même synchronisation ; chaque univers a ses propres listes. Au lancement, le site rouvre le dernier univers utilisé.

- **Données** : [IGDB](https://www.igdb.com) (Twitch), interrogé **par le relais** : IGDB refuse les appels directs depuis un navigateur. Le relais garde les codes Twitch, obtient et renouvelle seul le jeton d'accès (`POST /igdb/<partie>`, parties de lecture autorisées seulement, 4 requêtes par seconde au plus côté site). La version Jeux demande donc d'être connecté avec Google sur la version en ligne.
- **Résumé en français** : description de la boutique **Steam** (par le relais, `GET /steam/appdetails`), sinon début de l'article **Wikipédia** en français (relié par le numéro IGDB dans Wikidata, propriété P5794), sinon texte anglais d'IGDB avec un bouton « Traduire en français » (traduction intégrée au navigateur, Chrome et Edge).
- **Accueil** : sorties récentes, jeux les plus attendus, mieux notés de l'année, incontournables, pépites indépendantes.
- **Recherche et découverte** : par titre ou sans titre, filtres plateforme, genre, années, note IGDB minimale, tri ; DLC et extensions sur demande. Filtres gardés dans l'adresse (`#jeux/recherche?platform=130&genre=12`).
- **Fiche** : jaquette, illustrations et captures (visionneuse), vidéos, notes (globale, presse, joueurs), studios et éditeurs, thèmes, modes, vue, prise en charge du français, classification d'âge, durée de jeu estimée (histoire, avec les à-côtés, 100 %), sorties par plateforme, boutiques (Steam, GOG, Epic, PlayStation, Xbox, Nintendo…), extensions et DLC, remakes, autres jeux de la série, jeux similaires, liens.
- **Suivi** : À jouer / En cours / Terminé / Abandonné, ma plateforme, mon temps de jeu (avec la part de l'histoire principale déjà faite), ma note sur 10, Favori et Watchlist. Comme pour les films et séries, un jeu commencé, terminé ou abandonné quitte la watchlist (annulable).
- **Mes jeux** : Bibliothèque, Favoris, Watchlist (filtres par statut, plateforme, ma plateforme, genre, années, note, tri), En cours, À venir (sorties des jeux de ta liste), Statistiques (terminés, abandonnés, heures, note moyenne, plateformes, genres, jeux terminés par mois).
- **Adresses** : `#jeux`, `#jeux/recherche`, `#jeux/liste`, `#jeux/favoris`, `#jeux/watchlist`, `#jeux/en-cours`, `#jeux/a-venir`, `#jeux/stats`, `#detail/game/123`.

### Mettre en place IGDB (une fois)

1. Sur https://dev.twitch.tv/console (validation en deux étapes activée sur le compte Twitch) : **Enregistrer une application**, adresse de redirection `https://shaygheera.github.io/crazy-liste/`, catégorie « Application Integration », client **Confidentiel**. Noter le **Client ID** et générer le **Client Secret**.
2. Dans Cloudflare, Worker du relais › Paramètres › Variables et secrets : ajouter les secrets `IGDB_CLIENT_ID` et `IGDB_CLIENT_SECRET`.
3. Mise à jour automatique du relais : `.github/workflows/relais.yml` le teste puis le déploie à chaque envoi sur `main` qui modifie `relay/`, si les secrets GitHub `CLOUDFLARE_API_TOKEN` (jeton Cloudflare « Modifier Cloudflare Workers ») et `CLOUDFLARE_ACCOUNT_ID` existent.

## Synchroniser PC et téléphone

La version publiée en ligne (GitHub Pages) peut synchroniser ta liste entre tes appareils.

- **Connexion** : Réglages › Synchronisation › **Se connecter avec Google**, avec le même compte sur chaque appareil. Ta liste et ta clé TMDB arrivent automatiquement, et chaque changement apparaît sur les autres appareils en quelques secondes, sans recharger la page.
- **Stockage** : ta liste est enregistrée dans ton projet Firebase (formule gratuite Spark, sans carte bancaire). Les règles d'accès (`firestore.rules`) réservent la lecture et l'écriture à ton compte. Chaque appareil garde aussi sa copie et fonctionne hors connexion. Les changements faits sans Internet partent au retour de la connexion.
- **Conflits** : si un même contenu est modifié sur deux appareils, la modification la plus récente l'emporte. Deux contenus différents ne se gênent jamais.
- **Se déconnecter** garde la liste sur l'appareil. **Effacer mes données**, lorsque tu es connecté, efface la liste sur tous tes appareils (une copie de secours reste dans le navigateur).
- Le fichier `crazy-liste.html` ouvert par double-clic ne se synchronise pas : la connexion Google exige une adresse web.

### Publication automatique

Chaque envoi sur la branche `main` du dépôt GitHub lance `.github/workflows/publier.yml` : tous les tests dans Chrome, puis, seulement s'ils passent, la construction de la version publique et sa mise en ligne sur GitHub Pages. On peut donc modifier l'application depuis une session Claude Code dans le cloud (claude.ai/code), ordinateur éteint.

### Préparer la version en ligne à la main

1. Mets la configuration web de ton projet Firebase dans `firebase-config.json`. Ces valeurs identifient le projet et ne sont pas secrètes.
2. Lance `npm run build:public -- firebase-config.json`. Le résultat, `public/index.html`, ne contient pas la clé TMDB intégrée et demande aux moteurs de recherche de ne pas le référencer.
3. Publie le dossier `public/` sur GitHub Pages, puis ajoute l'adresse `<pseudo>.github.io` dans Firebase › Authentication › Paramètres › Domaines autorisés.

## Tes anciennes données

- Au premier lancement, si le navigateur contient une sauvegarde d'une ancienne version (`cinelog-data`, `cinelog-ultra-data` ou `cinevault-watch`), elle est reprise automatiquement. Les anciennes clés ne sont jamais modifiées, et une copie de secours est créée (`crazy-liste-backup-legacy`).
- Seuls les vrais suivis sont repris : statuts de films, statuts explicites d'épisodes, favoris et watchlist. Les contenus que l'ancienne version ajoutait au simple affichage ne le sont pas. Le statut d'une ancienne saison n'est jamais recopié sur ses épisodes.
- Une série marquée « Vu » sans le détail de ses épisodes n'est pas cochée automatiquement. Sa fiche propose de le faire en un clic.
- Autre navigateur, ou export JSON d'une ancienne version : **Réglages › Importer un fichier JSON…**.

## Fonctionnalités

- **Accueil** : tendances, films populaires, séries/anime populaires, anime populaires, films les mieux notés, films à venir. Chaque section se charge (et peut se relancer) indépendamment.
- **Cartes** : affiche, titre, année, type, note colorée, statut personnel, synopsis, et uniquement les boutons Favori et Watchlist. Un clic sur la carte ouvre la fiche.
- **Déjà vu en un clic** : petit bouton ✓ en haut à droite de chaque affiche (film : vu / pas vu ; série ou anime : tous les épisodes sortis marqués vus). Mettre en favori un film ou une série encore « À voir » le marque aussi « Vu » (bouton « Annuler » dans le message) ; un titre déjà commencé garde sa progression.
- **Watchlist** : un film marqué vu, une série ou un anime commencé quitte automatiquement la watchlist (bouton « Annuler » dans le message). Remis en watchlist à la main ensuite (pour revoir un film), il y reste.
- **Recherche et découverte** : par titre (saisie temporisée, Entrée, réponses obsolètes ignorées), ou sans titre pour explorer tout TMDB. Filtres : Tout / Films / Séries / Anime ; statut pour les séries et anime (terminés, en cours de diffusion = un épisode dans les 14 jours, saison annoncée dans moins de 6 mois, saison annoncée dans plus de 6 mois ou sans date, pas terminés) ; années ; genre (aussi en « Tout » : chaque genre est traduit vers son équivalent série, certains n'existent que pour les films) ; note TMDB minimale ; durée des films (moins de 1 h 20, 1 h 30, 1 h 45, 2 h, 2 h 30, ou plus de 2 h 30 ; aussi dans Watchlist, Favoris et Bibliothèque) ; tri par popularité, note, plus récents ou plus anciens. Les filtres restent dans l'adresse (rechargement, partage). Avec un titre, TMDB n'accepte pas ces filtres : ils sont appliqués aux résultats reçus, page par page. Le tri « Mieux notés » écarte les titres avec trop peu de votes. Les saisons annoncées ne sont pas filtrables par TMDB : l'application vérifie la fiche de chaque série reçue et indique combien ont été écartées.
- **Fiche** : en haut, le titre, une ligne d'infos (titre original, type, saisons et épisodes, durée, date) et les boutons Bande-annonce, Favori et Watchlist ; puis la note, les genres en tags et ton suivi. Une carte sur toute la largeur résume la **diffusion** d'une série (prochain épisode et date, épisodes diffusés sur le total de la saison, dernier épisode diffusé, dernier épisode prévu et sa date, statut TMDB : « En cours de diffusion » si un épisode sort dans les 14 jours, « Suite annoncée · reprise le … » si le prochain est plus lointain, « Pas terminée selon TMDB · aucun épisode annoncé » sinon) ou la **sortie et la saga** d'un film (date, disponibilité, film précédent et suivant de la collection). Sous l'affiche : ton suivi, la note et les genres. Sous la carte, une ligne **où regarder en France** (abonnement, gratuit, location, achat, d'après JustWatch via TMDB), où les variantes d'un même service (« … with Ads », « … Amazon Channel ») sont regroupées avec le service principal. Pour une série, la carte indique aussi la **suite** : celle d'AniList pour un anime (Naruto → Naruto Shippūden → Boruto), sinon le « suivi par » de Wikidata, retenu seulement si le titre continue (Dexter → Dexter: New Blood ; pas Loki → What If…?, simple ordre de sortie de l'univers Marvel) ; une suite connue d'AniList mais absente de TMDB s'affiche « Suite annoncée », sans lien. Plus de « suite probable » devinée. Sous l'affiche, un bouton « Licence » (nombre de séries, films et OVA) ouvre un panneau sous la fiche : une ligne par série, dans l'ordre, avec ta progression et ses films (sous la série que donne AniList, sinon sous la seule série dont le film reprend le nom, sinon dans « Autres films »), puis la suite annoncée. Les OVA et spéciaux sont indiqués (« OVA », « Spécial ») ; ceux sans fiche TMDB renvoient vers AniList. Le bouton existe aussi sur la fiche d'un film. Quand la fiche fait partie d'une saga plus petite que sa licence (Iron Man dans l'univers Marvel : collection TMDB du film, sinon plus petit groupe Wikidata), deux boutons s'affichent sous l'affiche : **Saga** (par exemple les 3 Iron Man) et **Licence** (tout l'univers Marvel) ; chacun ouvre une fenêtre (popup) sur son contenu, avec un bouton pour passer de l'un à l'autre ; Échap ou ✕ la referme. Si la licence est répertoriée dans le menu Licences (MCU, DC, Star Wars, MonsterVerse), la fenêtre l'affiche comme dans ce menu : frise par phase, progression et prochain titre à voir, avec un lien vers la page complète (ordre de l'histoire, filtres). **Une licence ne vient que de liens exacts, jamais du titre** (les traductions créent de faux amis, comme « Le Labyrinthe ») : collections TMDB ; Wikidata : série (P179), franchise (P8345), œuvre d'origine (P144, seulement une série de mangas, light novels, BD, romans ou jeux), univers (P1434, en secours seulement, et seulement entre œuvres de la même chaîne, du même studio ou du même créateur : Game of Thrones ↔ House of the Dragon, mais pas deux adaptations indépendantes de Sherlock Holmes), suivant / précédent ; les groupes sont triés d'après leur nature : ni les listes (« films Pixar », « 100 meilleurs films de la BBC »), ni les catalogues de studio (Ghibli, Disney : reconnus à leur nature, à « feature films » ou au nom d'une société de production du film), ni les canons, contes, romans seuls ou personnages ; et par taille (une franchise de plus de 120 œuvres, une série de plus de 30 films : écartées entières). Pour les anime, le graphe AniList (suites, préquelles, versions alternatives comme Fullmetal Alchemist ↔ Brotherhood, histoires parallèles, dérivés, résumés officiels comme les films « One Piece : Episode of… » ; jamais les crossovers ni les adaptations) relie les titres aux noms différents ; un anime de la franchise Wikidata absent de ce graphe, ou une œuvre adaptée de plusieurs séries (« Isekai Quartet »), est un crossover et n’est pas repris ; chaque œuvre est retrouvée sur TMDB par numéros : Wikidata (numéro AniList), ARM (arm.haglund.dev, gratuit : numéro TMDB et saison ; un film rangé en « saison 0 » est retrouvé par son numéro IMDb), et la fiche trouvée doit dater de la même époque, sinon simple lien AniList. Si l'œuvre n'a pas de numéro AniList dans Wikidata, ARM la retrouve par le numéro IMDb ou TMDB de la fiche (un film et une série peuvent avoir le même numéro TMDB : le type tranche) ; en dernier recours, recherche AniList retenue seulement si le titre original et l'année correspondent exactement. Sans lien fiable, pas de bouton Licence. La licence est calculée une fois depuis la série racine, puis gardée 3 jours dans le navigateur : chaque fiche de la licence affiche le même contenu, immédiatement ; une licence incomplète (AniList, ARM ou Wikidata injoignable) n'est pas gardée. Pendant le premier calcul, le bouton indique « Recherche des séries, films et OVA… » ; un refus d'AniList (trop de requêtes) est retenté. Au-dessus des saisons, une section « Films liés » liste les films rattachés à la série, sans avis « histoire / hors histoire », avec pour chacun un bouton « Quand le regarder ? » qui lance une recherche Google. Wikidata, ARM et AniList ne reçoivent que des numéros (TMDB, IMDb, Wikidata, AniList), et AniList le titre original en dernier recours. Ensuite le résumé et ta progression côte à côte, les images, les saisons et épisodes, et « Dans le même esprit » (recommandations TMDB).
- **Disponibilité** : sur les miniatures, une étiquette indique si un film est « À venir » (avec sa date), « Au cinéma » (pas encore sorti en vidéo) ou « Disponible » (sorti en vidéo à la demande, streaming, DVD/Blu-ray ou TV en France ou aux États-Unis, d'après TMDB ; ou sorti depuis plus de 9 mois). Une case « Seulement les titres disponibles » (accueil, recherche, sagas) masque le reste. Les séries et anime ont aussi leur étiquette : « À venir » avant le premier épisode, sinon « Disponible ». Pendant la vérification d'un film récent : « Vérification… » ; si TMDB ne répond pas : « Sorti ».
- **Licences** (menu, anciennement « Sagas ») : MCU (phases 1 à 6, Saga de l'Infini et du Multivers, Marvel Television en option), DC (DCEU puis DCU), Star Wars et MonsterVerse, en frise « serpent » (en colonne sur téléphone). Ordre de sortie ou ordre de l'histoire, filtre Films / Séries, progression, prochain titre à voir, titres à venir. Phases et ordre de l'histoire sont définis dans le code (TMDB ne les fournit pas) ; titres, dates et affiches viennent de TMDB.
- **Images** : sur la fiche, jusqu'à 10 visuels officiels du titre (pas d'images d'épisodes, pour éviter les spoilers ; sans texte en priorité), en vignettes défilantes. Un clic ouvre la visionneuse plein écran (flèches, clavier ← →, balayage sur téléphone, Échap). Un clic sur l'affiche l'affiche en grand.
- **Bande-annonce** : bouton sur la fiche quand TMDB en propose une (VF en priorité, sinon VO signalée), lue dans un lecteur YouTube intégré qui s'arrête à la fermeture. Depuis le fichier local, YouTube refuse la lecture intégrée : utilise le lien « Ouvrir sur YouTube » ou la version en ligne.
- **Design** (refonte « 01c ») : thème sombre ardoise ou clair, arrondis modérés, police Geist. Le menu de gauche regroupe la navigation (Découvrir, Mon suivi), Mes statistiques et Reprendre ; la fiche occupe le reste de la largeur. Sur téléphone, la navigation passe dans la barre du bas et les statistiques et Reprendre sous le contenu. Boutons Favori / Watchlist : icône suivie d'un « + » avant l'ajout (« Favori », « Watchlist »), icône pleine ensuite (« En favori », « En watchlist »). Boutons de 40 px à la souris et 44 px au doigt, statuts toujours écrits avec une icône, contraste du texte vérifié (`maquettes/outils/audit-site.mjs`).
- **Épisodes** : une ligne compacte par épisode (numéro, titre, date, note TMDB, statut), sur plusieurs colonnes. Le bouton de statut ouvre un menu À voir / En cours / Vu / Vu jusqu'ici (Échap ou un clic ailleurs le referme). Un clic sur l'épisode le déplie sur place : image, date, durée, note et résumé TMDB, avec les boutons de statut. Le prochain épisode à voir est signalé. Bascule Liste / Grille (une case numérotée par épisode, gardée dans le navigateur). Au-delà de 60 épisodes en liste (120 en grille), affichage par tranches de 50 (100) avec « Aller au prochain ».
- **Suivi** : boutons À voir / En cours / Vu par épisode et par saison, « Vu jusqu'ici », « Commencer le suivi », « Tout marquer comme vu », « Tout remettre à À voir ». La plupart des actions en masse s'annulent depuis la notification.
- **Reprendre** : les 5 contenus « En cours » modifiés le plus récemment, sur la page Reprendre et dans le menu de gauche (même liste).
- **Bibliothèque / Favoris / Watchlist** : filtres Tous / Vu / En cours / À voir, plus les mêmes filtres que la recherche, appliqués à ta liste : type (Tout, Films, Séries, Anime), diffusion des séries (terminées, en cours de diffusion, saison annoncée…, d'après la fiche TMDB, chargée si besoin), années, genre, note TMDB minimale ; tri par activité, ajout, titre, note, plus récents ou plus anciens. Le type et le tri sont retenus ; les autres filtres restent dans l'adresse (`#watchlist?genre=16&rating=7`).
- **À venir** : prochains épisodes des séries et anime de ta liste (suivis, favoris, watchlist), saisons annoncées et sorties des films pas encore vus, regroupés (aujourd'hui, cette semaine, dans le mois, plus tard, date non annoncée) avec « dans 3 jours », « dans 2 mois »… Les fiches sont relues sur TMDB à chaque visite de la page (bouton Actualiser).
- **Statistiques** : dans le menu de gauche, Vu, En cours, Favoris, Total personnel. Page détaillée (onglet de Ma liste) : temps passé devant l'écran (films vus + épisodes vus × durée d'un épisode ; durées manquantes récupérées sur TMDB), films vus, épisodes vus, séries terminées, genres préférés, titres terminés par mois sur 12 mois. La date de fin est enregistrée au passage à « Vu » ; pour les titres vus avant cette fonctionnalité, c'est la date de dernière activité.
- **Réglages** (sur téléphone : icône en haut à droite) : thème sombre (par défaut) ou clair, clé TMDB, export complet, export favoris + watchlist, import (fusion ou remplacement), effacement avec copie de secours.
- **Navigation** : adresses `#home`, `#search?q=…`, `#resume`, `#library`, `#favorites`, `#watchlist`, `#settings`, `#detail/tv/123`, `#detail/movie/456`. Le rechargement et les boutons précédent/suivant fonctionnent.

## Règles de statut

- Un épisode non renseigné est « À voir ».
- Saison : **Vu** si tous ses épisodes connus sont vus, **À voir** si aucun n'est commencé, sinon **En cours**. Une saison annoncée sans épisode n'est jamais « Vu ».
- Série / anime : **Vu** uniquement si toutes les saisons régulières indiquées par TMDB sont vues. La saison 0 (épisodes spéciaux) est exclue du calcul. Une saison jamais modifiée compte « À voir », et une saison impossible à charger n'est jamais considérée comme vue.
- La numérotation absolue des anime (ex. Naruto saison 2 = épisodes 53 à 104) est respectée.
- La date d'activité (ordre de Reprendre) change seulement sur une action de suivi. Ni l'affichage, ni l'ouverture d'une fiche, ni un favori ou la watchlist ne la modifient.

## Sauvegarde

Clé du navigateur : `crazy-liste-v1`. Les données sont rangées en blocs séparés :

```
{ schemaVersion: 1,
  tracking:   { "tv-1396": { inLibrary, favorite, watchlist, trackingStatus (films), intent (séries),
                             seasons: { "1": { episodes: { "3": "seen" } } }, addedAt, lastActivityAt } },
  metadata:   { "tv-1396": { title, year, posterPath, productionStatus, seasonSummaries: [...] } },
  preferences: { theme, apiKey, filtres de bibliothèque } }
```

Une sauvegarde illisible n'est jamais écrasée sans copie (`crazy-liste-v1-illisible-…`). Un import en mode « Remplacer » conserve l'ancienne liste (`crazy-liste-backup-before-import`).

## Tests

Prérequis : Node.js 18+ et Google Chrome installé.

```
npm install
npm test                      # 156 tests : logique (Node) + scénarios dans Chrome avec TMDB et Firebase simulés
npm run test:core             # logique seule, sans navigateur
TMDB_KEY=ta-clé node tests/live-smoke.mjs   # contrôle contre la vraie API TMDB (Internet requis)
node tests/check-legacy-file.mjs chemin/vers/ancien-export.json   # aperçu d'une migration (lecture seule)
```

Les tests unitaires exécutent les blocs `<script id="crazy-core">` et `<script id="crazy-data">` extraits du HTML livré : c'est bien le code de l'application qui est testé.

## Limites connues

- Testé avec Chrome 157 (bureau, plus mobile et tablette émulés), pas sur Firefox, Safari ni un vrai téléphone.
- Sans connexion Google, les données restent dans le navigateur utilisé : passe par l'export et l'import pour changer d'appareil.
- La synchronisation a été testée avec un Firebase simulé (deux navigateurs, coupure réseau). Le vrai service Firebase sera vérifié une fois ton projet créé.
- Sur iPhone, Safari peut effacer les données d'un site non ouvert pendant 7 jours. Avec la synchronisation, la liste revient à la connexion suivante.
- « Tout marquer comme vu » charge toutes les saisons d'une série, ce qui peut prendre quelques secondes pour les très longs anime.
- « Films à venir » utilise les sorties en France (`region=FR`).
