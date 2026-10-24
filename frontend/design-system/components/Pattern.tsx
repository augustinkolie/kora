import { useId } from 'react';
import { bogolanTile } from '../patterns/bogolan';

export interface PatternProps {
  className?: string;
  /** Échelle de la tuile en pixels par unité. */
  scale?: number;
}

/**
 * Motif géométrique original (losanges et chevrons inspirés du bogolan), une seule couleur :
 * `currentColor`. Utilisé uniquement pour le liseré du rail et les états vides (§9.4).
 */
export function Pattern({ className, scale = 1 }: PatternProps) {
  // Identifiant utilisable tel quel dans `url(#…)`.
  const id = `pattern-${useId().replace(/[^\w-]/g, '')}`;
  const { width, height, paths } = bogolanTile;
  return (
    <svg className={className} aria-hidden="true" focusable="false" width="100%" height="100%">
      <defs>
        <pattern
          id={id}
          width={width * scale}
          height={height * scale}
          patternUnits="userSpaceOnUse"
        >
          <g transform={`scale(${scale})`} fill="currentColor">
            {paths.map((d) => (
              <path key={d} d={d} />
            ))}
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}
