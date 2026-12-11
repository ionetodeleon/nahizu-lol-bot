'use client';

import { useEffect, useState } from 'react';

/**
 * Ícono de invocador (Data Dragon `profileicon`). Sin versión, sin id o si no carga, queda la inicial del nombre:
 * nunca una imagen rota.
 */
export function ProfileIcon({
  version,
  iconId,
  name,
  level,
  size = 'size-16',
}: {
  version: string | null;
  iconId: number;
  name: string;
  level?: number | undefined;
  size?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [version, iconId]);
  const src =
    version && iconId > 0
      ? `https://ddragon.leagueoflegends.com/cdn/${version}/img/profileicon/${iconId}.png`
      : null;
  return (
    <span
      className={`relative grid ${size} shrink-0 place-items-center rounded-2xl border border-line bg-bg text-2xl font-bold text-accent`}
      title={name}
      data-testid="profile-icon"
    >
      {src && !failed ? (
        <img
          src={src}
          alt={name}
          className="size-full rounded-2xl object-cover"
          onError={() => setFailed(true)}
        />
      ) : (
        <span aria-hidden>{(name || 'I').slice(0, 1).toUpperCase()}</span>
      )}
      {level !== undefined && level > 0 && (
        <span className="num absolute -bottom-2 left-1/2 -translate-x-1/2 rounded-full border border-line bg-panel px-2 text-xs text-ink">
          {level}
        </span>
      )}
    </span>
  );
}
