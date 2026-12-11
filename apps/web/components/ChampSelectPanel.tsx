import type {
  Champion,
  ChampSelectPlayer,
  ChampSelectState,
  DraftAdvice,
  InferredEnemyRole,
} from '@lolcoach/shared';
import { gameModeForQueue } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { useHud } from '@/lib/useHud';
import { POSITION_LABEL, splashUrl, championName } from '@/lib/format';
import { JungleRouteCard } from './JungleRouteCard';
import { AugmentsCard } from './hud/AugmentsCard';
import { GameImage } from '@/components/ui/GameImage';
import { useEffect, useRef, useState } from 'react';
import { BestPicksTable, LobbyInsights } from './ChampSelectSide';
import { PillTabs } from '@/components/ui/kit/Tabs';
import { MetaLinks } from '@/components/ui/MetaLinks';
import { effectiveRole, swapRoles, type RoleOverrides } from '@/lib/roleSwap';

type CsTab = 'bans' | 'pick' | 'loadout';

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
  manual?: string,
): { text: string; title?: string } {
  if (POSITION_LABEL[p.position]) return { text: POSITION_LABEL[p.position]! };
  if (manual)
    return { text: `${POSITION_LABEL[manual] ?? manual} (corregido)`, title: 'Lo corregiste vos' };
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

function TeamColumn({
  title,
  tone,
  players,
  champions,
  inferred = [],
  rivalLabels = false,
  overrides = {},
  onSwap,
}: {
  title: string;
  tone: 'blue' | 'red';
  players: ChampSelectPlayer[];
  champions: Champions;
  inferred?: InferredEnemyRole[];
  /** Los rivales se muestran como «Rival 1…5»: nunca se des-anonimiza el champ select. */
  rivalLabels?: boolean;
  overrides?: RoleOverrides;
  /** Arrastrar una fila sobre otra (o ↑/↓) intercambia sus roles: solo cambia lo que ves, no lo que recomienda el servidor. */
  onSwap?: (from: number, to: number) => void;
}) {
  const [dragCell, setDragCell] = useState<number | null>(null);
  return (
    <section aria-label={title} data-testid={`team-${tone}`}>
      <h3
        className={`mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] ${tone === 'blue' ? 'text-ally' : 'text-bad'}`}
      >
        {title}
      </h3>
      <ul className="flex flex-col gap-1.5">
        {players.map((p, i) => {
          const id = p.championId || p.championPickIntent;
          const champion = id ? champions.get(id) : undefined;
          const r = roleText(
            p,
            inferred.find((e) => e.cellId === p.cellId),
            overrides[p.cellId],
          );
          const draggable = !!onSwap && !POSITION_LABEL[p.position];
          return (
            <li
              key={p.cellId}
              draggable={draggable}
              onDragStart={draggable ? () => setDragCell(p.cellId) : undefined}
              onDragOver={draggable ? (e) => e.preventDefault() : undefined}
              onDrop={
                draggable
                  ? (e) => {
                      e.preventDefault();
                      if (dragCell !== null && dragCell !== p.cellId) onSwap?.(dragCell, p.cellId);
                      setDragCell(null);
                    }
                  : undefined
              }
              onDragEnd={() => setDragCell(null)}
              className={`flex items-center gap-2.5 rounded-lg border bg-panel px-2 py-1.5 ${
                p.isLocalPlayer ? 'border-accent/70' : 'border-line'
              } ${tone === 'blue' ? 'border-l-2 border-l-ally/70' : 'border-l-2 border-l-bad/70'}`}
              data-testid="team-row"
            >
              <Portrait champion={champion} size="size-10" />
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-sm font-semibold">
                  {p.isLocalPlayer ? 'Vos' : rivalLabels ? `Rival ${i + 1}` : `Aliado ${i + 1}`}
                  {champion ? ` · ${champion.name}` : ''}
                </div>
                <div className="truncate text-xs text-dim" title={r.title} data-testid="role-label">
                  {r.text}
                  {p.championId && p.locked ? ' ✓' : ''}
                </div>
              </div>
              {draggable && (
                <div className="flex shrink-0 flex-col" data-testid="role-move">
                  <button
                    type="button"
                    className="px-1 text-xs leading-none text-dim hover:text-text disabled:opacity-30"
                    aria-label={`Subir el rol de Rival ${i + 1}`}
                    disabled={i === 0}
                    onClick={() => onSwap?.(p.cellId, players[i - 1]!.cellId)}
                  >
                    ▲
                  </button>
                  <button
                    type="button"
                    className="px-1 text-xs leading-none text-dim hover:text-text disabled:opacity-30"
                    aria-label={`Bajar el rol de Rival ${i + 1}`}
                    disabled={i === players.length - 1}
                    onClick={() => onSwap?.(p.cellId, players[i + 1]!.cellId)}
                  >
                    ▼
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Cuenta regresiva de la fase: parte de lo que dijo la LCU al leer la sesión y sigue sola cada segundo. */
function PhaseTimer({ timer, phase }: { timer: ChampSelectState['timer']; phase: string }) {
  const arrivedAt = useRef(Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    arrivedAt.current = Date.now();
    setNow(Date.now());
  }, [timer?.leftMs, timer?.totalMs, phase]);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);
  if (!timer) return null;
  const left = Math.max(0, timer.leftMs - (now - arrivedAt.current));
  const secs = Math.ceil(left / 1000);
  const frac = timer.totalMs > 0 ? Math.min(1, left / timer.totalMs) : 0;
  return (
    <div
      className="flex items-center gap-2"
      data-testid="phase-timer"
      title="Tiempo que queda en esta fase"
    >
      <span className={`num text-lg font-bold ${secs <= 5 ? 'text-bad' : 'text-ink'}`}>
        0:{String(secs).padStart(2, '0')}
      </span>
      <span className="h-1.5 w-24 overflow-hidden rounded-full bg-panel2" aria-hidden>
        <span className="block h-full bg-accent" style={{ width: `${frac * 100}%` }} />
      </span>
    </div>
  );
}

function BanStrip({ bans, champions }: { bans: number[]; champions: Champions }) {
  const list = bans.filter((b) => b > 0);
  return (
    <div className="flex items-center gap-2" data-testid="ban-strip">
      <span className="text-xs font-semibold uppercase tracking-[0.14em] text-dim">Bans</span>
      {list.length === 0 ? (
        <span className="text-xs text-dim">Todavía no hay bans</span>
      ) : (
        <ul className="flex items-center gap-1">
          {list.map((id, i) => {
            const c = champions.get(id);
            return (
              <li key={`${id}-${i}`} title={c ? `Baneado: ${c.name}` : 'Baneado'}>
                {c ? (
                  <GameImage
                    src={c.icon}
                    alt={`Baneado: ${c.name}`}
                    className="size-7 rounded-full border border-bad/60 opacity-70 grayscale"
                  />
                ) : (
                  <span className="block size-7 rounded-full border border-dashed border-line" />
                )}
              </li>
            );
          })}
        </ul>
      )}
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
  draftPhase,
  advice,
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
  /** Fase que ve el coach de draft (`ban` / `pick` / `locked`), para elegir la pestaña inicial. */
  draftPhase?: string | null | undefined;
  advice?: DraftAdvice | null | undefined;
}) {
  const hud = useHud('select', state ? gameModeForQueue(state.queueId) : null);
  const auto: CsTab = draftPhase === 'ban' ? 'bans' : draftPhase === 'pick' ? 'pick' : 'loadout';
  const [tab, setTab] = useState<CsTab>(auto);
  const [touched, setTouched] = useState(false);
  // La pestaña sigue la fase del draft hasta que el usuario elige una a mano.
  useEffect(() => {
    if (!touched) setTab(auto);
  }, [auto, touched]);
  const [overrides, setOverrides] = useState<RoleOverrides>({});
  const active = state !== null;
  // Las correcciones valen para esta selección: al cambiar de partida se descartan.
  useEffect(() => setOverrides({}), [active]);
  if (!state) return <p className="p-6 text-lg text-dim">Preparando la selección…</p>;
  const roleOf = (cellId: number) => {
    const inf = state.enemyRoles?.find((e) => e.cellId === cellId)?.role;
    const pos = state.theirTeam.find((q) => q.cellId === cellId)?.position;
    return effectiveRole(cellId, pos || inf, overrides);
  };
  const swap = (from: number, to: number) =>
    setOverrides((o) =>
      swapRoles(
        o,
        { cellId: from, role: roleOf(from) },
        { cellId: to, role: roleOf(to) },
        (c) => state.enemyRoles?.find((e) => e.cellId === c)?.role,
      ),
    );
  const mine = state.myChampionId ? champions.get(state.myChampionId) : undefined;
  const lane = state.laneOpponents ?? [];
  const mode = gameModeForQueue(state.queueId);
  return (
    <div className="relative flex flex-col gap-4 p-4 sm:px-6" data-testid="champ-select">
      {/* Splash art del campeón de fondo, con capa oscura para mantener el contraste. */}
      {mine && (
        <div className="pointer-events-none fixed inset-0 -z-10" aria-hidden data-testid="splash">
          <GameImage
            src={splashUrl(mine.id)}
            alt={mine.name}
            className="size-full object-cover object-top"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-bg/60 via-bg/85 to-bg" />
          <div className="absolute inset-0 bg-gradient-to-r from-bg/95 via-bg/60 to-bg/30" />
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2" data-testid="cs-header">
        <PhaseTimer timer={state.timer} phase={state.phase} />
        <BanStrip bans={state.bans} champions={champions} />
        <div className="flex items-center gap-3 text-sm">
          <Portrait champion={mine} size="size-9" />
          <div className="leading-tight">
            <div className="font-semibold">
              {state.myChampionId
                ? maps
                  ? championName(maps, state.myChampionId)
                  : 'Cargando…'
                : 'Sin elegir'}
            </div>
            <div className="text-xs text-dim">
              {POSITION_LABEL[state.myPosition] ?? 'Posición sin asignar'} ·{' '}
              {state.myChampionLocked
                ? 'Bloqueado'
                : state.myChampionId
                  ? 'Elegido (sin bloquear)'
                  : 'Elegí un campeón'}
            </div>
          </div>
          <span className="text-dim">vs</span>
          {lane.length === 0 ? (
            <span className="text-xs text-dim">Rival de línea: todavía no se ve</span>
          ) : (
            lane.map((o) => {
              const c = champions.get(o.championId);
              return (
                <div
                  key={o.championId}
                  className="flex items-center gap-2"
                  data-testid="lane-opponent"
                >
                  <Portrait champion={c} size="size-9" />
                  <div className="leading-tight">
                    <div className="text-xs text-dim">
                      {lane.length > 1
                        ? `Rival · ${POSITION_LABEL[o.role] ?? o.role}`
                        : 'Rival de línea'}
                    </div>
                    <div className="text-sm font-semibold">
                      {maps ? championName(maps, o.championId) : 'Cargando…'}
                    </div>
                    {!o.known && (
                      <div className="text-[11px] text-dim">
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
      <div className="grid gap-4 lg:grid-cols-[16rem_minmax(0,1fr)] 2xl:grid-cols-[16rem_minmax(0,1fr)_22rem]">
        <div className="flex flex-col gap-3">
          <TeamColumn tone="blue" title="Tu equipo" players={state.myTeam} champions={champions} />
          <TeamColumn
            tone="red"
            title="Equipo rival"
            players={state.theirTeam}
            champions={champions}
            inferred={state.enemyRoles ?? []}
            rivalLabels
            overrides={overrides}
            onSwap={swap}
          />
        </div>
        <div className="flex min-w-0 flex-col gap-4">
          <PillTabs<CsTab>
            label="Etapas de la selección"
            testId="cs-tabs"
            value={tab}
            onChange={(t) => {
              setTouched(true);
              setTab(t);
            }}
            tabs={[
              { id: 'bans', label: 'Bans', dot: draftPhase === 'ban' },
              { id: 'pick', label: 'Pick', dot: draftPhase === 'pick' },
              { id: 'loadout', label: 'Equipamiento' },
            ]}
          />
          {tab === 'bans' &&
            (hud.has('sel-draft') && draftPhase === 'ban' ? (
              draft
            ) : (
              <p className="rounded-xl border border-line bg-panel/80 p-4 text-sm text-dim">
                {draftPhase === 'ban'
                  ? 'Los bans sugeridos están ocultos en tu HUD.'
                  : 'La fase de bans terminó o todavía no empezó. Los bans de la partida están arriba.'}
              </p>
            ))}
          {tab === 'pick' &&
            (hud.has('sel-draft') && draftPhase === 'pick' ? (
              draft
            ) : (
              <p className="rounded-xl border border-line bg-panel/80 p-4 text-sm text-dim">
                {draftPhase === 'locked'
                  ? 'Ya bloqueaste tu campeón: mirá la pestaña Equipamiento.'
                  : 'Todavía no es tu turno de elegir. Cuando lo sea, te sugiero picks acá.'}
              </p>
            ))}
          {tab === 'loadout' && (
            <>
              {hud.has('sel-jungla') && state.myPosition === 'jungle' && state.myChampionId > 0 && (
                <JungleRouteCard championId={state.myChampionId} side={state.mySide} active />
              )}
              {hud.has('sel-aug') && maps && state.myChampionId > 0 && mode === 'CHERRY' && (
                <AugmentsCard
                  gameMode="CHERRY"
                  championId={state.myChampionId}
                  maps={maps}
                  compact
                />
              )}
              {pregame}
              {hud.has('sel-matchup') && matchup}
              {maps && state.myChampionId > 0 && maps.champions.get(state.myChampionId) && (
                <MetaLinks
                  champion={maps.champions.get(state.myChampionId)!}
                  position={state.myPosition}
                />
              )}
            </>
          )}
        </div>
        <aside className="flex min-w-0 flex-col gap-3 lg:col-span-2 2xl:col-span-1">
          <BestPicksTable advice={advice ?? null} champions={champions} />
          <LobbyInsights state={state} champions={champions} />
        </aside>
      </div>
    </div>
  );
}
