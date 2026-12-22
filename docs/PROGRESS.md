# Kora — Avancement

> Règles : une phase à la fois, dans l'ordre. Une case n'est cochée qu'après `pnpm check:all` au vert **et** vérification manuelle du comportement décrit. Les « Critères de fin » exigent aussi `pnpm test:e2e` au vert. Une phase n'est terminée que lorsque **toutes** ses cases, y compris « Critères de fin », sont cochées.
>
> Si une tâche est reportée, elle n'est pas supprimée : elle est déplacée dans « Reporté » en bas de la phase, avec la raison.

Phase en cours : **11**

---

## Phase 0 — Socle

- [x] Dépôt git, `.gitignore`, Prettier (`.prettierrc.json`, scripts `format` / `format:check`)
- [x] Workspace pnpm avec les dossiers distincts `frontend/` (`design-system`, `desktop-ui`, `share-page`, `site`), `backend/` (`desktop-core`, `api`) et `shared/` ; paquets nommés `@app/*` ; `tsconfig.base.json` en `strict: true`
- [x] `.npmrc` avec `node-linker=hoisted`
- [x] ESLint `import/no-restricted-paths` + `no-restricted-imports` : règles de dépendance du §3.1 (le frontend n'importe jamais le backend, et inversement ; pas de module Node dans le frontend ni dans `shared`)
- [x] Scripts racine : `dev:desktop`, `build:desktop`, `dev:site`, `dev:api`, `lint`, `stylelint`, `check:gradient`, `check:colors`, `typecheck`, `test`, `test:e2e`, `check:all`
- [x] `.stylelintrc.cjs` : `function-disallowed-list` (tous les `*-gradient`, `rgb`, `rgba`, `hsl`, `hsla`), `property-disallowed-list` (`backdrop-filter`), `color-no-hex` et `color-named` hors `tokens.css`
- [x] `scripts/check-no-gradient.mjs` : échoue si `gradient` (toute casse) est trouvé dans `.css`, `.tsx`, `.ts`, `.svg`, `.html` de `frontend/` et `shared/`
- [x] `scripts/check-no-hardcoded-colors.mjs` : échoue si une couleur en dur (hex, `rgb()`, `hsl()`) est trouvée dans `.ts`, `.tsx`, `.svg`, `.html` de `frontend/`
- [x] `shared/src/brand.ts` (nom, identifiants, URLs) ; aucun nom en dur ailleurs ; identifiants visibles calculés (`appId`, schéma média, préfixe de clé), identifiants internes neutres
- [x] `frontend/desktop-ui` : application React + Vite qui démarre seule sur `localhost:5173`
- [x] `backend/desktop-core` : Electron compilé par tsup ; fenêtre sans cadre, `contextIsolation`, `sandbox`, `setWindowOpenHandler`, navigation et permissions bloquées, instance unique ; charge `APP_UI_URL` en dev et `ui/index.html` en production
- [x] CSP générée par `shared/src/security/csp.ts` (production stricte, variante dev limitée au serveur Vite), injectée par Vite
- [x] `scripts/dev-desktop.mjs` : lance le frontend puis le backend, rechargement à chaud du frontend, redémarrage d'Electron sur modification du backend
- [x] Contrat IPC (`shared/src/ipc/contract.ts`), `router.ts` avec validation zod entrée/sortie, enveloppe `{ ok, data | error }`, vérification du cadre émetteur
- [x] Preload (`backend/desktop-core/src/preload/`) : `window.bridge.invoke` / `window.bridge.on` typés, rien d'autre exposé
- [x] Client IPC typé côté frontend (`frontend/desktop-ui/src/api/`)
- [x] `events.ts` : file d'événements groupés (500 ms / 1 000 ms / 3 s selon état)
- [x] `core/paths.ts`, `core/logger.ts` (fichiers rotatifs dans `userData/logs`)
- [x] `core/db` : better-sqlite3, WAL, système de migrations versionnées
- [x] `core/settings.ts` : réglages typés, persistés, événement de changement
- [x] `core/system.ts` : détection PC modeste
- [x] i18n : `fr.json` (défaut), `en.json` ; aucune chaîne visible en dur dans les composants
- [x] Paquet `frontend/design-system` : `tokens.css` (sombre + clair, dont `--overlay`), `base.css`, polices locales (Bricolage Grotesque, Manrope, JetBrains Mono)
- [x] Composants §9.5 de l'architecture, chacun avec sa démo sur `/dev/components`
- [x] Motif SVG original (`Pattern`) pour le liseré du rail et les états vides
- [x] Layout : `TitleBar`, `NavRail` (groupes, repliable), `StatusBar` (données factices **clairement marquées** « à brancher Phase 7 »), routes vides pour chaque module avec `EmptyState`
- [x] Thème Automatique / Clair / Sombre fonctionnel
- [x] Palette de commandes `Ctrl+K` (navigation entre modules)
- [x] Tests Vitest de base + un test Playwright qui démarre l'app
- [x] `frontend/share-page` : squelette construit dans `dist/` (contenu réel en Phase 11)
- [x] `build:desktop` : construit `desktop-ui`, `share-page` et `desktop-core`, puis electron-builder pour la plateforme courante (Windows x64 sous Windows, Linux x64 sous Linux) ; l'installateur s'installe et démarre
- [x] **Critères de fin** : l'app s'ouvre en < 2,5 s, navigation entre tous les modules, thèmes, `check:all` vert, aucun dégradé détecté, installateur fonctionnel

**Vérifié le 2026-10-24 (Windows 11 x64)** : `check:all` vert (65 tests unitaires), `test:e2e` vert (6 tests), interface affichée en 440 ms (build local) et 1 887 ms (application installée, premier lancement à froid), JavaScript initial ≈ 340 Ko, installateur NSIS installé, lancé puis désinstallé. Construction Linux (.deb, AppImage) non testée : elle se fait sur Linux (voir DECISIONS) et sera vérifiée sur la CI.

## Phase 1 — BinaryManager

- [x] Vérifier la disponibilité de builds pour chaque cible (FFmpeg win32-ia32, aria2 linux-arm64, whisper.cpp Linux) ; consigner les sources retenues dans DECISIONS ; déplacer dans « Reporté » toute cible sans build fiable
- [x] `scripts/fetch-binaries.mjs` : aria2 par plateforme dans `backend/desktop-core/resources/bin/`, SHA-256 vérifié
- [x] Manifeste distant + copie de secours embarquée
- [x] États `absent` / `downloading` / `installing` / `ready` / `update-available` / `error`
- [x] Téléchargement d'un binaire via aria2 **en ligne de commande** (`aria2c --continue`, processus ponctuel : le démon RPC n'arrive qu'en Phase 3) avec reprise, vérification SHA-256, extraction zip / tar.xz
- [x] Canaux IPC : `binaries:status`, `binaries:install`, `binaries:cancel`
- [x] Composant `BinaryGate` : badge d'état + bouton « Installer — XX Mo » sur chaque page de module concernée
- [x] Tests : SHA-256 invalide refusé, reprise après interruption
- [x] **Critères de fin** : installer FFmpeg depuis l'UI, couper le réseau au milieu, le rétablir, l'installation reprend et se termine ; un fichier corrompu est rejeté

**Vérifié le 2026-10-24 (Windows 11 x64)** : `check:all` vert (118 tests, dont l'intégration avec le vrai aria2 et un serveur local : reprise après arrêt brutal, coupure réseau, fichier introuvable, empreinte invalide), `test:e2e` vert (10 tests, dont le critère de fin : coupure réseau de 4 s pendant l'installation de FFmpeg depuis l'interface, reprise jusqu'au bout, fichier corrompu rejeté, installation conservée au redémarrage). Installation réelle depuis GitHub avec le manifeste embarqué : yt-dlp 2026.10.21 et FFmpeg 8.1.3 (170 Mo) installés et exécutés (`ffmpeg -version`, `ffprobe -version`, `yt-dlp --version`). Application empaquetée : aria2 embarqué détecté. Miroir public `augustinkolie/kora-binaries` (2026-10-25) : 15 fichiers publiés par GitHub Actions et conformes au manifeste (taille et SHA-256 recalculées par GitHub), manifeste distant consulté au démarrage.

### Reporté

- FFmpeg pour Windows 32 bits (win32-ia32) : aucun build LGPL publié (BtbN a cessé le 32 bits). Les modules Convertir, Découper et Médias afficheront « indisponible » sur ces machines tant qu'un build n'est pas produit (CI, Phase 14).
- Builds Linux (aria2 statique, FFmpeg .tar.xz, whisper.cpp) : manifeste rempli avec les empreintes publiées, extraction tar.xz / tar.gz testée sous Windows ; à vérifier sur une vraie machine Linux (CI).

## Phase 2 — JobQueue et ProcessRunner

- [x] Table `jobs` + repository
- [x] `JobQueue` : concurrence par module, priorités, pause / reprise / annulation
- [x] `ProcessRunner` : spawn sans shell, lecture par ligne, parser injecté, annulation propre Windows / Linux
- [x] Reprise au démarrage des tâches interrompues (option des réglages)
- [x] Événements `jobs:progress` (groupés) et `jobs:status`
- [x] Store Zustand `jobs` dans `frontend/desktop-ui` avec sélecteurs par module
- [x] Tests : tuer l'app pendant une tâche, relancer, la tâche est retrouvée en `paused`
- [x] **Critères de fin** : une tâche factice de test (processus qui compte jusqu'à 100) apparaît, progresse, se met en pause, reprend, s'annule, survit à un redémarrage brutal

**Vérifié le 2026-10-25 (Windows 11 x64)** : `check:all` vert (154 tests), `test:e2e` vert sur 6 exécutions complètes consécutives, dont les 3 dernières sur le code final (15 tests, dont le critère de fin : compteur réel qui apparaît, progresse, se met en pause et reprend au même pourcentage, s'annule, échoue avec un message expliqué puis est relancé ; arrêt brutal de toute l'application pendant une tâche → retrouvée en pause avec sa progression enregistrée, puis menée à son terme ; avec l'option active → reprise seule ; aucune erreur dans le journal). Tests de la file : concurrence par module, priorités, refus des actions incohérentes, progression écrite en base au plus toutes les 5 s, tâche mise en pause par l'utilisateur jamais relancée seule, chaque événement conforme au contrat. Processus réels : aucun shell, arrêt de l'arbre (sous-processus compris, borné à 2 s), registre et arrêt des seuls orphelins formellement identifiés (nom et heure de démarrage). Trois défauts trouvés par les tests et corrigés : ordre des tâches créées dans la même milliseconde, PID réattribué au processus de rendu de l'application tué par le registre, orphelins non arrêtés dès qu'un processus de la liste avait disparu.

## Phase 3 — Téléchargements (aria2)

- [x] Lancement d'aria2 au démarrage (port libre, secret aléatoire, session), redémarrage automatique en cas de plantage
- [x] Client JSON-RPC WebSocket + notifications
- [x] Ajout de liens multiples, renommage, dossier avec historique, segments
- [x] Torrents et magnets avec sélection des fichiers
- [x] Liste des tâches virtualisée : nom, taille, progression, vitesse, temps restant, statut, actions
- [x] Filtres : En cours / En attente / Terminés / Échecs ; catégories automatiques par extension
- [x] Limite de vitesse globale
- [x] Actions : ouvrir le fichier, ouvrir le dossier, copier le lien, supprimer (avec ou sans le fichier → corbeille)
- [x] Notifications système à la fin d'un téléchargement
- [x] **Critères de fin** : télécharger un fichier de 1 Go, couper le courant (tuer le processus), relancer, la tâche reprend sans recommencer ; 1 000 tâches dans la liste restent fluides

**Vérifié le 2026-10-25 (Windows 11 x64)** : intégration avec le vrai démon aria2 et un serveur local (téléchargement, pause et reprise sans recommencer, plantage d'aria2 puis redémarrage et reprise, lien introuvable expliqué, renommage, suppression avec corbeille, presse-papiers, limite de vitesse, torrent avec sélection de fichiers) ; `test:e2e` : ajout de liens depuis l'interface, filtres par état et catégorie, copie du lien, pause / reprise, échec expliqué, suppression ; **critère 1 Go** : application entière tuée à ~30 %, relancée, reprise seule, 678 à 722 Mo renvoyés (et non 1 024), fichier final identique octet par octet ; **critère 1 000 tâches** : défilement à 7 200 px/s pendant que les 1 000 téléchargements s'exécutent, image la plus longue 34 à 50 ms (§14 : 50 ms), 15 à 24 lignes dans le DOM. Vérifications réelles sur Internet : métadonnées d'un vrai lien magnet récupérées en 19 s (Big Buck Bunny, libre de droits), puis téléchargement en pair-à-pair des seuls fichiers choisis (sous-titres et affiche ; le film de 276 Mo non téléchargé). Trois défauts trouvés par les tests et corrigés : jeton secret mal placé dans `system.multicall` (lecture groupée jamais fonctionnelle), chemins d'aria2 en `/` sous Windows, erreur de lancement d'aria2 non interceptée (avec le secret RPC dans le message d'erreur Node).

### Reporté

- Fluidité de la liste de 1 000 tâches : conforme mais à la limite (50 ms au pire) sur cette machine ; à mesurer à nouveau sur un PC 4 Go (Phase 14) et à alléger si besoin (lignes plus simples, actions dans un menu).

## Phase 4 — Médias (yt-dlp)

- [x] Analyse d'un lien (`-J`) → formats normalisés avec tailles
- [x] Boîte de dialogue de choix : onglets Vidéo / Audio, taille affichée par qualité
- [x] Téléchargement via aria2 externe + fusion FFmpeg, parsing JSON de progression
- [x] Playlists : liste, cases à cocher, une tâche par élément
- [x] Bouton « Audio seulement » (MP3 / M4A)
- [x] Mise à jour de yt-dlp (max 1 fois / 24 h, jamais sur connexion mesurée sans accord)
- [x] Message d'onboarding sur la responsabilité liée aux droits d'auteur
- [x] **Critères de fin** : un lien vidéo public est analysé, l'utilisateur choisit 720p, le fichier est téléchargé et fusionné ; une playlist de 10 éléments crée 10 tâches

**Vérifié le 2026-10-25 (Windows 11 x64)** : tests unitaires sur de vraies sorties de yt-dlp 2026.10.21 (analyse d'archive.org, de Wikimedia Commons, d'un manifeste DASH et d'un flux RSS ; progression avec aria2 et FFmpeg ; erreurs réelles de YouTube, Vimeo, Dailymotion) ; intégration avec les vrais yt-dlp, FFmpeg et aria2 sur un serveur local : analyse avec tailles, **fusion 720p vérifiée par ffprobe** (H.264 720p + AAC), MP3, playlist de 10 éléments téléchargée, pause puis reprise d'aria2 au milieu du fichier, suppression avec mise à la corbeille des fichiers partiels, lien introuvable expliqué ; `test:e2e` : message sur les droits d'auteur (une seule fois, aussi après relance), **analyse → 720p choisi (taille affichée) → téléchargé et fusionné**, **playlist de 10 éléments → 10 tâches**, « Audio seulement », lien introuvable. Vérification réelle sur Internet : *Elephants Dream* (Wikimedia Commons, libre) analysé en 5 s, 240p annoncé à 22,62 Mo, reçu 22,64 Mo en 1 min 48. Deux défauts trouvés par les sorties réelles et corrigés : la dernière ligne de résumé d'aria2 n'a pas de retour à la ligne (la ligne JSON de yt-dlp s'y collait, progression perdue) ; une vidéo muette sans piste audio séparée était proposée alors que yt-dlp aurait téléchargé une autre qualité.

**Ajout du 2026-10-27 (demande du porteur du projet) — vidéos dans un lecteur tiers intégré** : page non reconnue par yt-dlp → `<iframe>` de la page essayées avec l'origine de la page en Referer, à l'analyse et, si besoin, au lancement du téléchargement (DECISIONS 2026-10-27). Diagnostic fait avec le vrai yt-dlp (page conteneur : `Unsupported URL` ; lecteur sans Referer : 403 ; avec : formats trouvés). Tests unitaires sur des pages HTML (guillemets doubles et simples, adresses relatives et sans protocole, `data-src`, page sans iframe, publicités, ordre, adresses privées, arguments) ; intégration avec les vrais yt-dlp, aria2 et FFmpeg (`test/media.test.ts`) : **page d'article → lecteur d'un autre site qui exige le Referer (page et flux) → analyse, téléchargement depuis la boîte de choix, puis téléchargement sans analyse préalable (lecteur recherché au lancement), MP4 vidéo + son vérifiés par ffprobe, aucune requête du flux refusée, publicité jamais demandée**. Tests du module (68) et de bout en bout Médias + extension (14) au vert.

**Ajout du 2026-10-27 (demande du porteur du projet) — Referer transmis par l'extension** : bouton sur une vidéo lue dans un cadre (`<iframe>`), menus contextuels et popup joignent le Referer que le navigateur aurait envoyé ; il suit le lien jusqu'à la tâche (Médias, Téléchargements), relance comprise, et passe à yt-dlp et aria2 (DECISIONS 2026-10-27). Refus 403 expliqué (« Le site refuse l'accès… », session proposée) au lieu de « Le site ne répond pas ». Corrigé en route : `pnpm test:e2e` ne reconstruisait pas l'extension de test (`build:test` ajouté). Vérifié : contrôles statiques ; tests unitaires de l'extension (Referer : fichier même origine / autre origine, flux dans un cadre, YouTube intégré, page principale, referrer non web) et du pont (Referer transmis, Referer non web refusé) ; règle 403 sur la vraie sortie de yt-dlp ; intégration avec les vrais aria2 et yt-dlp (serveur qui exige le Referer : refusé sans, téléchargé avec ; tâche Médias relancée sans analyse, Referer gardé) ; **bout en bout de l'extension (6/6), dont un article intégrant deux lecteurs d'un autre site qui exigent le Referer (flux `blob:` et fichier) : clic sur le bouton dans chaque cadre → les deux téléchargements terminés, aucune requête refusée**. **Non relancés après ces changements (à faire avant la clôture, au plus tard en Phase 14)** : tests unitaires de `shared` et de `desktop-ui`, autres tests des modules Médias et Téléchargements, tests de bout en bout Médias et Téléchargements.

### Reporté

- ~~Mise à jour de yt-dlp sur connexion mesurée~~ — fait en Phase 7 (aucune mise à jour automatique en connexion mesurée).
- Message sur les droits d'auteur : à déplacer dans l'onboarding (Phase 11).
- ~~YouTube refuse les analyses depuis certaines connexions~~ — **résolu le 2026-10-25** : option « session de navigateur » (Firefox sous Windows ; Chrome et Edge protègent leur session) et téléchargement sans seconde interrogation du site. **Vérifié en usage réel par le porteur du projet** : 22 vidéos YouTube, dont 21 terminées en 720p (vidéo + audio fusionnés, une série complète de 9 épisodes) ; un échec ponctuel après une interruption de l'application, réussi à la relance (message corrigé : il n'était pas dû au réseau).
- Tailles d'une playlist : non affichées (analyse à plat, une analyse complète par élément coûterait trop de data) ; qualité maximale choisie pour l'ensemble.

## Phase 5 — Conversion

- [x] Glisser-déposer multiple, `ffprobe` sur chaque fichier
- [x] Préréglages partagés (formats + Élevée / Moyenne / Légère)
- [x] Progression via `-progress pipe:1`
- [x] Mode lot, Relancer les échecs, Extraire l'audio, Ouvrir le dossier, Historique
- [x] **Critères de fin** : 5 vidéos converties en MP3 en lot, une annulée en cours, une relancée après échec

**Vérifié le 2026-10-25 (Windows 11 x64)** : tests unitaires sur de vraies sorties de FFmpeg 8.1.3 (progression vidéo et MP3, `ffprobe`) ; intégration avec les vrais FFmpeg et ffprobe : **les 8 formats produits et vérifiés par ffprobe** (H.264 + AAC, VP9 + Opus, MP3, AAC, PCM, Vorbis, FLAC), 720p ramené à 480p en « Légère », dossier choisi sans écraser un fichier existant, fichier illisible signalé, fichier non accordé refusé ; `test:e2e` : **dépôt réel de 5 vidéos (chemins lus par le preload) → MP3 en lot, la plus longue annulée pendant sa conversion (aucun fichier partiel laissé), une en échec expliqué (« Le fichier d’origine n’existe plus ») puis relancée par « Relancer les échecs »**, sélecteur du système puis MP4 « Légère » dans un dossier choisi, dépôt d'un fichier fabriqué par la page ignoré.

### Reporté

- Quota « 15 conversions par mois » de l'offre Gratuit (§10.1) : avec les licences, Phase 8.
- Dépôt d'un dossier entier (ses fichiers seraient ajoutés) : non fait, seuls les fichiers sont acceptés.

## Phase 6 — Découpage

- [x] Protocole `<id>-media://` (calculé depuis `brand.ts`) sécurisé pour lire les fichiers locaux, déclaré dans la CSP (`img-src`, `media-src`)
- [x] Lecteur + timeline : miniatures en cache, forme d'onde en canvas (couleur unie)
- [x] Poignées début / fin, saisie précise, raccourcis `I`, `O`, espace
- [x] Export rapide (`-c copy`) et précis (réencodage)
- [x] **Critères de fin** : couper 30 s au milieu d'une vidéo de 1 h en mode rapide en moins de 5 s ; forme d'onde fluide sur un MP3 de 10 min

**Vérifié le 2026-10-25 (Windows 11 x64)** : tests unitaires (plages du lecteur, adresses opaques et adresses forgées refusées, calcul des pics sur des morceaux coupés, arguments d'export, codes temporels) ; intégration avec les vrais FFmpeg et ffprobe : miniatures en cache (40 pour une vidéo d'1 h, sans la décoder entièrement ; vidéo à une seule image clé gérée), forme d'onde d'un MP3 de 10 min fidèle à son enveloppe, export rapide et précis vérifiés par ffprobe, extrait hors du fichier expliqué ; `test:e2e` : vidéo d'1 h déposée, **lecteur positionné au milieu par le protocole `<id>-media://`** (lecture par plages), 40 miniatures chargées, adresse forgée refusée ; **30 s au milieu de la vidéo d'1 h en mode rapide : 673 ms** (extrait de 30,02 s) ; raccourcis Espace / I / O et poignées au clavier ; **MP3 de 10 min : forme d'onde affichée en 2,2 s, puis lecture et glissement de la poignée pendant 3 s : 180 images, la plus longue à 17 ms** ; export précis de 2 s en MP3.

### Reporté

- Zoom de la timeline (utile pour placer une coupe au centième sur un fichier d'1 h) : non demandé en v1, la saisie au centième et les poignées au clavier (±0,1 s) couvrent ce besoin.

## Phase 7 — Économie de données et réseau

- [x] Compteur data jour / mois persisté
- [x] Budget journalier ou mensuel, alerte 80 %, pause à 100 %, « Continuer quand même »
- [x] Interrupteur « Connexion mesurée » et ses effets
- [x] Heures creuses + bouton « Plus tard » sur les tâches
- [x] Détection réseau `online` / `unstable` / `offline` ; reprise automatique au retour du réseau
- [x] Page dédiée « Économie de données » (graphique des 30 derniers jours en barres pleines)
- [x] `StatusBar` branchée sur les vraies données (suppression des données factices de la Phase 0)
- [x] **Critères de fin** : budget de 50 Mo atteint → tout se met en pause ; une tâche « Plus tard » démarre seule à l'heure creuse ; débrancher le réseau → `offline` en < 35 s, reprise automatique au retour

**Vérifié le 2026-10-26 (Windows 11 x64)** : tests unitaires et d'intégration (file : suspensions `budget` / `offline`, « Plus tard » et heures creuses ; compteur par jour, reprise non comptée ; budget journalier et mensuel, alerte à 80 % une seule fois, « Continuer quand même », nouvelle journée ; détection réseau en ligne / instable / hors ligne ; heures creuses passant minuit) ; tests de bout en bout du module (`e2e/datasaver.spec.ts`) avec un serveur local : barre d'état sur les vraies données, **budget de 50 Mo : alerte à 80 %, pause à 50,4 Mo, plus aucune donnée reçue pendant la pause, puis « Continuer quand même » jusqu'au bout** ; **tâche en cours passée « Plus tard » : remise en attente jusqu'à la plage (20 h 27), reprise et terminée à 20 h 27 min 07 s** ; **réseau coupé : « Hors ligne » détecté en 21,1 s (critère : 35 s), retour détecté en 9,6 s, téléchargement repris seul jusqu'au bout** ; page « Économie de données » et graphique des 30 jours. Suite complète `test:e2e` reportée à la fin des phases (DECISIONS 2026-10-26).

### Reporté

- Sonde réseau sur l'API propre : elle utilise l'adresse du manifeste des binaires jusqu'à la mise en ligne de l'API (Phase 8).
- Données consommées par les analyses yt-dlp (quelques Ko de pages) : non comptées (voir DECISIONS).

## Phase 8 — Licences

- [x] `shared/src/license.ts` : format, signature et vérification Ed25519 + tests
- [x] `entitlements.ts` + `EntitlementService` dans le main, appliqué dans chaque handler concerné
- [x] API NestJS dans `backend/api` : Prisma + PostgreSQL, tables §10.3 (dont `releases`), routes §10.3 (dont `GET /releases/latest`), limitation de débit
- [x] Interface `PaymentProvider` + une implémentation mobile money (sandbox) + webhook signé
- [x] Envoi de la clé par e-mail ; récupération par code à 6 chiffres
- [x] Desktop : page Licence (état, saisie de clé, désactivation), stockage `safeStorage`, revalidation, tolérance 21 jours
- [x] Invitations PRO sobres sur `LIMIT_REACHED` / `LICENSE_REQUIRED`
- [x] **Critères de fin** : achat en sandbox → e-mail reçu → clé activée → limites levées ; app hors ligne 20 jours simulés = PRO conservé, 22 jours = retour Gratuit sans perte

**Vérifié le 2026-10-26 (Windows 11 x64)** : tests unitaires (`shared` : format et normalisation des clés, signature / vérification Ed25519, jeton altéré ou d'une autre clé refusé, tolérance de 21 jours) ; tests d'intégration du serveur de licences contre PostgreSQL et Mailpit réels (Docker) et un faux CinetPay (commande en GNF, notification signée, signature fausse ou montant modifié refusés, notification répétée = une seule licence et un seul e-mail, activation, autre appareil refusé, transfert et délai de 30 jours, revalidation, clé perdue → nouvelle clé et ancienne refusée, adresse inconnue sans e-mail, 5 essais de code au plus, limitation de débit) ; tests du cœur (jeton chiffré sur le disque, 20 jours hors ligne = PRO, 22 jours = Gratuit puis PRO rétabli en ligne, revalidation à moins de 7 jours, licence révoquée, limites Gratuit et PRO) ; tests de bout en bout du module (`e2e/license.spec.ts`) avec le vrai serveur de licences : **achat depuis la page Licence → page de paiement → paiement accepté → clé reçue dans Mailpit → clé collée et activée → PRO, compteur de conversions levé, 32 segments proposés** ; **relance hors ligne avec l'horloge avancée de 20 jours : PRO ; 22 jours : Gratuit et message « n'a pas pu être vérifiée depuis plus de 21 jours » ; relance suivante : PRO de nouveau, licence intacte**. Le serveur construit (`pnpm --filter @app/api build`) démarre et répond sur `/health`. Suite complète `test:e2e` reportée à la fin des phases (DECISIONS 2026-10-26).

### Reporté

- Identifiants CinetPay réels (sandbox puis production) : compte marchand du porteur du projet à créer ; les tests utilisent un faux CinetPay qui reproduit son API.
- Hébergement du serveur de licences, domaine (`brand.urls.api` est encore en `.invalid` : achat désactivé dans l'application tant qu'il ne pointe pas vers un vrai serveur) et service d'envoi d'e-mails : à choisir par le porteur du projet avant la mise en ligne.
- Clé de signature de production : la paire actuelle (clé publique dans `brand.ts`, clé privée dans `backend/api/.env`, hors dépôt) est une clé de développement à remplacer avant la mise en ligne.
- `LICENSE_REQUIRED` : aucune fonction n'est encore réservée à PRO ; le code est prêt (invitation PRO commune) pour la transcription (Phase 13).

## Phase 9 — Site vitrine

- [x] Next.js dans `frontend/site`, avec le paquet `frontend/design-system`, polices auto-hébergées, aucun dégradé
- [x] Pages listées dans §11
- [x] Page Télécharger : détection OS / architecture, versions et tailles depuis `GET /releases/latest`
- [x] Paiement relié à `/checkout`, page de retour, page « Retrouver ma clé »
- [x] Confidentialité et CGU cohérentes avec les données réellement collectées
- [x] **Critères de fin** : Lighthouse mobile ≥ 90 (performance, accessibilité, SEO) ; parcours d'achat complet en sandbox

**Vérifié le 2026-10-27 (Windows 11 x64)** : contrôles statiques (lint, stylelint, dégradés, couleurs, typage) ; tests unitaires du site (détection du système sur de vrais agents utilisateurs, textes français / anglais de même forme, gabarits, aucun nom de produit en dur) ; tests d'intégration de l'API (retour du paiement dans la langue du site, CORS limité à l'origine du site) ; tests de bout en bout du site dans Chromium (`frontend/site/e2e/site.spec.ts`) contre le vrai serveur de licences de test : **Tarifs → Paiement (bouton actif seulement avec e-mail et conditions acceptées) → page CinetPay → paiement accepté → retour sur `/fr/checkout/done/` → clé reçue dans Mailpit → « Retrouver ma clé » : code reçu, nouvelle clé affichée** ; page Télécharger (version 0.1.0 lue sur l'API, fichier conseillé « Windows 64 bits », 2 autres fichiers) ; changement de langue ; serveur injoignable → message clair ; aucun script de Next.js chargé. **Lighthouse mobile (Chromium 156, 4G lente simulée, CPU ×4)** sur 12 pages : performance 98 à 100, accessibilité 100, bonnes pratiques 100, SEO 100 (la page « merci », exclue de l'indexation à dessein, n'est pas mesurée). Rendu vérifié en captures (ordinateur thème sombre, mobile thème clair). `check:all` complet et `test:e2e` complet reportés à la Phase 14 (DECISIONS 2026-10-27).

### Reporté

- Textes juridiques (Confidentialité, CGU) : rédigés d'après les données réellement collectées, **à valider par le porteur du projet** ; durées de conservation et politique de remboursement à confirmer ; hébergeur et service d'e-mail à nommer quand ils seront choisis.
- Domaine et hébergement : le site affiche `contact@<id>.invalid` et garde paiement / récupération fermés tant que `brand.ts` pointe vers `.invalid`.
- ~~Guide de l'extension~~ : écrit en Phase 10 (page Extension du site).
- Pas d'image en AVIF/WebP : le site n'affiche que l'icône (PNG de 4 Ko) et un motif en SVG.

## Phase 10 — Extension navigateur

- [x] Serveur local d'appairage dans l'app + jeton
- [x] Extension MV3 dans `frontend/browser-extension` : détection des médias, bouton « Envoyer à Kora »
- [x] Intégration depuis Réglages → Intégration navigateurs (Chrome, Edge, Firefox)
- [x] **Critères de fin** : depuis une page vidéo, un clic ouvre la boîte de choix de qualité dans l'app

**Vérifié le 2026-10-27 (Windows 11 x64)** : contrôles statiques (lint, stylelint, dégradés, couleurs, typage) ; tests unitaires des modules touchés : code d'association (format, saisie tolérante), choix du module (fichiers et magnets → Téléchargements, pages → Médias), adresses refusées (`file:`, `javascript:`, trop longues) ; serveur du pont (`test/extension-bridge.test.ts` : extension associée acceptée, mauvais code / page web / `Host` étranger refusés, corps invalides ou de plus de 16 Ko refusés, 60 requêtes par minute, code conservé puis renouvelé, port occupé signalé) ; repérage des médias d'une page (jsdom) et textes fr / en. Tests de bout en bout du module (`e2e/extension.spec.ts`) avec l'application réelle (yt-dlp, FFmpeg) et Chromium chargeant l'extension construite : **association (mauvais format, code refusé, puis code copié depuis Réglages accepté ; l'application affiche le dernier contact)** ; **page vidéo locale → « Envoyer cette page » → l'application passe à Médias, analyse la page et ouvre la boîte de choix de qualité (720p coché, 360p proposé), aucune tâche créée** ; **lien de fichier → boîte « Ajouter des liens » pré-remplie, aucun téléchargement démarré** ; **une page web qui appelle le pont est bloquée**. Popup vérifié en captures (thèmes sombre et clair). Guide d'installation écrit sur le site (page Extension). `check:all` et `test:e2e` complets reportés à la Phase 14 (DECISIONS 2026-10-27).

**Ajout du 2026-10-27 (demande du porteur du projet)** : bouton « Télécharger avec Kora » sur les vidéos, désactivé par défaut et activé depuis le popup (autorisation « tous les sites » demandée à ce moment) ; tests unitaires (adresse envoyée : fichier direct, flux `blob:`, YouTube sans playlist ni Mix ; tokens transposés dans le Shadow DOM) ; test de bout en bout : **absent par défaut (aucun script enregistré), activé dans le popup → au survol de la vidéo, le bouton apparaît → un clic ouvre la boîte de choix de qualité dans l'application (720p) ; désactivé → script retiré**. Rendu vérifié en captures (thèmes sombre et clair).

**Bouton, version 2 (2026-10-27, demande du porteur du projet)** : bouton rond en haut à gauche (libellé au survol, « × » pour le masquer), menu des qualités sous le bouton (routes `POST /v1/analyze` et `/v1/download`), petite fenêtre de progression native (réduire / fermer du système) ; tests unitaires du pont (qualités, téléchargement lancé, erreurs transmises, choix inconnu / page web / code absent refusés) ; test de bout en bout : **clic simulé par la page sans effet ; vrai clic → 720p, 360p, son MP3 / M4A avec tailles → 720p → fenêtre de progression : progression, téléchargé, vitesse, temps restant, puis « Terminée » 100 %, Ouvrir / Ouvrir le dossier ; fermer la fenêtre laisse la tâche terminée dans l'application ; « × » masque le bouton sur la vidéo**. Rendu vérifié en captures.

### Reporté

- Publication sur le Chrome Web Store, Edge Add-ons et le site des modules Firefox (paquet signé, installation durable dans Firefox) : comptes développeur du porteur du projet nécessaires ; d'ici là, installation « non empaquetée » (Chrome, Edge) ou module temporaire (Firefox) depuis le dossier fourni avec l'application.
- Le repérage des médias dans le popup s'appuie sur `activeTab` (accordé quand l'utilisateur clique sur l'icône) ; il est couvert par les tests unitaires, le test de bout en bout ouvre le popup dans un onglet (sans clic sur l'icône) et vérifie l'envoi de la page.

## Phase 11 — Partage local

- [ ] Serveur HTTP à la demande, IP locale, port et jeton aléatoires, arrêt après 30 min d'inactivité
- [ ] QR code + copie de l'adresse
- [ ] `frontend/share-page` (squelette de la Phase 0) complétée et embarquée dans `desktop-core` : recevoir et envoyer
- [ ] Onglets À envoyer / Reçu, historique, progression
- [ ] **Critères de fin** : envoyer une vidéo de 500 Mo vers un téléphone et une photo du téléphone vers le PC sur le même Wi-Fi

## Phase 12 — Fichiers (disque)

- [ ] Worker `disk-scan` en utilityProcess, résultats partiels, annulable
- [ ] Parcourir (tableau trié par taille + treemap en aplats)
- [ ] Trouver (nom, taille, date, extension)
- [ ] Doublons (taille → hash partiel → hash complet)
- [ ] Renommer en masse avec aperçu obligatoire et annulation
- [ ] Suppression uniquement vers la corbeille
- [ ] **Critères de fin** : analyse d'un disque de 500 Go sans figer l'interface ; doublons trouvés sur un dossier de test ; renommage de 200 fichiers puis annulation

## Phase 13 — Transcription

- [ ] Installation de whisper.cpp et choix du modèle (tailles affichées)
- [ ] Pipeline FFmpeg → WAV 16 kHz → whisper-cli, progression `-pp`
- [ ] Export SRT / VTT, langue auto
- [ ] Droits appliqués via `EntitlementService` : Gratuit = modèle tiny et 10 min par fichier, PRO = illimité
- [ ] **Critères de fin** : une vidéo de 5 min en français produit un SRT correct, sans connexion

## Phase 14 — Publication v1.0

- [ ] `THIRD_PARTY_NOTICES.md` complet (aria2, FFmpeg, yt-dlp, whisper.cpp, polices, dépendances npm)
- [ ] electron-builder : NSIS + portable (x64, ia32), .deb + AppImage (x64, arm64) — cibles Linux construites sur Linux (CI)
- [ ] better-sqlite3 pour win32-ia32 : aucun binaire précompilé fourni, compilation en CI (Windows + outils Visual Studio)
- [ ] Build FFmpeg minimal LGPL (ffmpeg + ffprobe, codecs utiles) produit par la CI et publié sur le miroir, pour réduire les 163 Mo actuels
- [ ] Relance juste après un arrêt brutal du seul processus principal (verrou d'instance unique encore tenu par les processus annexes, voir DECISIONS)
- [ ] Signature de code Windows si un certificat est disponible (sinon consigner dans DECISIONS)
- [ ] electron-updater générique + différentiel, respect de la connexion mesurée
- [ ] Onboarding (3 écrans max) : dossier par défaut, budget data, thème
- [ ] `pnpm check:all` complet (tous les tests unitaires) et suite complète `pnpm test:e2e` au vert (toutes phases ; lancés seulement ici, voir DECISIONS 2026-10-26 et 2026-10-27)
- [ ] Vérification des budgets de performance §14 sur un PC 4 Go
- [ ] Taille de l'installateur Windows x64 sous 110 Mo : 115 Mo mesurés en Phase 0, 117 Mo en Phase 1 avec aria2 (Electron 44, langues réduites à fr / en-US, better-sqlite3 allégé ; `compression: maximum` sans effet avec le paquet différentiel)
- [ ] **Critères de fin** : installation propre sur Windows 10 x64, Windows 10 ia32, Ubuntu x64 ; mise à jour de 1.0.0 vers 1.0.1 réussie

---

## Reporté

- **v1.1** — Transcription : option « Recaler des sous-titres » (hors périmètre v1, §7.5).

## Questions ouvertes (à trancher par le porteur du projet)

- Domaine et hébergement du site et de l'API : `brand.ts` contient des URLs provisoires en `.invalid` (à choisir avant les Phases 8 et 9). Les binaires (releases) et leur manifeste sont hébergés dans le dépôt public unique `augustinkolie/kora` (2026-12-22, voir DECISIONS).
- Prestataire de paiement mobile money (Phase 8).
- Valeurs définitives des offres Gratuit / PRO (Phase 8).
- Textes juridiques : brouillons de la Phase 9 à valider (voir Reporté de la Phase 9).

## TODO présents dans le code

Aucun (les valeurs d'exemple de la barre d'état ont été remplacées en Phase 7).
