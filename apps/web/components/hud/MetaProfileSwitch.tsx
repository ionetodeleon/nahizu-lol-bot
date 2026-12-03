'use client';

import { useExpiring } from '@/lib/noticeTiming';

import { useState } from 'react';
import {
  SR_PROFILES,
  PROFILE_NAME,
  isModeProfile,
  type MetaInfo,
  type SrProfile,
} from '@lolcoach/shared';
import { itemName, num } from '@/lib/format';
import { putSettings } from '@/lib/putSettings';
import type { DdragonMaps } from '@/lib/useDdragon';

/**
 * De dónde salen los datos: "Builds (estándar) · Esmeralda+ · n=2.340", con el interruptor para ver la build de High elo
 * y, si la del otro perfil es distinta, cómo (por ejemplo "High elo arma distinto: A → B → C").
 */
export function MetaProfileSwitch({ meta, maps }: { meta: MetaInfo; maps: DdragonMaps }) {
  const { value: error, set: setError, hover: errHover } = useExpiring<string>();
  const modeBuild = isModeProfile(meta.profile); // ARAM / Caos / URF: meta propia, sin interruptor de perfil
  const diff = meta.others.find((o) => o.coreDiffers);
  const choose = async (profile: SrProfile) => {
    if (profile !== meta.profile) setError(await putSettings({ metaProfile: profile }));
  };
  return (
    <div className="flex flex-col gap-1" data-testid="meta-profile">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-dim">
        <span data-testid="meta-profile-label">
          {meta.profileLabel || meta.profileName} · n={num(meta.games)}
        </span>
        {!modeBuild && (
          <div
            className="inline-flex overflow-hidden rounded-lg border border-line"
            role="group"
            aria-label="Perfil de la meta"
          >
            {SR_PROFILES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => void choose(p)}
                aria-pressed={meta.profile === p}
                data-testid={`meta-profile-${p}`}
                className={`px-2.5 py-0.5 text-xs font-semibold ${
                  meta.profile === p ? 'bg-accent text-bg' : 'text-dim hover:text-ink'
                }`}
              >
                {PROFILE_NAME[p]}
              </button>
            ))}
          </div>
        )}
      </div>
      {meta.modeNotice && (
        <p className="text-sm text-accent" data-testid="meta-mode-notice">
          ⚠ {meta.modeNotice}
        </p>
      )}
      {meta.profileFallback && (
        <p className="text-sm text-accent" data-testid="meta-profile-fallback">
          ⚠ Todavía no hay muestra de «
          {PROFILE_NAME[meta.profile === 'standard' ? 'high_elo' : 'standard']}» para este campeón y
          rol: te muestro «{meta.profileName}» como respaldo.
        </p>
      )}
      {diff && (
        <p className="text-sm text-dim" data-testid="meta-profile-diff">
          {diff.name} arma distinto (n={num(diff.games)}):{' '}
          {diff.coreIds.map((id) => itemName(maps, id)).join(' → ')}
        </p>
      )}
      {error && (
        <p className="text-sm text-bad" role="alert" {...errHover}>
          ✕ {error}
        </p>
      )}
    </div>
  );
}
