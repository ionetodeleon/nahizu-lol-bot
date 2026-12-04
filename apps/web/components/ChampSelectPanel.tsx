import type {
  Champion,
  ChampSelectPlayer,
  ChampSelectState,
  InferredEnemyRole,
} from '@lolcoach/shared';
import { gameModeForQueue } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { useHud } from '@/lib/useHud';
import { POSITION_LABEL, splashUrl } from '@/lib/format';
import { JungleRouteCard } from './JungleRouteCard';
import { AugmentsCard } from './hud/AugmentsCard';
import { GameImage } from '@/components/ui/GameImage';

type Champions = ReadonlyMap<number, Champion>;

function Portrait({
  champion,
  size = 'size-20',
}: {
  champion: Champion | undefined;
  size?: string;
}) {
  return champion ? (
    <GameImage
      src={champion.icon}
      alt={champion.name}
      className={`${size} rounded-xl border border-line`}
    />
  ) : (
    <div className={`${size} rounded-xl border border-dashed border-line bg-panel`} aria-hidden />
  );
}

function roleText(
  p: ChampSelectPlayer,
  inferred: InferredEnemyRole | undefined,
): { text: string; title?: string } {
  if (POSITION_LABEL[p.position]) return { text: POSITION_LABEL[p.position]! };
  if (inferred) {
    const label = POSITION_LABEL[inferred.role] ?? inferred.role;
    const pct = Math.round(inferred.confidence * 100);
    const alt = inferred.alternatives
      .map((a) => `${POSITION_LABEL[a.role] ?? a.role} ${Math.round(a.confidence * 100)} %`)
      .join(' · ');
    return {
      text: inferred.known ? label : `≈ ${label} (${pct} %)`,
      ...(alt ? { title: `También podría ser: ${alt}` } : {}),
    };
  }
  return { text: p.championId || p.championPickIntent ? 'Rol sin definir' : 'Sin elegir' };
}

function TeamRow({
  title,
  players,
  champions,
  inferred = [],
}: {
  title: string;
  players: ChampSelectPlayer[];
  champions: Champions;
  inferred?: InferredEnemyRole[];
}) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-dim">{title}</h3>
      <ul className="flex flex-wrap gap-3">
        {players.map((p) => {
          const id = p.championId || p.championPickIntent;
          const champion = id ? champions.get(id) : undefined;
          const r = roleText(
            p,
            inferred.find((e) => e.cellId === p.cellId),
          );
          return (
            <li key={p.cellId} className="flex flex-col items-center gap-1">
              <Portrait champion={champion} size="size-14" />
              <span className="text-xs text-dim" title={r.title} data-testid="role-label">
                {r.text}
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
  maps,
  pregame,
  draft,
  matchup,
}: {
  state: ChampSelectState | null;
  champions: Champions;
  /** Para nombres de ítems (aumentos de Arena). */
  maps?: DdragonMaps | undefined;
  /** Runas, hechizos e importación (se arma en `page.tsx` con el estado del server). */
  pregame?: React.ReactNode;
  /** Coach de draft (bans y picks sugeridos). */
  draft?: React.ReactNode;
  /** Ficha del matchup (debajo de las runas). */
  matchup?: React.ReactNode;
}) {
  const hud = useHud('select', state ? gameModeForQueue(state.queueId) : null);
  if (!state) return <p className="text-lg text-dim">Preparando la selección…</p>;
  const mine = state.myChampionId ? champions.get(state.myChampionId) : undefined;
  const lane = state.laneOpponents ?? [];
  return (
    <div className="relative flex flex-col gap-6 p-4 sm:gap-8 sm:p-8">
      {/* Splash art del campeón de fondo, con capa oscura para mantener el contraste. */}
      {mine && (
        <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden data-testid="splash">
          <GameImage
            src={splashUrl(mine.id)}
            alt={mine.name}
            className="size-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-bg/30 via-bg/65 to-bg" />
          <div className="absolute inset-0 bg-gradient-to-r from-bg/90 via-bg/40 to-transparent" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-10 gap-y-4">
        <div className="flex items-center gap-5">
          <Portrait champion={mine} size="size-20 sm:size-28" />
          <div>
            <div className="text-sm font-semibold uppercase tracking-wide text-dim">Tu campeón</div>
            <div className="break-words text-2xl font-bold sm:text-3xl">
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
          {lane.length === 0 ? (
            <>
              <Portrait champion={undefined} size="size-28" />
              <div>
                <div className="text-sm font-semibold uppercase tracking-wide text-dim">
                  Rival de línea
                </div>
                <div className="text-3xl font-bold">Todavía no se ve</div>
              </div>
            </>
          ) : (
            lane.map((o) => {
              const c = champions.get(o.championId);
              return (
                <div
                  key={o.championId}
                  className="flex items-center gap-4"
                  data-testid="lane-opponent"
                >
                  <Portrait champion={c} size={lane.length > 1 ? 'size-20' : 'size-28'} />
                  <div>
                    <div className="text-sm font-semibold uppercase tracking-wide text-dim">
                      {lane.length > 1
                        ? `Rival · ${POSITION_LABEL[o.role] ?? o.role}`
                        : 'Rival de línea'}
                    </div>
                    <div className="text-2xl font-bold">{c?.name ?? `#${o.championId}`}</div>
                    {!o.known && (
                      <div className="text-sm text-dim">
                        ≈ {Math.round(o.confidence * 100)} % seguro
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
      <div className="flex gap-16">
        <TeamRow title="Tu equipo" players={state.myTeam} champions={champions} />
        <TeamRow
          title="Equipo rival"
          players={state.theirTeam}
          champions={champions}
          inferred={state.enemyRoles ?? []}
        />
      </div>
      {hud.has('sel-draft') && draft}
      {hud.has('sel-jungla') && state.myPosition === 'jungle' && state.myChampionId > 0 && (
        <JungleRouteCard championId={state.myChampionId} side={state.mySide} active />
      )}
      {hud.has('sel-aug') &&
        maps &&
        state.myChampionId > 0 &&
        gameModeForQueue(state.queueId) === 'CHERRY' && (
          <AugmentsCard gameMode="CHERRY" championId={state.myChampionId} maps={maps} compact />
        )}
      {pregame}
      {hud.has('sel-matchup') && matchup}
    </div>
  );
}
