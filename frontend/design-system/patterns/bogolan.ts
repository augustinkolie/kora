/**
 * Motif original inspiré du bogolan et du tissage : losanges pleins alternés avec des chevrons.
 * Une seule couleur (currentColor), dessiné sur une tuile de 6 × 18 unités, répétée verticalement.
 */
export const bogolanTile = {
  width: 6,
  height: 18,
  paths: [
    // Losange
    'M3 1 L5.5 4 L3 7 L0.5 4 Z',
    // Chevron
    'M0.5 10 L3 12.5 L5.5 10 L5.5 11.6 L3 14.1 L0.5 11.6 Z',
    // Point
    'M2.2 16 h1.6 v1.6 h-1.6 Z',
  ],
} as const;
