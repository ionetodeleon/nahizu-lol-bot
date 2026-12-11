import type { ReactElement } from 'react';

/** Íconos de rol (línea de la Grieta con el carril resaltado). Reciben el rol de Riot (TOP, JUNGLE, MIDDLE, BOTTOM, UTILITY) o '' = todos. */
const ACCENT = 'currentColor';
const DIM = 'currentColor';

export function RoleIcon({
  role,
  className = 'size-5',
}: {
  role: string;
  className?: string;
}): ReactElement {
  const r = role.toUpperCase();
  const base = { fill: 'none', stroke: DIM, strokeWidth: 1.5, opacity: 0.45 } as const;
  const hi = { fill: 'none', stroke: ACCENT, strokeWidth: 2.4, strokeLinecap: 'round' } as const;
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      {r === '' ? (
        <>
          <rect x="4" y="4" width="6.5" height="6.5" rx="1" fill={ACCENT} />
          <rect x="13.5" y="4" width="6.5" height="6.5" rx="1" fill={ACCENT} opacity="0.7" />
          <rect x="4" y="13.5" width="6.5" height="6.5" rx="1" fill={ACCENT} opacity="0.7" />
          <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1" fill={ACCENT} />
        </>
      ) : (
        <>
          <path d="M4 20 L4 4 L20 4 M4 20 L20 20 L20 4 M4 20 L20 4" {...base} />
          {r === 'TOP' && <path d="M4 20 L4 4 L20 4" {...hi} />}
          {r === 'JUNGLE' && <path d="M8 16 L16 8 M8 8 L16 16" {...hi} />}
          {r === 'MIDDLE' && <path d="M7 17 L17 7" {...hi} />}
          {r === 'BOTTOM' && <path d="M4 20 L20 20 L20 4" {...hi} />}
          {r === 'UTILITY' && (
            <path d="M12 6 L12 18 M6 12 L18 12 M7.8 7.8 L16.2 16.2 M16.2 7.8 L7.8 16.2" {...hi} />
          )}
        </>
      )}
    </svg>
  );
}
