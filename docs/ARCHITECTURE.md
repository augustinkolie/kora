# Kora — Document d'architecture

> **Nom de code provisoire : Kora.** Le nom définitif se change en un seul endroit : `shared/src/brand.ts`. Aucun autre fichier de code ne doit contenir le nom en dur.
>
> - Les identifiants **visibles** par l'utilisateur ou le système (nom du produit, `appId`, schéma du protocole média `<id>-media://`, préfixe des clés de licence) sont **calculés** depuis `brand.ts`.
> - Les identifiants **internes** sont neutres : pont IPC `window.bridge`, variable `APP_UI_URL`, paquets `@app/*`.
>
> Dans ce document, « Kora » désigne le produit ; `kora-media://` et `KORA-XXXX` illustrent les valeurs calculées avec le nom actuel.
>
> Ce document est la **source de vérité**. Toute décision qui n'y figure pas est consignée dans `docs/DECISIONS.md` avant d'être implémentée.

---

## 1. Vision du produit

Kora est une application de bureau (Windows et Linux) de **téléchargement et de traitement multimédia**, pensée pour les conditions réelles d'Afrique de l'Ouest :

- connexions **lentes, instables et facturées au volume** (forfaits data, forfaits nuit) ;
- **coupures de courant** fréquentes : rien ne doit être perdu quand le PC s'éteint brutalement ;
- **PC modestes** : 4 Go de RAM, processeurs anciens, Windows 32 bits encore présent, disques presque pleins ;
- **PC partagés** (famille, cybercafé) ;
- paiement par **mobile money** (Orange Money, MTN MoMo) en GNF.

Elle se compose d'un **noyau de téléchargement** (aria2 + yt-dlp) entouré de **modules indépendants** qui pilotent des outils en ligne de commande éprouvés.

### 1.1 Modules (périmètre v1)

| Module | Rôle | Moteur |
|---|---|---|
| Téléchargements | Liens HTTP/FTP, torrents, magnets, multi-segments, reprise | aria2 |
| Médias | Analyse d'un lien vidéo/audio, choix de la qualité, playlists | yt-dlp (+ aria2, + FFmpeg pour la fusion) |
| Conversion | Vidéo/audio vers un autre format, extraction audio, lot | FFmpeg |
| Découpage | Couper une portion audio/vidéo avec aperçu | FFmpeg |
| Transcription | Sous-titres SRT/VTT générés en local | whisper.cpp |
| Fichiers | Analyse de disque, recherche, doublons, renommage en masse | Node (utilityProcess) |
| Partage local | Envoi/réception de fichiers sur le réseau local via QR code | Serveur HTTP local |
| Économie de données | Budget data, heures creuses, mode connexion mesurée | Transversal |
| Licence | Gratuit / PRO, activation, vérification hors ligne | API NestJS |

### 1.2 Hors périmètre v1 (ne pas commencer)

- Application Android (projet séparé, après la v1 desktop).
- VPN (coût serveur et responsabilité juridique : décision reportée).
- Point d'accès Wi-Fi créé par l'application (API Windows instables).
- macOS.

### 1.3 Règle de propriété intellectuelle

- **Aucun code, texte, icône ou image** d'Atongo ou de tout autre produit commercial ne doit être copié.
- Motrix (MIT) peut servir d'**inspiration d'architecture**. Si un extrait de code Motrix est réutilisé, sa notice de licence MIT est conservée dans `THIRD_PARTY_NOTICES.md` et l'extrait est signalé en commentaire.
- Chaque binaire tiers distribué (aria2 GPL-2.0, FFmpeg LGPL/GPL, yt-dlp Unlicense, whisper.cpp MIT) est listé dans `THIRD_PARTY_NOTICES.md` avec sa licence et l'URL de ses sources. Préférer les **builds LGPL** de FFmpeg.

---

## 2. Stack technique

