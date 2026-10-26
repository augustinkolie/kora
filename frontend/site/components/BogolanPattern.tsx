import { bogolanTile } from '@app/design-system/patterns/bogolan';

/**
 * Motif du design system (losanges et chevrons inspirés du bogolan) rendu côté serveur, sans
 * JavaScript : une seule couleur, `currentColor`.
 */
export function BogolanPattern({ id, scale = 1 }: { id: string; scale?: number }) {
  const { width, height, paths } = bogolanTile;
  return (
    <svg aria-hidden="true" focusable="false" width="100%" height="100%">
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
