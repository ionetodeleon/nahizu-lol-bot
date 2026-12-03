'use client';

import type { DiffEvent, HistoryEntry, ScoutedPlayer } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import type { LoggedEvent } from '@/lib/useServerState';
import { itemName, mmss } from '@/lib/format';
import { ScoutingPanel } from '../ScoutingPanel';

function describe(e: DiffEvent, maps: DdragonMaps): string {
  const item = (id: number) => itemName(maps, id);
  switch (e.type) {
    case 'enemy_item_bought':
      return `${e.championName} compró ${item(e.itemId)}`;
    case 'enemy_item_sold':
      return `${e.championName} vendió ${item(e.itemId)}`;
    case 'own_item_bought':
      return `Compraste ${item(e.itemId)}`;
    case 'own_item_sold':
      return `Vendiste ${item(e.itemId)}`;
    case 'own_item_upgraded':
      return `Tu ${item(e.fromId)} se mejoró a ${item(e.toId)}`;
    case 'enemy_item_upgraded':
      return `${e.championName} mejoró ${item(e.fromId)} → ${item(e.toId)}`;
    case 'level_up':
      return e.level - e.from > 1
        ? `Subiste del nivel ${e.from} al ${e.level}`
        : `Subiste al nivel ${e.level}`;
    case 'player_died':
      return 'Moriste';
    case 'player_respawned':
      return 'Reapareciste';
    case 'back_at_base':
      return `En base (${e.reason === 'respawn' ? 'reapareciste' : 'compraste'}) con ${Math.round(e.gold)} de oro`;
  }
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.14em] text-dim">{title}</h3>
      {children}
    </section>
  );
}

/**
 * Panel lateral plegable: scouting de rivales, cambios de recomendación y últimos eventos.
 * Plegado deja una tira angosta (el HUD principal gana el ancho).
 */
export function SidePanel({
  open,
  onToggle,
  scouting,
  riotState,
  history,
  events,
  maps,
  compact = false,
}: {
  open: boolean;
  onToggle: () => void;
  scouting: ScoutedPlayer[];
  riotState: string | undefined;
  history: HistoryEntry[];
  events: LoggedEvent[];
  maps: DdragonMaps;
  compact?: boolean;
}) {
  return (
    <aside
      aria-label="Panel lateral"
      className={`flex shrink-0 flex-col border-t border-line/70 bg-panel/60 transition-[width] duration-200 lg:min-h-0 lg:border-l lg:border-t-0 ${open ? (compact ? 'w-full lg:w-[17rem]' : 'w-full lg:w-[26rem]') : 'w-full lg:w-10'}`}
      data-open={open}
    >
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-label={open ? 'Plegar panel lateral' : 'Abrir panel lateral'}
        title={open ? 'Plegar panel lateral' : 'Abrir panel lateral'}
        data-testid="side-toggle"
        className="flex h-10 w-full shrink-0 items-center justify-center text-dim hover:text-ink"
      >
        {open ? '››' : '‹‹'}
      </button>
      {open && (
        <div
          className="flex flex-1 flex-col gap-6 px-5 pb-5 lg:min-h-0 lg:overflow-y-auto"
          data-testid="side-content"
        >
          <Section title="Scouting de rivales">
            <ScoutingPanel players={scouting} maps={maps} riotState={riotState} />
          </Section>
          {history.length > 0 && (
            <Section title="Cambios de recomendación">
              <ul className="flex flex-col gap-1.5 text-sm" data-testid="history">
                {history.slice(0, 6).map((h, i) => (
                  <li key={`${h.at}-${i}`}>
                    <span className="num text-dim">min {Math.floor(h.at / 60)}</span> cambió a{' '}
                    <span className="font-semibold">{itemName(maps, h.toId)}</span> porque{' '}
                    {h.because}
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section title="Últimos eventos">
            <ul className="flex flex-col gap-1.5 text-sm">
              {events.slice(0, 12).map((e) => (
                <li key={e.seq}>
                  <span className="num text-dim">{mmss(e.at)}</span> {describe(e, maps)}
                </li>
              ))}
              {events.length === 0 && <li className="text-dim">Sin cambios todavía.</li>}
            </ul>
          </Section>
        </div>
      )}
    </aside>
  );
}