| Couche | Choix | Raison |
|---|---|---|
| Gestion du dépôt | **pnpm workspaces**, dossiers `frontend/`, `backend/`, `shared/` | Séparation nette, types partagés |
| Desktop — backend | **Electron** (dernière stable à l'initialisation, puis épinglée), compilé avec **tsup** | Écosystème Node, support Windows ia32 et Linux arm64 |
| Desktop — frontend | **Vite** (application React indépendante) | Rechargement à chaud, build séparé du backend |
| UI | **React 19 + TypeScript 6 strict** | Stack maîtrisée (TypeScript 7 attendra le support de typescript-eslint) |
| Style | **CSS Modules + variables CSS (tokens)** | Zéro runtime, contrôle total, performances |
| État UI | **Zustand** | Léger, sélecteurs fins = peu de re-rendus |
| Listes longues | **@tanstack/react-virtual** | 1 000+ tâches sans ralentissement |
| Icônes | **lucide-react** (trait 1,75) | Cohérent, arbre-secouable |
| Validation | **zod** | Contrats IPC et API validés à l'exécution |
| Base locale | **better-sqlite3** | Synchrone, rapide, robuste aux coupures (WAL) |
| i18n | **i18next + react-i18next** | Français par défaut, anglais, prêt pour pular, malinké, soussou |
| Mises à jour | **electron-updater** (fournisseur générique, serveur propre) | Mises à jour différentielles = moins de data |
| Packaging | **electron-builder** | NSIS + portable (x64, ia32), .deb + AppImage (x64, arm64) |
| API licences | **NestJS + PostgreSQL + Prisma** | Stack maîtrisée |
| Site vitrine | **Next.js (App Router)** | Stack maîtrisée, SEO |
| Tests | **Vitest** (unitaires), **Playwright** (e2e Electron) | |
| Qualité | ESLint 9, Prettier, **Stylelint**, `tsc --noEmit` | Stylelint fait respecter l'interdiction des dégradés |

**Interdits** : bibliothèques UI lourdes (MUI, Ant Design, Chakra), Tailwind (on garde les tokens maison), jQuery, Moment.js, toute dépendance qui charge des ressources distantes au démarrage.

---

## 3. Structure du projet : frontend et backend séparés

Le dépôt est organisé en **deux grands dossiers distincts** : tout ce qui s'affiche à l'écran est dans `frontend/`, tout ce qui traite, stocke ou calcule est dans `backend/`. Ce qui est commun aux deux est dans `shared/`.

```
kora/
├─ CLAUDE.md
├─ THIRD_PARTY_NOTICES.md
├─ package.json                    # scripts racine : dev, build, lint, typecheck, test, check:all
├─ pnpm-workspace.yaml             # frontend/*, backend/*, shared
├─ .npmrc                          # node-linker=hoisted (obligatoire pour Electron)
├─ .gitignore, .prettierrc.json, eslint.config.mjs
├─ tsconfig.base.json
├─ .stylelintrc.cjs
├─ scripts/
│  ├─ check-no-gradient.mjs        # échoue si un dégradé est trouvé (CSS, TS, TSX, SVG, HTML)
│  ├─ check-no-hardcoded-colors.mjs# échoue si une couleur en dur est trouvée hors tokens.css
│  ├─ fetch-binaries.mjs           # télécharge aria2 par plateforme + vérifie SHA-256
│  └─ dev-desktop.mjs              # lance desktop-ui (Vite) puis desktop-core (Electron)
├─ docs/
│  ├─ ARCHITECTURE.md
│  ├─ PROGRESS.md
│  └─ DECISIONS.md
│
├─ frontend/                       # ───────── TOUT CE QUI S'AFFICHE ─────────
│  ├─ design-system/               # paquet partagé par desktop-ui, site et share-page
│  │  ├─ tokens.css                # couleurs sombre + clair (seul endroit avec des hex)
│  │  ├─ base.css
│  │  ├─ fonts/                    # Bricolage Grotesque, Manrope, JetBrains Mono
│  │  ├─ patterns/                 # motifs SVG originaux
│  │  └─ components/               # Button, Input, Dialog, ProgressBar… (React + CSS Modules)
│  │
│  ├─ desktop-ui/                  # interface de l'application (React + Vite)
│  │  ├─ index.html
│  │  ├─ vite.config.ts            # build → frontend/desktop-ui/dist
│  │  └─ src/
│  │     ├─ main.tsx
│  │     ├─ app/                   # layout (TitleBar, NavRail, StatusBar), routes, providers
│  │     ├─ api/                   # client IPC typé : enveloppe autour de window.kora
│  │     ├─ features/              # une page + composants + store par module
│  │     │  ├─ downloads/
│  │     │  ├─ media/
│  │     │  ├─ converter/
│  │     │  ├─ trimmer/
│  │     │  ├─ transcription/
│  │     │  ├─ files/
│  │     │  ├─ share/
│  │     │  ├─ datasaver/
│  │     │  ├─ license/
│  │     │  └─ settings/
│  │     ├─ stores/                # Zustand (jobs, réseau, réglages)
│  │     ├─ lib/                   # formatage taille, vitesse, durée
│  │     ├─ dev/                   # /dev/components (exclu du build de production)
│  │     └─ i18n/{fr,en}.json
│  │
│  ├─ share-page/                  # petite page web servie au téléphone (Partage local)
│  │  └─ src/                      # HTML/CSS/JS statiques, build → copié dans desktop-core
│  │
│  ├─ site/                        # site vitrine (Next.js)
│  │  └─ app/                      # accueil, télécharger, tarifs, paiement, clé, légal
│  │
│  └─ browser-extension/           # extension Chrome / Edge / Firefox (Phase 10)
│
├─ backend/                        # ───────── TOUT CE QUI TRAITE ET STOCKE ─────────
│  ├─ desktop-core/                # processus principal Electron (Node)
│  │  ├─ electron-builder.config.mjs # empaquette core + desktop-ui/dist + share-page/dist (lit brand.ts)
│  │  ├─ tsup.config.ts            # build → backend/desktop-core/dist
│  │  ├─ resources/
│  │  │  ├─ bin/<plateforme>/aria2c(.exe)   # seul binaire embarqué
│  │  │  └─ icons/
│  │  └─ src/
│  │     ├─ index.ts               # bootstrap
│  │     ├─ window.ts              # fenêtre, sécurité, chargement de l'UI
│  │     ├─ preload/
│  │     │  └─ index.ts            # le pont : expose window.kora au frontend
│  │     ├─ ipc/
│  │     │  ├─ router.ts           # enregistre et valide chaque canal
│  │     │  └─ events.ts           # émission groupée vers le frontend
│  │     ├─ core/
│  │     │  ├─ paths.ts            # userData, bin, temp, logs
│  │     │  ├─ logger.ts
│  │     │  ├─ db/                 # better-sqlite3, migrations
│  │     │  ├─ settings.ts
│  │     │  ├─ binaries/           # BinaryManager
│  │     │  ├─ jobs/               # JobQueue, ProcessRunner
│  │     │  ├─ network.ts          # état réseau, compteur data
│  │     │  └─ system.ts           # détection PC modeste
│  │     ├─ modules/
│  │     │  ├─ downloads/          # aria2
│  │     │  ├─ media/              # yt-dlp
│  │     │  ├─ converter/
│  │     │  ├─ trimmer/
│  │     │  ├─ transcription/
│  │     │  ├─ files/
│  │     │  ├─ share/              # serveur HTTP local
│  │     │  ├─ datasaver/
│  │     │  └─ license/
│  │     └─ workers/
│  │        └─ disk-scan.ts        # utilityProcess
│  │
│  └─ api/                         # serveur des licences (NestJS + PostgreSQL + Prisma)
│     ├─ prisma/schema.prisma
│     └─ src/
│        ├─ checkout/
│        ├─ releases/              # versions publiées et tailles (lues par le site)
│        ├─ payments/              # interface PaymentProvider + implémentations
│        ├─ licenses/
│        ├─ recovery/
│        ├─ mail/
│        └─ health/
│
└─ shared/                         # ───────── COMMUN AU FRONTEND ET AU BACKEND ─────────
   └─ src/
      ├─ brand.ts                  # nom, identifiants, URLs
      ├─ ipc/contract.ts           # contrat IPC (types + schémas zod)
      ├─ security/csp.ts           # CSP du frontend (variantes dev / production)
      ├─ settings.ts               # schéma des réglages + valeurs par défaut
      ├─ theme.ts                  # fond de fenêtre par thème (miroir de tokens.css, testé)
      ├─ jobs.ts                   # types Job
      ├─ entitlements.ts           # limites Gratuit / PRO
      ├─ license.ts                # format du jeton, vérification Ed25519
      └─ presets/                  # préréglages de conversion
```

### 3.1 Règles de dépendance entre dossiers

| Dossier | Peut importer | Ne doit **jamais** importer |
|---|---|---|
| `frontend/*` | `shared`, `frontend/design-system` | `backend/*`, modules Node (`fs`, `child_process`…) |
| `backend/desktop-core` | `shared`, modules Node, Electron | `frontend/*` (il charge seulement le build compilé) |
| `backend/api` | `shared`, NestJS | `frontend/*`, `backend/desktop-core` |
| `shared` | `zod`, `@noble/ed25519`, `@noble/hashes` (JS pur, sans dépendance) | `frontend/*`, `backend/*`, Electron, React, modules Node |

Ces règles sont imposées par ESLint (`import/no-restricted-paths` pour les chemins, `no-restricted-imports` pour les paquets `@app/*` et les modules Node) : une violation fait échouer `check:all`.

`shared` est consommé par le frontend comme par le backend : il ne dépend d'aucune API propre à Node ou au navigateur. La vérification Ed25519 utilise donc `@noble/ed25519` plutôt que `node:crypto`.

Le frontend du desktop ne parle **jamais** directement au backend par import : uniquement via `window.bridge` (IPC), exactement comme un frontend web parle à une API en HTTP. Le site parle à l'API uniquement en HTTP.

### 3.2 Comment le frontend et le backend du desktop s'assemblent

**En développement** (`pnpm dev:desktop`, via `scripts/dev-desktop.mjs`) :
1. `frontend/desktop-ui` démarre son serveur Vite sur `http://localhost:5173` ;
2. `backend/desktop-core` est compilé par tsup en mode surveillance, puis Electron démarre ;
3. la fenêtre charge `http://localhost:5173` (variable `APP_UI_URL`). Le rechargement à chaud du frontend fonctionne ; une modification du backend redémarre Electron.

**En production** (`pnpm build:desktop`) :
1. `frontend/desktop-ui` est construit dans `frontend/desktop-ui/dist` ;
2. `frontend/share-page` est construit dans `frontend/share-page/dist` ;
3. `backend/desktop-core` est construit dans `backend/desktop-core/dist` ;
4. `electron-builder.config.mjs` (dans `desktop-core`) embarque les trois via `extraResources` / `files` ;
5. la fenêtre charge `ui/index.html` depuis les ressources de l'application.

Règle : **un module = un dossier `backend/desktop-core/src/modules/<module>` + un dossier `frontend/desktop-ui/src/features/<module>`**, reliés uniquement par les canaux IPC du contrat partagé. Un module backend n'importe jamais un autre module ; il passe par `core/` ou par des événements.

---

## 4. Architecture des processus

```
┌──────────── backend/desktop-core : processus principal (Node) ────────────┐
│  IPC router ── JobQueue ── BinaryManager ── DB ── Settings ── Network       │
│      │             │                                                        │
│      │             ├── child_process : aria2c (permanent, RPC WebSocket)    │
│      │             ├── child_process : yt-dlp / ffmpeg / whisper (à la tâche)│
│      │             └── utilityProcess : disk-scan                           │
│      │                                                                      │
│      └── preload (window.bridge) ── frontend/desktop-ui : React (sandboxé)  │
└─────────────────────────────────────────────────────────────────────────────┘
```

### 4.1 Sécurité Electron (obligatoire)

- `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`.
- CSP stricte injectée dans `index.html` par Vite, générée par `shared/src/security/csp.ts` :
  - **production** : `default-src 'self'; img-src 'self' data: <id>-media:; media-src 'self' <id>-media:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'` ;
  - **développement** uniquement : `'unsafe-inline'` pour les scripts et les styles (préambule React Refresh, styles injectés par Vite) et `ws://localhost:5173` pour le rechargement à chaud. Cette variante n'est jamais présente dans un build.
  - Les fichiers locaux ne sont jamais lus via `file:` : uniquement via le protocole `<id>-media://` (§7.4), qui valide les chemins.
- Aucun contenu distant chargé dans le frontend.
- `child_process.spawn` avec **tableau d'arguments**, jamais `shell: true`, jamais de concaténation de chaîne de commande.
- Tout chemin reçu du frontend est normalisé et vérifié (pas de `..` hors des dossiers autorisés).
- `setWindowOpenHandler` refuse tout ; la navigation (`will-navigate`) hors de l'UI est bloquée ; toutes les demandes de permission web sont refusées ; les liens externes s'ouvrent via `shell.openExternal` après validation `https:`.
- Le routeur IPC refuse tout appel dont le cadre émetteur n'est pas l'UI de l'application.

### 4.2 Contrat IPC

Tout passe par **un seul contrat typé** dans `shared/src/ipc/contract.ts`.

```ts
// shared/src/ipc/contract.ts
import { z } from 'zod';

export const ipcContract = {
  'downloads:add': {
    input: z.object({
      urls: z.array(z.url()).min(1).max(500),
      dir: z.string().min(1),
      rename: z.string().max(255).optional(),
      segments: z.number().int().min(1).max(64).default(16),
    }),
    output: z.object({ jobIds: z.array(z.string()) }),
  },
  'downloads:pause':  { input: z.object({ jobId: z.string() }), output: z.void() },
  'downloads:resume': { input: z.object({ jobId: z.string() }), output: z.void() },
  // … un bloc par action, tous modules confondus
} as const;

export type IpcChannel = keyof typeof ipcContract;
export type IpcInput<C extends IpcChannel>  = z.input<(typeof ipcContract)[C]['input']>;
export type IpcOutput<C extends IpcChannel> = z.output<(typeof ipcContract)[C]['output']>;

// Événements backend → frontend
export type IpcEvents = {
  'jobs:progress': JobProgressBatch;   // groupé, voir 4.3
  'jobs:status':   JobStatusChange;    // { job } : tâche complète (création comprise)
  'jobs:removed':  { jobId: string };
  'network:state': NetworkState;
  'datasaver:usage': DataUsage;
  'license:changed': LicenseState;
};
```

- **Requête / réponse** : `ipcRenderer.invoke` ↔ `ipcMain.handle`. Le `router.ts` valide l'entrée avec zod, appelle le handler, valide la sortie, et renvoie `{ ok: true, data } | { ok: false, error: { code, message } }`. Jamais d'exception brute vers le frontend.
- **Événements** : `webContents.send`, uniquement les canaux de `IpcEvents`.
- Le preload (`backend/desktop-core/src/preload/`) expose **une seule** API : `window.bridge.invoke(channel, input)` et `window.bridge.on(event, cb)` (retourne une fonction de désabonnement). Rien d'autre.
- Glisser-déposer de fichiers : le preload écoute les dépôts sur les zones marquées `data-drop-target`, lit le chemin de chaque fichier (`webUtils.getPathForFile`, vide pour un fichier fabriqué par la page) et l'envoie au processus principal (`drop:files`). Celui-ci vérifie l'émetteur et les fichiers, les **accorde** pour la session, puis émet l'événement `files:dropped` { target, paths }. Les modules qui lisent des fichiers locaux n'acceptent que des fichiers accordés (déposés ou choisis dans le sélecteur du système).
- Codes d'erreur normalisés : `VALIDATION`, `NOT_FOUND`, `BINARY_MISSING`, `NETWORK`, `DISK_FULL`, `PERMISSION`, `LICENSE_REQUIRED`, `LIMIT_REACHED`, `INTERNAL`.

### 4.3 Règle de performance IPC

- La progression n'est **jamais** envoyée à chaque ligne de sortie d'un processus.
- `events.ts` accumule les mises à jour et envoie **un seul lot** toutes les **500 ms** (1 000 ms en mode PC modeste), contenant uniquement les tâches modifiées.
- Quand la fenêtre est minimisée ou cachée, l'envoi passe à **toutes les 3 s**.
- Le frontend applique le lot dans le store en une seule mise à jour.

---

## 5. Gestion des binaires externes (BinaryManager)

### 5.1 Principe

| Binaire | Distribution | Taille approx. |
|---|---|---|
| aria2c | **Embarqué** dans l'installateur (`backend/desktop-core/resources/bin/`) | ~6 Mo (Windows), ~14 Mo (Linux statique) |
| yt-dlp | Téléchargé au premier usage du module Médias, mis à jour régulièrement | 13 à 39 Mo selon la cible |
| FFmpeg + FFprobe | Téléchargé au premier usage de Conversion/Découpage/Médias | 111 à 163 Mo (build LGPL complet, voir DECISIONS) ; aucun build Windows 32 bits |
| whisper.cpp | Téléchargé au premier usage de Transcription | 5 à 10 Mo |
| Modèles Whisper | Choisi par l'utilisateur (tiny / base / small) | 75 Mo à 470 Mo |

Objectif : **installateur léger**, l'utilisateur ne télécharge que ce dont il se sert, avec la taille affichée **avant** le téléchargement.

### 5.2 Manifeste

Le manifeste est lu en ligne sur la branche `main` du dépôt public (`brand.urls.binariesManifest`, en attendant le serveur propre : voir DECISIONS) et une copie de secours est embarquée (`backend/desktop-core/resources/binaries/manifest.json`, schéma zod dans `shared/src/binaries.ts`). La `revision` la plus haute l'emporte ; le manifeste distant, consulté en arrière-plan, est mis en cache dans `userData/bin/manifest.json`. Chaque fichier accepte plusieurs URL (miroirs).

```json
{
  "version": 3,
  "binaries": {
    "ffmpeg": {
      "version": "7.1",
      "platforms": {
        "win32-x64":   { "url": "...", "sha256": "...", "size": 83000000, "exec": "ffmpeg.exe", "archive": "zip" },
        "win32-ia32":  { "...": "..." },
        "linux-x64":   { "...": "..." },
        "linux-arm64": { "...": "..." }
      }
    }
  }
}
```

### 5.3 Comportement obligatoire

- Installation dans `userData/bin/<nom>/<version>/`.
- Téléchargement via **aria2** lui-même (donc reprise après coupure incluse).
- **Vérification SHA-256 obligatoire** avant extraction. En cas d'échec : suppression et erreur claire.
- États exposés à l'UI : `absent`, `downloading(progress)`, `installing`, `ready(version)`, `update-available`, `error(code)`, et `unsupported` (aucun build pour la plateforme). Chaque page de module affiche un badge d'état (« Prêt », « Installer — 163 Mo »).
- Téléchargement par `aria2c` en ligne de commande (`--continue`, `--auto-save-interval=1` pour ne rien perdre à une coupure de courant, `--stop-with-process`) ; le démon RPC du module Téléchargements arrive en Phase 3.
- Extraction par le `tar` du système dans un dossier temporaire, contrôle qu'aucun fichier ne sort du dossier, puis renommage atomique ; `installed.json` est écrit en dernier.
- Manifeste distant consulté au plus **une fois par 24 h** (horodatage `bin/manifest-checked.json`, échéance réévaluée toutes les heures quand l'application reste ouverte).
- yt-dlp : une version plus récente du manifeste est installée sans attendre (les sites changent souvent), **jamais pendant un téléchargement média** et jamais sur connexion mesurée sans accord (réglage en Phase 7).
- Aucune installation silencieuse : l'utilisateur confirme toujours la **première** installation d'un binaire ; seule la mise à jour de yt-dlp, déjà accepté, est automatique.

---

## 6. Système de tâches (JobQueue)

Tous les modules qui produisent un travail long (téléchargement, conversion, découpe, transcription, analyse de disque) passent par **la même file**.

```ts
type JobStatus = 'queued' | 'running' | 'paused' | 'completed' | 'failed' | 'canceled';

interface Job {
  id: string;                 // ulid
  module: 'downloads' | 'media' | 'converter' | 'trimmer' | 'transcription' | 'files';
  status: JobStatus;
  title: string;
  input: unknown;             // validé par le schéma du module
  output?: { path?: string; paths?: string[] };
  progress?: { ratio: number; speed?: number; eta?: number; bytesDone?: number; bytesTotal?: number };
  error?: { code: string; message: string };
  createdAt: number; startedAt?: number; finishedAt?: number;
}
```

- **Persistance** dans SQLite (mode WAL, `synchronous=NORMAL`) à chaque changement de statut, et toutes les 5 s pour la progression.
- **Au démarrage** : les tâches `running` deviennent `paused` puis reprennent si l'option « Reprendre les tâches non terminées » est active. Une coupure de courant ne fait rien perdre.
- **Concurrence par module**, configurable et bornée par la licence (voir §10) : conversion et transcription limitées à 1 par défaut sur PC modeste.
- `ProcessRunner` : spawn, lecture ligne à ligne de stdout/stderr, parsers de progression par outil, annulation propre (`SIGTERM`, puis `SIGKILL` après 5 s ; `taskkill /T` sur Windows), nettoyage des fichiers partiels en cas d'annulation (sauf téléchargements, qui restent reprenables).
- `ProcessRegistry` : chaque processus lancé est inscrit dans `userData/processes.json` ; au démarrage, les processus orphelins d'un arrêt brutal (sous Windows, les enfants survivent au parent) sont arrêtés, après vérification de leur nom d'exécutable (un PID peut être réutilisé).
- Contrat d'un module : `queue.register(module, { concurrency, run(job, { signal, reportProgress }) })` ; `run` reprend d'après `job.progress`, s'arrête vite quand `signal` est interrompu, lève `JobFailure(code, message)` pour un échec expliqué. Identifiants ULID monotones (ordre de création). Actions : pause, reprise, annulation, relance (échec / annulée), retrait (tâche terminée).
- Une tâche mise en pause par l'utilisateur ne reprend jamais seule ; seules les tâches interrompues (arrêt brutal, fermeture) reprennent si l'option est active.

---

## 7. Modules — spécifications

### 7.1 Téléchargements (aria2)

- aria2c est lancé **une seule fois** au démarrage de l'app, en processus enfant :
  `--enable-rpc --rpc-listen-all=false --rpc-listen-port=<port libre> --rpc-secret=<aléatoire 32 octets> --continue=true --auto-save-interval=1 --max-connection-per-server=16 --min-split-size=1M --file-allocation=<none sous Windows, falloc sous Linux> --disk-cache=16M --auto-file-renaming=true --max-tries=0 --retry-wait=5 --seed-time=0 --bt-remove-unselected-file=true --stop-with-process=<pid>` (segments par téléchargement : option `split` à l'ajout).
- **Pas de session aria2** : chaque téléchargement est une tâche de la JobQueue, seule source de vérité. Après une pause, un arrêt brutal ou un redémarrage d'aria2, la tâche est réajoutée vers le même fichier (`dir` et `out` enregistrés dans le résultat de la tâche) et aria2 reprend grâce au fichier de contrôle `.aria2` (enregistré chaque seconde).
- Communication en **JSON-RPC sur WebSocket** (`ws://127.0.0.1:<port>/jsonrpc`), avec le secret.
- Les **notifications aria2** déclenchent une lecture immédiate. La progression et les statuts des téléchargements suivis sont lus en un seul aller-retour (`system.multicall` de `tellStatus`, liste de clés minimale) toutes les 500 ms, et aucune lecture n'a lieu quand rien n'est suivi.
- Si aria2 plante : redémarrage automatique (3 essais, délai croissant), la session est rechargée.
- Fonctions : liens multiples (un par ligne, 500 au plus), renommage, dossier (avec historique des 5 derniers), nombre de segments, torrents (fichier `.torrent`) et magnets avec **sélection des fichiers** avant démarrage (métadonnées d'un magnet récupérées par `bt-metadata-only`, 2 min au plus ; `.torrent` conservés dans `userData/torrents/<empreinte>.torrent`), limite de vitesse globale.
- Actions : ouvrir le fichier, ouvrir le dossier, copier le lien (presse-papiers du système, côté backend), supprimer (annulé s'il est en cours ; fichier mis à la corbeille si demandé). Notification du système à la fin (réglage `notifyOnComplete`).
- Téléchargements simultanés : 3 avant la Phase 8 (puis 2 en Gratuit, 8 en PRO).
- Catégorisation automatique par extension (Vidéos, Audio, Documents, Archives, Programmes, Autres) avec dossier mémorisé par catégorie.

### 7.2 Médias (yt-dlp)

- Options communes : `--ignore-config --no-warnings --encoding utf-8 --cache-dir userData/cache/yt-dlp -S res,ext:mp4:m4a` (même tri des formats à l'analyse et au téléchargement : définition d'abord, puis MP4 / M4A).
- Analyse d'un lien : `yt-dlp -J --flat-playlist --playlist-items :1001 -- <url>` (un seul appel pour une vidéo ou une playlist) → qualités normalisées : pour chaque définition, meilleure vidéo + meilleur audio quand le site les sépare (fusion en MP4), **taille affichée** = `filesize`, sinon `filesize_approx`, sinon débit × durée, sinon longueur annoncée par le serveur (requête `HEAD`, puis plage d'un octet) ; audio seul MP3 (192 kbit/s) et M4A. Une vidéo muette n'est proposée que si le site a une piste audio séparée.
- Téléchargement (une tâche par vidéo, 2 en parallèle) : `-f "bv*[height<=H]+ba/b[height<=H]/wv*+ba/w" --merge-output-format mp4` (jamais une qualité supérieure au choix), `--downloader <aria2c géré>` pour les flux HTTP (segments, reprise par `.aria2`), `--downloader dash,m3u8:native` pour les fragments, `--ffmpeg-location` sur le binaire géré, `--no-playlist --max-downloads 1`, `--no-mtime`, `-o "%(title).150B [%(id)s].%(ext)s"`, limite de vitesse transmise à aria2 et à yt-dlp.
- Lecteur tiers intégré (`<iframe>`) : si yt-dlp ne reconnaît pas la page (`Unsupported URL`, `No video formats found`), la page est lue (512 Ko au plus), ses `<iframe>` extraites (`src` ou `data-src`, publicités écartées, lecteurs probables d'abord, aucune adresse locale ou privée depuis une page publique) et 3 au plus essayées avec `--add-header Referer:<origine de la page>` ; yt-dlp place lui-même l'adresse du lecteur en Referer des flux. Au téléchargement, sans résultat d'analyse valable, cette recherche est refaite au lancement (jetons temporaires frais). Journal : page, lecteurs essayés, lecteur retenu, Referer.
- Le téléchargement réutilise le résultat de l'analyse (`--load-info-json`, gardé en mémoire 1 h) : le site n'est pas interrogé une seconde fois ; sans fichier final, nouvel essai depuis le lien de la page (liens de flux expirés).
- Progression : résumés d'aria2 (`--summary-interval=1`) et lignes JSON de `--progress-template "download:[kora] %(progress)j"` ; une vidéo + son séparés comptent deux fichiers, la fusion / conversion occupe les 5 derniers %. Chemin final lu dans `--print-to-file after_move:filepath userData/media/<tâche>.path`. Fichiers partiels (`.part`, `.part.aria2`) gardés à la pause, mis à la corbeille avec la tâche si demandé.
- Erreurs : dernières lignes `ERROR:` de yt-dlp → message clair (vérification « robot », vidéo privée, géobloquée, introuvable, lien non pris en charge, direct, disque plein, réseau).
- Session de navigateur (option, désactivée par défaut, réglage `mediaCookiesBrowser`) : pour les sites qui exigent d'être connecté (vérification « robot » de YouTube, vidéos réservées), `--cookies-from-browser <navigateur>` est ajouté à l'analyse et au téléchargement. Proposée sous l'erreur d'analyse (code IPC `AUTH_REQUIRED`), dans un bandeau au-dessus de la liste quand des téléchargements ont échoué pour cette raison (relancés après le choix) et dans les Réglages ; seuls les navigateurs installés (dossier de profil présent) sont listés ; session illisible (navigateur ouvert) → message clair.
- Playlists : entrées à plat (titre, durée, lien), 1 000 au plus, l'utilisateur coche les éléments et choisit une qualité maximale ou l'audio seul ; chaque élément devient une tâche.
- Option « audio seulement » (MP3 / M4A) en un clic : la boîte de choix s'ouvre sur l'onglet Audio.
- Le module affiche clairement que l'utilisateur est responsable du respect des droits d'auteur (texte court, une fois, à la première ouverture du module ; il rejoindra l'onboarding en Phase 11).

### 7.3 Conversion (FFmpeg)

- Glisser-déposer d'un ou plusieurs fichiers (ou « Choisir des fichiers », sélecteur du système) → `ffprobe -print_format json -show_format -show_streams` (durée, codecs, définition ; pochette d'album ignorée) → choix du format de sortie.
- Préréglages dans `shared/src/presets/` : MP4 (H.264 libopenh264 / AAC), MKV (idem), WEBM (VP9 / Opus), MP3 (libmp3lame), M4A (AAC), WAV (PCM 16 bits), OGG (Vorbis), FLAC ; qualité **Élevée** (définition d'origine) / **Moyenne** (720p au plus) / **Légère** (480p au plus, débits réduits : WhatsApp, data mobile) ; débits par qualité et définition ; **taille estimée** affichée avant de convertir.
- Fichier écrit en `<nom>.part` (format `-f` explicite) puis renommé ; jamais d'écrasement (« nom (1).ext ») ; à côté de l'original ou dans un dossier choisi. Une conversion arrêtée ne reprend pas en cours de route : l'action de la ligne est « Annuler », la relance repart du début.
- Progression via `-progress pipe:1 -nostats` ramenée à la durée de `ffprobe` (99 % au plus avant `progress=end`), temps restant d'après la vitesse.
- 2 conversions simultanées, 1 en mode PC modeste (et `-threads 2`).
- Mode lot ; « Extraire l'audio (MP3) » ; « Relancer les échecs » ; « Ouvrir le dossier » ; historique = liste des tâches du module (filtre « Terminés »).

### 7.4 Découpage

- Lecteur intégré (`<video>` / `<audio>` sur fichier local via protocole personnalisé `<id>-media://` — `kora-media://` avec le nom actuel — enregistré avec `protocol.handle`, déclaré dans la CSP). Schéma standard et sécurisé (`registerSchemesAsPrivileged`, lecture en flux). L'interface ne reçoit que des **adresses opaques** : `<id>-media://media/<jeton>` (fichier accordé) et `<id>-media://thumbs/<jeton>/<n>` (miniature du cache) ; aucun chemin dans l'adresse, toute autre adresse → 404. Lecture par plages (`Range` → 206) pour se positionner n'importe où. Format illisible par le lecteur (AVI, WMV…) : « Aperçu impossible », la timeline et la découpe restent disponibles.
- Timeline : **miniatures** générées par FFmpeg (40 positions régulières, 24 en mode PC modeste ; recherche sur l'image clé avec `-skip_frame nokey`, sinon décodage depuis l'image clé précédente ; hauteur 54 px, 36 px en mode modeste) et **forme d'onde** générée en tableau de pics (`ffmpeg -ac 1 -ar 8000 -f s16le` → 2 000 pics calculés dans le main → dessin en `<canvas>` couleur unie lue dans les tokens). Les deux en cache dans `userData/cache/trimmer/<empreinte chemin + taille + date>`. La tête de lecture n'est animée que pendant la lecture (aucune boucle à l'arrêt) et n'entraîne jamais de nouveau dessin de la forme d'onde.
- Poignées de début/fin (souris ; clavier : flèches ±0,1 s, Maj ±1 s, Page ±10 s, Début/Fin), saisie au centième de seconde (`h:mm:ss.cc`, `mm:ss.cc` ou secondes), raccourcis `I` / `O` / espace (hors champs de saisie et boutons).
- Export rapide (`-ss … -to … -i … -c copy -avoid_negative_ts make_zero`, conteneur d'origine, coupe sur images clés, instantané) ou précis (réencodage : vidéo en MP4 H.264 / AAC qualité « Élevée », audio dans son format s'il fait partie des préréglages, sinon MP3). Fichier « nom (extrait 1h02m03s).ext » à côté de l'original ou dans un dossier choisi, jamais d'écrasement.

### 7.5 Transcription (whisper.cpp)

- Extraction audio en WAV 16 kHz mono via FFmpeg, puis `whisper-cli -m <modèle> -l auto -osrt -ovtt -pp`.
- Choix du modèle avec taille et temps estimé ; téléchargement via BinaryManager.
- 100 % local, aucun envoi en ligne. Message explicite dans l'UI.
- Option « Recaler des sous-titres » : hors périmètre v1 (noter dans PROGRESS comme v1.1).

### 7.6 Fichiers (disque)

- Onglets : **Parcourir** (arborescence par taille), **Trouver** (nom, taille, date, extension), **Doublons** (taille → hash partiel des 64 premiers Ko → hash complet), **Renommer en masse** (règles : préfixe, suffixe, numérotation, remplacer, casse ; **aperçu obligatoire** avant application ; annulation de la dernière opération).
- Le scan tourne dans un **utilityProcess** (`backend/desktop-core/src/workers/disk-scan.ts`) avec `fs.opendir`, envoie des résultats partiels toutes les 300 ms, annulable.
- L'UI affiche l'espace total / utilisé / libre du disque et une **carte proportionnelle** (treemap en blocs de couleurs unies).
- Aucune suppression sans confirmation ; suppression = **corbeille** (`shell.trashItem`), jamais suppression définitive.

### 7.7 Partage local

- Serveur HTTP (`node:http`, pas de framework) lié à l'IP locale, **port aléatoire**, **jeton aléatoire** dans l'URL, arrêté par défaut et démarré à la demande.
- QR code (bibliothèque `qrcode`) contenant l'URL complète.
- Le téléphone ouvre une **petite page web servie par l'app** (`frontend/share-page`, construite puis embarquée dans `desktop-core`, même charte) : télécharger les fichiers proposés, envoyer des fichiers vers le PC.
- Onglets **À envoyer** / **Reçu**, historique, progression des deux côtés.
- Le serveur s'arrête après 30 min d'inactivité. Aucune donnée ne sort du réseau local.

### 7.8 Économie de données (module distinctif)

C'est la signature « contexte africain » de Kora. Il doit être visible, pas caché dans les réglages.

- **Compteur de data** : octets réellement reçus par les tâches réseau (Téléchargements, Médias : écarts successifs de progression pendant une exécution, la partie déjà présente d'un fichier repris n'étant pas comptée) et par l'installation des outils ; totaux par jour local dans la table `data_usage`, écrits toutes les 5 s et à l'arrêt.
- **Budget** : l'utilisateur fixe un budget journalier ou mensuel (ex. « forfait 2 Go »). À 80 % : notification du système et message dans l'interface (une fois par période). À 100 % : **suspension globale** des tâches réseau (en cours remises en attente, aucune ne démarre), avec bouton « Continuer quand même » valable pour la période en cours ; nouvelle période (minuit, début du mois) : budget remis à zéro.
- **Connexion mesurée** : interrupteur manuel. Quand il est actif, pas de mise à jour automatique (yt-dlp), pas de téléchargement de binaire sans accord (première installation toujours confirmée), limite de vitesse dédiée (la plus basse des deux limites s'applique).
- **Heures creuses** : plage horaire (ex. 00 h – 06 h pour les forfaits nuit, la plage peut passer minuit). Les tâches réseau marquées « Plus tard » (bouton de la ligne, colonne `jobs.later`) démarrent seules dans la plage et s'arrêtent (remises en attente, fichier partiel gardé) à la fin ; « Maintenant » retire la marque. Un seul minuteur, réglé sur le prochain changement (minuit, début ou fin de plage) : aucune vérification périodique.
- **Page « Économie de données »** : consommation du jour et du mois, budget (barre de progression), connexion mesurée, heures creuses, graphique des 30 derniers jours en barres pleines (et le même contenu en tableau pour les lecteurs d'écran). Bandeau de suspension (budget ou hors ligne) sur les pages Téléchargements et Médias.
- **Barre d'état** permanente (voir §9.4) : vitesse, data consommée aujourd'hui / budget, état du réseau.

### 7.9 Détection réseau

- Vérification légère toutes les 30 s (10 s quand le réseau est instable ou absent) : état du système (`net.isOnline`), résolution DNS + `HEAD` avec délai de 5 s sur l'API propre (l'adresse du manifeste des binaires tant que l'API n'existe pas, Phase 8). La requête n'est envoyée que si des tâches réseau sont en cours ou en attente, ou si le réseau est déjà dégradé : aucune data consommée au repos. Un échec est confirmé 2 s plus tard. États : `online`, `unstable` (échecs intermittents), `offline` (deux échecs consécutifs). Nouvelle vérification au retour de veille.
- Hors ligne : les tâches réseau passent en attente (suspension globale `offline`) et reprennent seules au retour du réseau ; les tâches Médias en échec réseau des 10 dernières minutes sont relancées.

---

## 8. Mode PC modeste

Activé automatiquement si RAM ≤ 4 Go ou ≤ 2 cœurs logiques, modifiable dans les réglages.

- Animations désactivées.
- Lots IPC toutes les 1 000 ms.
- Miniatures de timeline réduites.
- Concurrence de conversion / transcription forcée à 1.
- Modèle Whisper « tiny » proposé par défaut.

---

## 9. Design system

### 9.1 Principes

1. **Aucun dégradé, nulle part.** Pas de `linear-gradient`, `radial-gradient`, `conic-gradient`, `repeating-*-gradient`, pas de `<linearGradient>` / `<radialGradient>` en SVG, pas de `createLinearGradient` en canvas. Contrôlé par Stylelint et par `scripts/check-no-gradient.mjs` en CI.
2. **Aplats de couleur, bordures fines, contrastes nets.** Pas de glassmorphism, pas de `backdrop-filter`, pas d'ombres floues larges. La profondeur vient des **surfaces étagées** et des **bordures de 1 px**.
3. **Identité inspirée des matières et des motifs d'Afrique de l'Ouest**, interprétés de façon moderne et sobre : couleurs de terre, d'indigo, de coton écru ; motifs géométriques originaux inspirés du bogolan et du tissage, utilisés avec parcimonie.
4. **Performance d'abord** : uniquement `transform` et `opacity` pour les animations, durées de 120 à 180 ms, `prefers-reduced-motion` respecté.
5. **Lisibilité sur écrans médiocres** : contraste AA minimum, tailles généreuses, chiffres tabulaires.

### 9.2 Couleurs (tokens)

```css
/* frontend/design-system/tokens.css */
:root,
:root[data-theme='dark'] {
  --bg:            #15120F; /* charbon chaud */
  --surface-1:     #1D1915;
  --surface-2:     #26211C;
  --surface-3:     #302922;
  --border:        #3B332B;
  --border-strong: #52473C;
  --text:          #F2EBE1; /* coton écru */
  --text-muted:    #ADA090;
  --text-faint:    #7D7164;

  --accent:        #D2603F; /* latérite du Fouta */
  --accent-hover:  #E0714F;
  --accent-text:   #1A0F0A;
  --indigo:        #6E8BD1; /* teinture indigo — liens, info, sélection */
  --success:       #5FA36B; /* feuille */
  --warning:       #E0AE4A; /* mil, ocre */
  --danger:        #D9534A;

  --focus-ring:    #E0AE4A;
  --overlay:       rgb(0 0 0 / 0.55); /* voile opaque des boîtes de dialogue */
}

:root[data-theme='light'] {
  --bg:            #F3EDE3;
  --surface-1:     #FAF6F0;
  --surface-2:     #EFE7DB;
  --surface-3:     #E5DACB;
  --border:        #D8CBB8;
  --border-strong: #BFAE97;
  --text:          #1D1915;
  --text-muted:    #5F5447;
  --text-faint:    #8A7D6D;

  --accent:        #A8432A;
  --accent-hover:  #933924;
  --accent-text:   #FFFFFF;
  --indigo:        #2F4A8A;
  --success:       #2F7A3E;
  --warning:       #9A6A10;
  --danger:        #B0352D;

  --focus-ring:    #2F4A8A;
  --overlay:       rgb(0 0 0 / 0.55);
}
```

Le thème « Automatique » suit `nativeTheme.shouldUseDarkColors`. Toute couleur utilisée dans un composant **doit** venir d'un token ; aucune couleur en dur en dehors de `tokens.css` :

- CSS : Stylelint `color-no-hex`, `color-named: never` et `function-disallowed-list` (`rgb`, `rgba`, `hsl`, `hsla`, tous les `*-gradient`) sur tout `frontend/` sauf `tokens.css` ;
- TS, TSX, SVG, HTML : `scripts/check-no-hardcoded-colors.mjs` (les SVG utilisent `currentColor`).

Seule exception hors `frontend/` : la couleur de fond de la fenêtre Electron avant le premier rendu (`shared/src/theme.ts`), dont un test vérifie qu'elle reste identique à `--bg` dans `tokens.css`.

### 9.3 Typographie, espaces, formes

- Polices **embarquées localement** (aucune requête réseau), licence OFL :
  - Titres : **Bricolage Grotesque** (600, 700) ;
  - Texte et interface : **Manrope** (400, 500, 600, 700) ;
  - Chiffres (vitesses, tailles, durées) : **JetBrains Mono** (500), `font-variant-numeric: tabular-nums`.
- Échelle : 12 / 13 / 14 (base) / 16 / 20 / 26 / 34 px.
- Espacements : base 4 px → 4, 8, 12, 16, 24, 32, 48.
- Rayons : 4 px (champs, badges), 8 px (cartes, boîtes de dialogue). Pas de pilules sauf badges d'état.
- Bordures : 1 px `--border` ; focus : contour 2 px `--focus-ring` décalé de 2 px.

### 9.4 Mise en page (signature de l'application)

```
┌───────────────────────────────────────────────────────────────┐
│ Barre de titre personnalisée (36 px) — glissable, boutons OS  │
├──────────────┬────────────────────────────────────────────────┤
│ Rail de      │ En-tête de page : titre + phrase d'aide         │
│ navigation   │                    + action principale à droite │
│ 224 px       ├────────────────────────────────────────────────┤
│ (repliable   │                                                │
│  à 64 px)    │ Contenu du module                              │
│              │                                                │
│ Groupes :    │                                                │
│ TÉLÉCHARGER  │                                                │
│ OUTILS       │                                                │
│ APPAREIL     │                                                │
│ ───────      │                                                │
│ Licence      │                                                │
│ Réglages     │                                                │
├──────────────┴────────────────────────────────────────────────┤
│ Barre d'état (28 px) : ● En ligne · ↓ 1,2 Mo/s · 3 actives ·  │
│ Data aujourd'hui 640 Mo / 2 Go · Heures creuses 00:00–06:00   │
└───────────────────────────────────────────────────────────────┘
```

- **Rail de navigation avec libellés** (pas seulement des icônes), groupés : *Télécharger* (Téléchargements, Médias), *Outils* (Convertir, Découper, Transcrire), *Appareil* (Fichiers, Partage), puis *Économie de données*, *Licence*, *Réglages*, *Aide*.
- **Liseré à motif** : une bande verticale de 6 px sur le bord droit du rail, motif géométrique SVG original (losanges et chevrons inspirés du bogolan), une seule couleur (`--border-strong`). C'est l'élément d'identité visuelle ; il n'est utilisé qu'à cet endroit et dans les états vides.
- **Barre d'état permanente** en bas : c'est l'élément fonctionnel distinctif (data et réseau toujours visibles).
- **Palette de commandes** `Ctrl+K` : aller à un module, coller un lien, ouvrir un réglage.
- **États vides** : illustration plate originale (aplats, 2 à 3 couleurs de tokens), une phrase d'aide, un bouton principal. Jamais d'écran vide sans action.
- Boîtes de dialogue : surface `--surface-2`, bordure `--border-strong`, aucun flou derrière, voile opaque `var(--overlay)`.
- Barres de progression : **aplat** `--accent` sur piste `--surface-3`, hauteur 6 px ; pas de rayures (les rayures CSS sont des dégradés).

### 9.5 Composants à construire en Phase 0

`TitleBar`, `NavRail`, `StatusBar` (mise en page, dans `desktop-ui/src/app/layout`), `PageHeader`, `Button` (primary, secondary, ghost, danger ; tailles sm/md), `IconButton`, `Input`, `Textarea`, `Select`, `Checkbox`, `Switch`, `Tabs`, `Dialog`, `Toast`, `Tooltip`, `Badge`, `ProgressBar`, `DropZone`, `EmptyState`, `VirtualTable`, `Kbd`, `CommandPalette`, `Pattern` (motif SVG).

Chaque composant : CSS Module, tokens uniquement, navigation clavier, `aria-*` correct, une page de démonstration interne (`/dev/components`, accessible uniquement en développement).

### 9.6 Langue et ton

- Français clair et direct, tutoiement **non**, vouvoiement **oui**.
- Toujours afficher les tailles **avant** un téléchargement (« 83 Mo à télécharger »).
- Messages d'erreur actionnables : ce qui s'est passé + quoi faire (« Le disque D: est plein. Libérez de l'espace ou choisissez un autre dossier. »).
- Formats : `1,2 Mo/s`, `640 Mo`, `1 h 05 min`, séparateur décimal virgule.

---

## 10. Licences et offres

### 10.1 Offres (valeurs dans `shared/src/entitlements.ts`, modifiables)

| Droit | Gratuit | PRO |
|---|---|---|
| Téléchargements simultanés | 2 | 8 |
| Segments par téléchargement | 8 | 32 |
| Conversions / découpes | 15 par mois | illimitées |
| Transcription | modèle tiny, 10 min par fichier | tous modèles, illimitée |
| Playlists | 20 éléments max | illimitées |
| Heures creuses, budget data | oui | oui |
| Partage local | oui | oui |

Règle produit : **les fonctions d'économie de données restent gratuites**. Ce sont elles qui font adopter l'application.

### 10.2 Format du jeton

- Clé lisible remise à l'utilisateur : `<PRÉFIXE>-XXXX-XXXX-XXXX-XXXX` (base32 Crockford ; préfixe `brand.licenseKeyPrefix`, soit `KORA` aujourd'hui). Stockée **hachée** (SHA-256) côté serveur.
- À l'activation, le serveur renvoie un **jeton signé Ed25519** :

```ts
interface LicenseToken {
  lid: string;          // id licence
  plan: 'pro';
  device: string;       // hash(machineId + sel de l'app)
  iat: number;          // émis le
  exp: number | null;   // null = à vie
  refreshBefore: number;// date limite de revalidation
}
// stocké : base64url(payload) + '.' + base64url(signature)
```

- La **clé publique** est embarquée dans l'app ; la vérification se fait **hors ligne**.
- **Tolérance hors ligne : 21 jours** entre deux revalidations (contexte de connexions intermittentes). Passé ce délai : retour au mode Gratuit, sans perte de données, avec message clair.
- 1 licence = 1 appareil. Transfert possible via « Désactiver sur cet appareil » (limite : 1 transfert par 30 jours).
- Identifiant d'appareil : identifiant de la machine (`MachineGuid` du registre sous Windows, `/etc/machine-id` sous Linux), haché (SHA-256) avec un sel propre à l'app ; à défaut, identifiant aléatoire conservé dans le dossier de l'application.

### 10.3 API (backend/api, NestJS)

| Méthode | Route | Rôle |
|---|---|---|
| POST | `/checkout` | Crée une commande, renvoie l'URL de paiement |
| POST | `/webhooks/payment` | Reçoit la confirmation du prestataire (signature vérifiée), crée la licence, envoie la clé par e-mail |
| POST | `/licenses/activate` | `{ key, device, appVersion }` → jeton signé |
| POST | `/licenses/refresh` | Jeton actuel → nouveau jeton |
| POST | `/licenses/deactivate` | Libère l'appareil |
| POST | `/licenses/recover/request` | E-mail → code à 6 chiffres |
| POST | `/licenses/recover/verify` | Code → **nouvelle** clé (l'ancienne cesse de fonctionner, les appareils activés le restent), affichée et envoyée par e-mail |
| GET  | `/releases/latest` | Version publiée, tailles et URL par plateforme / architecture (lu par la page Télécharger du site) |
| GET  | `/checkout/done` | Page de retour après paiement (« la clé arrive par e-mail ») |
| GET  | `/health` | Supervision |

- Tables : `customers`, `orders`, `payments`, `licenses`, `activations`, `otp_codes`, `audit_logs`, `releases`.
- Prestataire de paiement derrière une **interface `PaymentProvider`** (créer un paiement, vérifier un webhook) pour pouvoir changer de prestataire mobile money sans toucher au reste. Implémentation : **CinetPay** (API v2, notification signée `x-token`, statut et montant relus auprès de CinetPay avant de créer la licence). Prix : `proPrice` dans `shared/src/entitlements.ts` (75 000 GNF, à vie).
- Schémas des requêtes et réponses partagés avec le desktop : `shared/src/api.ts` (zod).
- Développement et tests en local : PostgreSQL et Mailpit dans Docker (`backend/api/docker-compose.yml`).
- Limitation de débit sur toutes les routes publiques, codes OTP valables 10 min, 5 essais max.
- La clé privée Ed25519 n'est jamais dans le dépôt (variable d'environnement / gestionnaire de secrets).

### 10.4 Côté desktop

- `backend/desktop-core/src/core/license/` (logique) et `frontend/desktop-ui/src/features/license/` (écran) : stockage du jeton (`safeStorage` d'Electron), vérification au démarrage, revalidation en arrière-plan (au démarrage puis toutes les 6 h) si en ligne et `refreshBefore` dans moins de 7 jours ; jeton refusé par le serveur (révoqué) → effacé, retour au Gratuit.
- `EntitlementService` dans le main : **seul** endroit qui répond à « l'utilisateur a-t-il le droit de… ». Les handlers IPC l'appellent et renvoient `LIMIT_REACHED` ou `LICENSE_REQUIRED` ; l'UI affiche alors une invitation PRO sobre (jamais de pop-up agressive).
- Compteurs mensuels gratuits stockés en base (table `monthly_usage`).
- Hors paquet seulement (développement, tests) : `APP_API_URL`, `APP_LICENSE_PUBLIC_KEY`, `APP_CLOCK_OFFSET_DAYS`.

---

## 11. Site vitrine (frontend/site, Next.js)

Pages : Accueil, Fonctionnalités, Télécharger (détection de l'OS, liens par architecture, tailles, versions lues depuis l'API), Tarifs, Paiement (formulaire → `/checkout`, retour sur `/<langue>/checkout/done/`), Retrouver ma clé, Guide de l'extension, Confidentialité, CGU, Contact. En français (`/fr/…`) et en anglais (`/en/…`), mêmes adresses dans les deux langues, `/` renvoie vers la langue du navigateur.

- **Export statique** (`output: 'export'`) servi par n'importe quel hébergeur ; CSS inclus dans chaque page ; textes dans `frontend/site/content/{fr,en}.ts` (aucun texte en dur dans les composants).
- **Aucun moteur JavaScript** : après `next build`, `scripts/strip-runtime.mjs` retire les scripts de Next.js et de React (la construction échoue s'il en reste). L'interactivité vient de petits **îlots** (`frontend/site/islands/*.ts`, compilés par esbuild dans `public/islands/`, ~5 Ko au total) qui s'attachent aux formulaires déjà rendus côté serveur ; textes et classes CSS transmis par un bloc JSON de la page.
- Le navigateur appelle l'API (`NEXT_PUBLIC_API_URL` à la construction, sinon `brand.urls.api`) ; l'API autorise la seule origine du site (`SITE_URL`, CORS). Tant que l'API est sur un domaine `.invalid`, paiement et récupération affichent « pas encore ouvert » et la page Télécharger « aucune version publiée », sans requête.
- Vérifications : `pnpm lighthouse:site` (Lighthouse mobile ≥ 90 sur chaque page, Chromium de Playwright, site servi compressé en local) et `pnpm test:e2e:site` (parcours d'achat contre le serveur de licences de test).

- Utilise le paquet `frontend/design-system` (mêmes tokens et composants que l'app), aucun dégradé, polices auto-hébergées.
- Page légère : objectif < 200 Ko de JS sur l'accueil (atteint : aucun script sur l'accueil), images en AVIF/WebP, optimisée pour la 3G.
- La politique de confidentialité doit refléter **exactement** les données réellement collectées (à l'achat : e-mail seul — le numéro de mobile money est saisi chez CinetPay et ne nous parvient pas ; identifiant d'appareil haché à l'activation ; aucune télémétrie, aucun cookie).

---

## 12. Extension navigateur (Phase 10)

- Dossier `frontend/browser-extension/`. Manifest V3, Chrome / Edge / Firefox, TypeScript sans bibliothèque compilé par esbuild (`pnpm build:extension` → `dist/chromium`, `dist/firefox`) ; manifeste et textes (`_locales` fr / en) générés depuis `brand.ts` ; charte du design system copiée.
- Popup : « Envoyer cette page », liste des vidéos, sons, fichiers et magnets repérés sur la page (script injecté à la demande, `activeTab` + `scripting` : aucune permission sur tous les sites) ; menus contextuels « Envoyer … » (lien, vidéo ou son, page).
- Communique **uniquement en local** avec l'app : serveur HTTP sur `127.0.0.1:47823` (`EXTENSION_PORT`, `shared/src/extension-values.ts`), routes `GET /v1/hello` et `POST /v1/send`, code d'association de 20 caractères (`userData/extension-token`) affiché dans Réglages → Intégration navigateurs et saisi une fois dans l'extension. Refus de toute requête sans le code, venant d'une page web (`Origin` http(s)) ou visant un autre nom que 127.0.0.1 (`Host`) ; aucun en-tête CORS.
- Lien reçu : fichier direct ou magnet → Téléchargements (boîte « Ajouter des liens » / Torrent pré-remplie) ; autre page → Médias (analyse et boîte de choix de qualité) ; fenêtre ramenée au premier plan ; rien ne démarre sans confirmation.
- Bouton « Télécharger avec <nom> » sur les vidéos : désactivé par défaut, activé dans le popup avec l'autorisation facultative « tous les sites » ; script de contenu enregistré dynamiquement, bouton rond en haut à gauche des vidéos d'au moins 240 × 135 px (Shadow DOM, libellé au survol, « × » pour le masquer) ; un clic réel (`isTrusted`) affiche les qualités données par `POST /v1/analyze` ; choisir une qualité appelle `POST /v1/download`, qui crée la tâche et ouvre une petite fenêtre de progression native (`#/progress/<tâche>` : pourcentage, octets, vitesse, temps restant, pause / reprise / annulation, ouverture à la fin). Adresse analysée : la source si c'est un fichier, sinon la page (YouTube : vidéo seule, sans la playlist).
- L'application embarque l'extension construite (`resources/browser-extension`) ; Réglages ouvre son dossier pour l'installation.
- L'extension n'envoie aucune donnée de navigation ailleurs.

---

## 13. Mises à jour, packaging, publication

- electron-builder : Windows **NSIS** + **portable** (x64, ia32), Linux **.deb** + **AppImage** (x64, arm64).
- `scripts/fetch-binaries.mjs` télécharge aria2 pour chaque cible et vérifie son SHA-256 avant le build.
- electron-updater avec fournisseur générique (serveur propre), **mises à jour différentielles** (blockmap) ; la taille est affichée et l'utilisateur choisit quand installer ; rien d'automatique sur connexion mesurée.
- Signature de code Windows : prévue, à configurer dès qu'un certificat est disponible (consigné dans DECISIONS).
- Les cibles Linux (.deb, AppImage) se construisent sur Linux (outils absents sous Windows) : `build:desktop` construit les cibles de la plateforme courante.

---

## 14. Budgets de performance (critères d'acceptation)

| Mesure | Cible |
|---|---|
| Démarrage à froid jusqu'à l'interface utilisable | < 2,5 s sur PC 4 Go / HDD |
| Mémoire au repos (tous processus Electron) | < 250 Mo |
| Liste de 1 000 tâches actives | défilement fluide, aucune image > 50 ms |
| Taille installateur Windows x64 | < 110 Mo |
| Bundle JS initial de `desktop-ui` | < 400 Ko (modules chargés via `React.lazy`) |
| CPU de l'app au repos | ≈ 0 % (aucun polling quand rien n'est actif) |

Chaque module est chargé à la demande (`React.lazy` par route). Aucun polling ne tourne quand aucune tâche n'est active.

---

## 15. Tests et qualité

- Vitest : parsers de progression (aria2, yt-dlp, ffmpeg, whisper), EntitlementService, vérification de jeton, règles de renommage, formats.
- Playwright (Electron) : démarrage, ajout d'un téléchargement HTTP (serveur de test local), pause/reprise, conversion d'un petit fichier de test, changement de thème.
- Script `pnpm check:all` = lint + stylelint + check-no-gradient + check-no-hardcoded-colors + typecheck + tests unitaires. **Doit passer avant de cocher une tâche.**
- `pnpm test:e2e` (Playwright, nécessite un build) est lancé avant de cocher les critères de fin de chaque phase.

---

## 16. Ordre de développement

L'ordre détaillé avec cases à cocher et critères de fin est dans `docs/PROGRESS.md`. Résumé :

0. Socle (monorepo, Electron sécurisé, IPC, DB, design system, i18n, qualité)
1. BinaryManager
2. JobQueue + ProcessRunner
3. Téléchargements (aria2)
4. Médias (yt-dlp)
5. Conversion
6. Découpage
7. Économie de données + détection réseau + barre d'état complète
8. Licences (desktop + API NestJS + paiement)
9. Site vitrine
10. Extension navigateur
11. Partage local
12. Fichiers (disque)
13. Transcription
14. Packaging, mises à jour, publication v1.0
