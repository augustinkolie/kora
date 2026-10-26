// Interdits du design system (§9.1, §9.2) : aucun dégradé, aucun flou d'arrière-plan,
// aucune couleur en dur hors de frontend/design-system/tokens.css.
const gradients = [
  'linear-gradient',
  'radial-gradient',
  'conic-gradient',
  'repeating-linear-gradient',
  'repeating-radial-gradient',
  'repeating-conic-gradient',
  '/gradient/i',
];

module.exports = {
  extends: ['stylelint-config-standard'],
  // Fichiers construits (dont la copie de tokens.css dans share-page/dist) : jamais contrôlés.
  ignoreFiles: [
    '**/dist/**',
    '**/release/**',
    '**/node_modules/**',
    '**/.next/**',
    'frontend/site/out/**',
    '**/.lighthouse/**',
  ],
  rules: {
    'function-disallowed-list': [
      ...gradients,
      'rgb',
      'rgba',
      'hsl',
      'hsla',
      'hwb',
      'lab',
      'lch',
      'oklab',
      'oklch',
      'color',
    ],
    'property-disallowed-list': ['backdrop-filter', '-webkit-backdrop-filter'],
    'declaration-property-value-disallowed-list': {
      '/^(background|background-image|mask|mask-image|border-image|list-style-image)$/': [
        '/gradient/i',
      ],
    },
    'color-no-hex': true,
    'color-named': 'never',
    // CSS Modules : classes en camelCase.
    'selector-class-pattern': [
      '^[a-z][a-zA-Z0-9]*$|^visually-hidden$',
      { message: 'Classe en camelCase attendue' },
    ],
    'keyframes-name-pattern': '^[a-z][a-zA-Z0-9]*$',
    'value-keyword-case': ['lower', { camelCaseSvgKeywords: false, ignoreKeywords: ['/^[A-Z]/'] }],
    'font-family-name-quotes': 'always-where-recommended',
    // Les tokens sont regroupés par blocs séparés d'une ligne vide.
    'custom-property-empty-line-before': null,
    'alpha-value-notation': 'number',
  },
  overrides: [
    {
      files: ['frontend/design-system/tokens.css'],
      rules: {
        'color-no-hex': null,
        'function-disallowed-list': gradients,
        'color-hex-length': null,
      },
    },
    {
      // Généré par scripts/sync-fonts.mjs.
      files: ['frontend/design-system/fonts.css'],
      rules: { 'comment-empty-line-before': null, 'font-family-name-quotes': null },
    },
  ],
};
