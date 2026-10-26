# Instructions pour Claude Code — projet Kora

## À faire au début de CHAQUE session
1. Lire `docs/ARCHITECTURE.md` en entier (source de vérité).
2. Lire `docs/PROGRESS.md` et identifier la phase en cours et la prochaine case non cochée.
3. Lire `docs/DECISIONS.md`.
4. Annoncer en une phrase ce qui va être fait dans la session.

## Règles de travail
- **Une phase à la fois, dans l'ordre.** Ne jamais commencer une phase tant que tous les « Critères de fin » de la précédente ne sont pas cochés.
- **Ne sauter aucune case.** Si une tâche est impossible ou bloquée, la déplacer dans « Reporté » de sa phase avec la raison, et prévenir l'utilisateur. Ne jamais la supprimer.
- Cocher une case **uniquement** après : contrôles statiques au vert (`pnpm lint`, `pnpm stylelint`, `pnpm check:gradient`, `pnpm check:colors`, `pnpm typecheck`) + tests unitaires **du paquet ou module de la phase** + vérification réelle du comportement. Mettre à jour la ligne « Phase en cours ». Les « Critères de fin » exigent aussi les tests de bout en bout **du module de la phase** au vert. À la demande du porteur du projet, `pnpm check:all` complet (tous les tests unitaires du dépôt) et la suite complète `pnpm test:e2e` ne sont lancés qu'une fois, à la fin de toutes les phases (Phase 14).
- Aucune simulation : pas de fausse progression, pas de données factices dans l'UI finale (sauf celles explicitement autorisées et marquées dans PROGRESS), pas de `TODO` silencieux. Tout `TODO` laissé dans le code est aussi listé dans PROGRESS.
- Toute décision non couverte par l'architecture : choisir l'option la plus simple et sûre, l'écrire dans `docs/DECISIONS.md` (date, décision, raison) **avant** de coder.
- Petits commits, message en français : `phase-3: reprise des téléchargements après plantage d'aria2`.
- Code (identifiants, noms de fichiers) en anglais ; textes visibles, docs et commits en français.

## Interdits absolus
- **Tout dégradé** : `linear-gradient`, `radial-gradient`, `conic-gradient`, `repeating-*-gradient`, `<linearGradient>`, `<radialGradient>`, `createLinearGradient`, `createRadialGradient`. Y compris pour les barres de progression, fonds, boutons, graphiques.
- `backdrop-filter`, glassmorphism, ombres floues larges.
- Couleurs en dur (hex, `rgb()`, `hsl()`, couleurs nommées) hors de `frontend/design-system/tokens.css`.
- Bibliothèques UI lourdes (MUI, Ant Design, Chakra), Tailwind.
- `nodeIntegration: true`, `contextIsolation: false`, `shell: true`, commandes construites par concaténation de chaînes.
- Chargement de ressources distantes dans le frontend (polices, images, scripts).
- Copier du code, des textes, icônes ou images d'Atongo ou de tout produit commercial. Code Motrix (MIT) seulement avec notice conservée dans `THIRD_PARTY_NOTICES.md`.
- Le nom « Kora » en dur dans le code ailleurs que dans `shared/src/brand.ts` (identifiants visibles calculés depuis `brand.ts`, identifiants internes neutres : `window.bridge`, `APP_UI_URL`, `@app/*`).
- Travailler sur ce qui est « Hors périmètre v1 » (Android, VPN, point d'accès Wi-Fi, macOS).

## Organisation du code
- `frontend/` = tout ce qui s'affiche ; `backend/` = tout ce qui traite et stocke ; `shared/` = types et règles communs.
- Respecter les règles de dépendance du §3.1 de l'architecture : le frontend n'importe **jamais** le backend (et inversement). Le frontend du desktop passe uniquement par `window.bridge` ; le site passe uniquement par HTTP vers `backend/api`.
- Une nouvelle fonctionnalité de module touche toujours trois endroits : `backend/desktop-core/src/modules/<module>`, `frontend/desktop-ui/src/features/<module>`, et le contrat dans `shared/src/ipc/contract.ts`.

## Qualité attendue
- TypeScript strict, aucun `any` non justifié.
- Chaque handler IPC : entrée et sortie validées par zod via le contrat partagé.
- Chaque parser de progression a des tests Vitest avec de vraies sorties d'outil en exemples.
- Respect des budgets de performance (§14) : vérifier après chaque phase touchant l'UI.
- Accessibilité : navigation clavier complète, focus visible, contraste AA.

## En cas de doute
Demander à l'utilisateur plutôt que deviner, surtout pour : choix du prestataire de paiement, domaine et hébergement, valeurs des offres Gratuit/PRO, textes juridiques.
