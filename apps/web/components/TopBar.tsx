'use client';

import type { Champion, ConnectionDetails, ConnectionStatus } from '@lolcoach/shared';
import { useState } from 'react';
import { ConnectionDots } from './ConnectionDots';
import { HelpMenu } from './tour/HelpMenu';
import { SearchBox } from './shell/SearchBox';

function IconButton({
  label,
  onClick,
  pressed,
  children,
}: {
  label: string;
  onClick: () => void;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={`grid size-8 place-items-center rounded-lg border text-sm transition-colors hover:border-accent hover:text-ink ${
        pressed ? 'border-accent/60 text-ink' : 'border-line text-dim'
      }`}
    >
      {children}
    </button>
  );
}

/** Barra superior: marca + título contextual de una línea a la izquierda; conexiones, sonido y menús como iconos discretos a la derecha. */
/** Región de la cuenta en la sigla que usan los jugadores. */
export const REGION_LABEL: Record<string, string> = {
  la1: 'LAN',
  la2: 'LAS',
  na1: 'NA',
  br1: 'BR',
  euw1: 'EUW',
  eun1: 'EUNE',
  kr: 'KR',
  jp1: 'JP',
  oc1: 'OCE',
  tr1: 'TR',
  ru: 'RU',
};

/**
 * Barra superior: buscador a la izquierda; a la derecha novedades, reportar, configuración, sonido, ayuda, avatar con Riot ID y estado en vivo
 * («En el lobby», «Selección de campeones», «En partida») y los puntitos de conexión. La marca y la navegación viven en la barra lateral.
 */
export function TopBar({
  riotId,
  liveLabel,
  champions,
  region,
  onSearch,
  connections,
  connectionDetails,
  soundOn,
  onToggleSound,
  onOpenSettings,
  onOpenNews,
  onOpenReport,
  updateVersion,
  onUpdate,
  mock,
}: {
  riotId: string | null;
  /** Estado en vivo: «En el lobby», «Selección de campeones», «En partida»… */
  liveLabel: string;
  champions: ReadonlyMap<number, Champion>;
  region: string;
  onSearch: (query: string) => void;
  connections: ConnectionStatus | null;
  connectionDetails?: ConnectionDetails | undefined;
  soundOn: boolean;
  onToggleSound: () => void;
  onOpenSettings?: (() => void) | undefined;
  onOpenNews?: (() => void) | undefined;
  onOpenReport?: (() => void) | undefined;
  /** Hay una versión nueva (solo en la app de escritorio): botón discreto que lleva a "Acerca de". */
  updateVersion?: string | null | undefined;
  onUpdate?: (() => void) | undefined;
  mock?: boolean;
}) {
  const [help, setHelp] = useState(false);
  const initials = (riotId ?? 'NS').slice(0, 2).toUpperCase();
  return (
    <header
      className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-line/70 bg-bg px-4 py-2 sm:px-6"
      data-testid="top-bar"
    >
      <SearchBox champions={champions} region={region} onSearch={onSearch} />
      <div className="flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 sm:shrink-0 sm:flex-nowrap">
        {updateVersion && (
          <button
            type="button"
            onClick={onUpdate}
            className="rounded-full border border-accent/60 bg-accent/10 px-3 py-1 text-xs font-semibold text-accent hover:bg-accent/20"
            data-testid="update-available"
          >
            Actualización {updateVersion}
          </button>
        )}
        <div className="relative flex flex-wrap items-center gap-1.5">
          {onOpenNews && (
            <IconButton label="Novedades" onClick={onOpenNews}>
              🔔
            </IconButton>
          )}
          {onOpenReport && (
            <IconButton label="Reportar un problema" onClick={onOpenReport}>
              ⚑
            </IconButton>
          )}
          {onOpenSettings && (
            <IconButton label="Configuración" onClick={onOpenSettings}>
              ⚙
            </IconButton>
          )}
          <IconButton
            label={soundOn ? 'Sonido activado' : 'Sonido apagado'}
            onClick={onToggleSound}
            pressed={soundOn}
          >
            {soundOn ? '🔊' : '🔇'}
          </IconButton>
          <IconButton label="Ayuda" onClick={() => setHelp((h) => !h)} pressed={help}>
            ?
          </IconButton>
          {help && <HelpMenu onClose={() => setHelp(false)} />}
        </div>
        <div className="flex items-center gap-2" data-testid="me-chip">
          <span
            className="grid size-9 place-items-center rounded-full border border-accent/60 bg-accent/15 text-xs font-bold text-accent"
            aria-hidden
          >
            {initials}
          </span>
          <div className="flex flex-col leading-tight">
            <span className="max-w-40 truncate text-sm font-semibold" data-testid="me-riot-id">
              {riotId ?? 'Sin sesión'}
            </span>
            <span className="text-[11px] text-ok" data-testid="live-state">
              {liveLabel}
              {mock ? ' · MODO MOCK' : ''}
            </span>
          </div>
        </div>
        <ConnectionDots status={connections} details={connectionDetails} />
      </div>
    </header>
  );
}
