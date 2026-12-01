import type { Champion, ChampSelectPlayer, ChampSelectState } from '@lolcoach/shared';

const POSITION_LABEL: Record<string, string> = {
  top: 'Superior',
  jungle: 'Jungla',
  middle: 'Central',
  bottom: 'Inferior',
  utility: 'Soporte',
};

type Champions = ReadonlyMap<number, Champion>;

function Portrait({
  champion,
  size = 'size-20',
}: {
  champion: Champion | undefined;
  size?: string;
}) {
  return champion ? (
    <img
      src={champion.icon}
      alt={champion.name}
      className={`${size} rounded-xl border border-line`}
    />
  ) : (
    <div className={`${size} rounded-xl border border-dashed border-line bg-panel`} aria-hidden />
  );
}

function TeamRow({
  title,
  players,
  champions,
}: {
  title: string;
  players: ChampSelectPlayer[];
  champions: Champions;
}) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-dim">{title}</h3>
      <ul className="flex gap-3">
        {players.map((p) => {
          const id = p.championId || p.championPickIntent;
          const champion = id ? champions.get(id) : undefined;
          return (
            <li key={p.cellId} className="flex flex-col items-center gap-1">
              <Portrait champion={champion} size="size-14" />
              <span className="text-xs text-dim">
                {POSITION_LABEL[p.position] ?? '—'}
                {p.championId && p.locked ? ' ✓' : ''}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function ChampSelectPanel({
  state,
  champions,
}: {
  state: ChampSelectState | null;
  champions: Champions;
}) {
  if (!state) return <p className="text-lg text-dim">Preparando la selección…</p>;
  const mine = state.myChampionId ? champions.get(state.myChampionId) : undefined;
  const opponent = state.laneOpponentChampionId
    ? champions.get(state.laneOpponentChampionId)
    : undefined;
  return (
    <div className="flex flex-col gap-8">
      <div className="flex items-center gap-10">
        <div className="flex items-center gap-5">
          <Portrait champion={mine} size="size-28" />
          <div>
            <div className="text-sm font-semibold uppercase tracking-wide text-dim">Tu campeón</div>
            <div className="text-3xl font-bold">
              {mine?.name ?? (state.myChampionId ? `#${state.myChampionId}` : 'Sin elegir')}
            </div>
            <div className="text-lg text-dim">
              {POSITION_LABEL[state.myPosition] ?? 'Posición sin asignar'} ·{' '}
              {state.myChampionLocked
                ? 'Bloqueado'
                : state.myChampionId
                  ? 'Elegido (sin bloquear)'
                  : 'Elegí un campeón'}
            </div>
          </div>
        </div>
        <span className="text-2xl font-bold text-dim">vs</span>
        <div className="flex items-center gap-5">
          <Portrait champion={opponent} size="size-28" />
          <div>
            <div className="text-sm font-semibold uppercase tracking-wide text-dim">
              Rival de línea
            </div>
            <div className="text-3xl font-bold">{opponent?.name ?? 'Todavía no se ve'}</div>
          </div>
        </div>
      </div>
      <div className="flex gap-16">
        <TeamRow title="Tu equipo" players={state.myTeam} champions={champions} />
        <TeamRow title="Equipo rival" players={state.theirTeam} champions={champions} />
      </div>
      <p className="text-sm text-dim">
        Las runas, hechizos e ítems recomendados llegan en la fase 6 (champ select).
      </p>
    </div>
  );
}
