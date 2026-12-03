'use client';

import type { ConnectionDetails, ConnectionStatus } from '@lolcoach/shared';
import { useState } from 'react';
import { ConnectionDots } from './ConnectionDots';
import { HelpMenu } from './tour/HelpMenu';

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
export function TopBar({
  title,
  subtitle,
  connections,
  connectionDetails,
  soundOn,
  onToggleSound,
  onOpenSettings,
  onOpenAbout,
  updateVersion,
  onUpdate,
}: {
  title: string;
  subtitle?: string | null | undefined;
  connections: ConnectionStatus | null;
  connectionDetails?: ConnectionDetails | undefined;
  soundOn: boolean;
  onToggleSound: () => void;
  onOpenSettings?: (() => void) | undefined;
  onOpenAbout?: (() => void) | undefined;
  /** Hay una versión nueva (solo en la app de escritorio): botón discreto que lleva a "Acerca de". */
  updateVersion?: string | null | undefined;
  onUpdate?: (() => void) | undefined;
}) {
  const [help, setHelp] = useState(false);
  return (
    <header className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line/70 px-4 py-2 sm:px-6">
      <div className="flex w-full min-w-0 items-center gap-3 sm:w-auto sm:flex-1 sm:gap-4">
        {/* Logo (variante B: se lee bien a 32 px) */}
        <img
          src="/icon-b.svg"
          alt="Nahizu Sensei"
          title="Nahizu Sensei"
          width={32}
          height={32}
          className="size-8 shrink-0"
        />
        <h1
          className="num min-w-0 break-words text-base font-semibold tracking-tight sm:truncate sm:text-xl"
          data-testid="context-title"
        >
          {title}
        </h1>
        {subtitle && <span className="hidden truncate text-sm text-dim md:inline">{subtitle}</span>}
      </div>
      <div className="flex shrink-0 items-center gap-4">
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
        <ConnectionDots status={connections} details={connectionDetails} />
        <div className="relative flex items-center gap-2">
          <IconButton label="Ayuda" onClick={() => setHelp((h) => !h)} pressed={help}>
            ?
          </IconButton>
          {help && <HelpMenu onClose={() => setHelp(false)} />}
          <IconButton
            label={soundOn ? 'Sonido activado' : 'Sonido apagado'}
            onClick={onToggleSound}
            pressed={soundOn}
          >
            {soundOn ? '🔊' : '🔇'}
          </IconButton>
          {onOpenSettings && (
            <IconButton label="Configuración" onClick={onOpenSettings}>
              ⚙
            </IconButton>
          )}
          {onOpenAbout && (
            <IconButton label="Acerca de" onClick={onOpenAbout}>
              ⓘ
            </IconButton>
          )}
        </div>
      </div>
    </header>
  );
}
