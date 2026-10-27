// Règles de qualité et de dépendances entre dossiers (§3.1 de docs/ARCHITECTURE.md).
import js from '@eslint/js';
import importPlugin from 'eslint-plugin-import';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const nodeBuiltins = [
  'assert',
  'buffer',
  'child_process',
  'cluster',
  'crypto',
  'dgram',
  'dns',
  'events',
  'fs',
  'fs/promises',
  'http',
  'http2',
  'https',
  'net',
  'os',
  'path',
  'process',
  'readline',
  'stream',
  'tls',
  'url',
  'util',
  'v8',
  'vm',
  'worker_threads',
  'zlib',
];

const forbidNode = {
  paths: [
    ...nodeBuiltins.map((name) => ({ name, message: 'Module Node interdit ici (§3.1).' })),
    { name: 'electron', message: 'Electron est réservé à backend/desktop-core (§3.1).' },
  ],
  patterns: [{ group: ['node:*'], message: 'Module Node interdit ici (§3.1).' }],
};

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/release/**',
      '**/test-results/**',
      'frontend/design-system/fonts/**',
      'frontend/site/.next/**',
      'frontend/site/out/**',
      'frontend/site/.lighthouse/**',
      'frontend/site/public/islands/**',
      'frontend/browser-extension/dist/**',
      'frontend/site/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strict,
  {
    plugins: { import: importPlugin },
    settings: {
      'import/resolver': { node: { extensions: ['.ts', '.tsx', '.js', '.mjs', '.json'] } },
    },
    languageOptions: { ecmaVersion: 2023, sourceType: 'module' },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      eqeqeq: ['error', 'always'],
      'no-console': ['error', { allow: ['warn', 'error'] }],
      // Dépendances entre dossiers : le frontend n'importe jamais le backend, et inversement.
      'import/no-restricted-paths': [
        'error',
        {
          zones: [
            {
              target: './frontend',
              from: './backend',
              message: 'Le frontend ne doit jamais importer le backend (§3.1).',
            },
            {
              target: './backend',
              from: './frontend',
              message: 'Le backend ne doit jamais importer le frontend (§3.1).',
            },
            {
              target: './backend/api',
              from: './backend/desktop-core',
              message: 'L’API ne dépend pas du desktop (§3.1).',
            },
            {
              target: './shared',
              from: ['./frontend', './backend'],
              message: '`shared` ne dépend de rien d’autre (§3.1).',
            },
          ],
        },
      ],
    },
  },
  // Frontend : navigateur, React, ni Node ni Electron, ni paquets backend.
  {
    files: ['frontend/**/*.{ts,tsx}'],
    ignores: ['frontend/**/vite.config.ts', 'frontend/**/vitest.config.ts'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'no-restricted-imports': [
        'error',
        {
          ...forbidNode,
          paths: [
            ...forbidNode.paths,
            {
              name: '@app/shared',
              allowTypeImports: true,
              message:
                'Valeurs : importez un sous-module sans zod (@app/shared/brand, @app/shared/settings-values) pour garder le bundle léger (§14).',
            },
          ],
          patterns: [
            ...forbidNode.patterns,
            {
              group: ['@app/desktop-core', '@app/desktop-core/*', '@app/api', '@app/api/*'],
              message: 'Le frontend ne doit jamais importer le backend (§3.1).',
            },
          ],
        },
      ],
    },
  },
  // Outils du site vitrine (serveur local, Lighthouse, tests de bout en bout) : exécutés par Node,
  // jamais livrés aux visiteurs.
  {
    files: [
      'frontend/site/scripts/**/*.mjs',
      'frontend/site/e2e/**/*.ts',
      'frontend/site/*.config.ts',
      'frontend/browser-extension/test/**/*.ts',
    ],
    languageOptions: { globals: globals.node },
    rules: {
      'no-restricted-imports': 'off',
      'no-console': 'off',
    },
  },
  // Aucun texte visible en dur dans les composants de l'application ni du site : tout passe par
  // les dictionnaires (i18n de l'application, content/ du site).
  {
    files: [
      'frontend/desktop-ui/src/**/*.tsx',
      'frontend/site/app/**/*.tsx',
      'frontend/site/components/**/*.tsx',
    ],
    ignores: ['frontend/desktop-ui/src/dev/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXText[value=/\\p{L}/u]',
          message: 'Texte visible en dur : utilisez t() (i18n).',
        },
        {
          selector:
            'JSXAttribute[name.name=/^(aria-label|title|placeholder|alt|label|description|hint|content)$/] > Literal[value=/\\p{L}/u]',
          message: 'Texte visible en dur : utilisez t() (i18n).',
        },
      ],
    },
  },
  // Les composants du design system ne contiennent aucun texte : libellés reçus en props.
  {
    files: ['frontend/design-system/components/**/*.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXText[value=/\\p{L}/u]',
          message: 'Aucun texte dans le design system : passez-le en props.',
        },
      ],
    },
  },
  // shared : chargé par le frontend comme par le backend, aucune API propre à Node ou au navigateur.
  {
    files: ['shared/src/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          ...forbidNode,
          paths: [
            ...forbidNode.paths,
            { name: 'react', message: 'React interdit dans shared (§3.1).' },
          ],
          patterns: [
            ...forbidNode.patterns,
            { group: ['@app/*'], message: '`shared` ne dépend d’aucun autre paquet (§3.1).' },
          ],
        },
      ],
    },
  },
  // Backend du desktop : Node + Electron, jamais le frontend.
  {
    files: [
      'backend/**/*.ts',
      'scripts/**/*.mjs',
      'frontend/share-page/**/*.mjs',
      'frontend/browser-extension/*.mjs',
      '**/*.config.{ts,mjs}',
      '**/vite.config.ts',
      '**/vitest.config.ts',
    ],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['backend/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@app/desktop-ui', '@app/design-system', '@app/site', '@app/share-page'],
              message: 'Le backend ne doit jamais importer le frontend (§3.1).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['**/*.cjs'],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  {
    files: ['scripts/**/*.mjs', 'frontend/share-page/**/*.mjs', 'frontend/browser-extension/*.mjs'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/test/**', '**/e2e/**'],
    rules: { '@typescript-eslint/no-non-null-assertion': 'off', 'no-restricted-syntax': 'off' },
  },
);
