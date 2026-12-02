import { normalizeItemId, type DiffEvent, type LiveSnapshot } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import type { LoggedEvent } from '@/lib/useServerState';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function describe(e: DiffEvent, maps: DdragonMaps): string {
  const item = (id: number) => maps.items.get(normalizeItemId(id))?.name ?? `ítem ${id}`;
  switch (e.type) {
    case 'enemy_item_bought':
      return `${e.championName} compró ${item(e.itemId)}`;
    case 'enemy_item_sold':
      return `${e.championName} vendió ${item(e.itemId)}`;
    case 'own_item_bought':
      return `Compraste ${item(e.itemId)}`;
    case 'own_item_sold':
      return `Vendiste ${item(e.itemId)}`;
    case 'level_up':
      return `Subiste al nivel ${e.level}`;
    case 'player_died':
      return 'Moriste';
    case 'player_respawned':
      return 'Reapareciste';
    case 'back_at_base':
      return `En base (${e.reason === 'respawn' ? 'reapareciste' : 'compraste'}) con ${Math.round(e.gold)} de oro`;
  }
}

export function InGamePanel({
  snapshot,
  events,
  maps,
}: {
  snapshot: LiveSnapshot | null;
  events: LoggedEvent[];
  maps: DdragonMaps;
}) {
  if (!snapshot) return <p className="text-lg text-dim">Cargando datos de la partida…</p>;
  const me = snapshot.players.find((p) => p.isActive);
  const enemies = snapshot.players.filter((p) => me && p.team !== me.team);
  return (
    <div className="grid grid-cols-[1fr_20rem] gap-8">
      <div className="flex flex-col gap-6">
        <div className="flex items-baseline gap-8">
          <span className="text-5xl font-bold tabular-nums">{mmss(snapshot.gameTime)}</span>
          <span className="text-2xl text-accent tabular-nums">
            {Math.round(snapshot.activePlayer.currentGold)} de oro
          </span>
          <span className="text-xl text-dim">Nivel {snapshot.activePlayer.level}</span>
        </div>
        <ul className="flex flex-col gap-2" aria-label="Equipo enemigo">
          {enemies.map((p) => (
            <li
              key={p.name}
              className="flex items-center gap-4 rounded-xl border border-line bg-panel px-4 py-2"
            >
              <span className="w-32 font-semibold">{p.championName}</span>
              <span className="w-20 text-dim tabular-nums">
                {p.kills}/{p.deaths}/{p.assists}
              </span>
              <span className="flex gap-1">
                {p.items
                  .filter((i) => {
                    const kind = maps.items.get(normalizeItemId(i.id))?.kind;
                    return kind !== 'trinket' && kind !== 'consumable';
                  })
                  .map((i) => {
                    const it = maps.items.get(normalizeItemId(i.id));
                    return it ? (
                      <img
                        key={`${i.slot}-${i.id}`}
                        src={it.icon}
                        alt={it.name}
                        title={it.name}
                        className="size-10 rounded border border-line"
                      />
                    ) : (
                      <span
                        key={`${i.slot}-${i.id}`}
                        className="grid size-10 place-items-center rounded border border-dashed border-line text-xs text-dim"
                      >
                        {i.id}
                      </span>
                    );
                  })}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <aside aria-label="Eventos">
        <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-dim">
          Últimos eventos
        </h3>
        <ul className="flex flex-col gap-1 text-sm">
          {events.slice(0, 14).map((e) => (
            <li key={e.seq}>
              <span className="text-dim tabular-nums">{mmss(e.at)}</span> {describe(e, maps)}
            </li>
          ))}
          {events.length === 0 && <li className="text-dim">Sin cambios todavía.</li>}
        </ul>
      </aside>
    </div>
  );
}
