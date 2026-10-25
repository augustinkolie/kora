# Notices des composants tiers

Ce fichier est complété à chaque ajout d'un composant distribué avec l'application. Version complète exigée en Phase 14 (binaires et dépendances npm).

## Polices (embarquées dans `frontend/design-system/fonts/`)

| Police              | Licence                   | Source                                     |
| ------------------- | ------------------------- | ------------------------------------------ |
| Bricolage Grotesque | SIL Open Font License 1.1 | https://github.com/ateliertriay/bricolage  |
| Manrope             | SIL Open Font License 1.1 | https://github.com/sharanda/manrope        |
| JetBrains Mono      | SIL Open Font License 1.1 | https://github.com/JetBrains/JetBrainsMono |

Les textes de licence sont copiés à côté des fichiers (`*-LICENSE.txt`).

## Bibliothèques incluses dans l'application (Phase 0)

| Bibliothèque                             | Licence |
| ---------------------------------------- | ------- |
| Electron                                 | MIT     |
| React, React DOM                         | MIT     |
| React Router                             | MIT     |
| Zustand                                  | MIT     |
| i18next, react-i18next                   | MIT     |
| lucide-react                             | ISC     |
| @tanstack/react-virtual                  | MIT     |
| zod                                      | MIT     |
| better-sqlite3 (SQLite : domaine public) | MIT     |

## Binaires externes

### Embarqué dans l'installateur

| Binaire                              | Version | Licence                              | Sources                                                                               |
| ------------------------------------ | ------- | ------------------------------------ | ------------------------------------------------------------------------------------- |
| aria2 (Windows)                      | 1.37.0  | GPL-2.0-or-later (exception OpenSSL) | https://github.com/aria2/aria2                                                        |
| aria2 (Linux, build statique abcfy2) | 1.37.0  | GPL-2.0-or-later                     | https://github.com/aria2/aria2 — build : https://github.com/abcfy2/aria2-static-build |

### Téléchargés à la demande, avec l'accord de l'utilisateur

| Binaire                     | Version    | Licence           | Sources                                                            |
| --------------------------- | ---------- | ----------------- | ------------------------------------------------------------------ |
| FFmpeg (build LGPL de BtbN) | 8.1.3      | LGPL-2.1-or-later | https://ffmpeg.org — build : https://github.com/BtbN/FFmpeg-Builds |
| yt-dlp                      | 2026.10.21 | Unlicense         | https://github.com/yt-dlp/yt-dlp                                   |
| whisper.cpp                 | b5454      | MIT               | https://github.com/ggml-org/whisper.cpp                            |

URL exactes et empreintes SHA-256 : `backend/desktop-core/resources/binaries/manifest.json`.
