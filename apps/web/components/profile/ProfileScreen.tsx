'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  PROFILE_MATCH_LIMIT,
  RADAR_AXES,
  focusTips,
  count,
  radarAgainst,
  type Mastery,
  type Reference,
  badges,
  championTable,
  csPerMin,
  kdaOf,
  lpSeries,
  paginate,
  performanceScore,
  radar,
  roleDistribution,
  summarize,
  type ProfileData,
  type MatchPlayer,
  type ProfileMatch,
  type ScoutedPlayer,
} from '@lolcoach/shared';
import {
  POSITION_LABEL,
  num,
  pct,
  dec,
  championName,
  spellName,
  runeName,
  treeName,
} from '@/lib/format';
import type { DdragonMaps } from '@/lib/useDdragon';
import { GoalsCard } from './GoalsCard';
import { MyStatsCard } from './MyStatsCard';
import { usePostGameFocus, type PostGameHistory } from '@/lib/usePostGame';
import { useDuos, useMatchDetail, useProfile } from '@/lib/useProfile';
import { useLookup } from '@/lib/useLookup';
import { GameImage } from '@/components/ui/GameImage';
import { Panel } from '@/components/ui/kit/Panel';
import { PillTabs } from '@/components/ui/kit/Tabs';
import { MatchPlayers } from './MatchPlayers';
import { ProfileIcon } from './ProfileIcon';
import { ScoutingPanel } from '@/components/ScoutingPanel';
import { ChampionAvatar } from '@/components/ui/kit/ChampionAvatar';
import { WinRateCell } from '@/components/ui/kit/WinRateCell';
import { ItemIcon } from '@/components/ui/kit/BuildParts';

const TIER_ES: Record<string, string> = {
  IRON: 'Hierro',
  BRONZE: 'Bronce',
  SILVER: 'Plata',
  GOLD: 'Oro',
  PLATINUM: 'Platino',
  EMERALD: 'Esmeralda',
  DIAMOND: 'Diamante',
  MASTER: 'Maestro',
  GRANDMASTER: 'Gran Maestro',
  CHALLENGER: 'Retador',
};
const tierName = (t: string, d: string) => `${TIER_ES[t] ?? t}${d && d !== 'NA' ? ` ${d}` : ''}`;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const QUEUE_ES: Record<number, string> = {
  420: 'Solo/Dúo',
  440: 'Flex',
  400: 'Normal',
  430: 'Normal',
  450: 'ARAM',
  480: 'Normal',
  490: 'Normal',
  700: 'Clash',
  1700: 'Arena',
  1900: 'URF',
  900: 'ARURF',
  2400: 'ARAM Caos',
};
const queueName = (id: number) => QUEUE_ES[id] ?? 'Partida';
function ago(ms: number, now: number): string {
  const h = Math.max(0, now - ms) / 3_600_000;
  return h < 1
    ? 'hace minutos'
    : h < 24
      ? `hace ${Math.round(h)} h`
      : `hace ${Math.round(h / 24)} d`;
}

function Card({
  title,
  children,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <Panel title={title} {...(testId ? { testId } : {})} className="gap-3 p-4">
      {children}
    </Panel>
  );
}

function Skeleton() {
  return (
    <div
      className="grid animate-pulse gap-4 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_26rem]"
      data-testid="profile-skeleton"
      aria-busy="true"
    >
      <div className="flex flex-col gap-4">
        <div className="h-36 rounded-2xl bg-panel" />
        <div className="h-48 rounded-2xl bg-panel" />
        <div className="h-96 rounded-2xl bg-panel" />
      </div>
      <div className="flex flex-col gap-4">
        <div className="h-64 rounded-2xl bg-panel" />
        <div className="h-56 rounded-2xl bg-panel" />
      </div>
    </div>
  );
}

function Icon({
  src,
  alt,
  size = 'size-10',
}: {
  src: string | undefined;
  alt: string;
  size?: string;
}) {
  return src ? (
    <GameImage
      src={src}
      alt={alt}
      title={alt}
      className={`${size} shrink-0 rounded-lg border border-line`}
    />
  ) : (
    <div
      className={`${size} shrink-0 rounded-lg border border-dashed border-line`}
      aria-hidden
      title={alt}
    />
  );
}

function LpChart({ data }: { data: ProfileData }) {
  const series = lpSeries(data.lpHistory);
  if (series.length < 2)
    return (
      <p className="text-sm text-dim" data-testid="profile-lp-empty">
        Todavía no hay historial de LP: se arma solo a medida que jugás y abrís la app.
      </p>
    );
  const min = Math.min(...series.map((p) => p.value));
  const max = Math.max(...series.map((p) => p.value));
  const span = Math.max(1, max - min);
  // Coordenadas en % del recuadro: el gráfico ocupa todo el ancho sin deformar el punto final.
  const x = (i: number) => 1 + (i / (series.length - 1)) * 98;
  const y = (v: number) => 94 - ((v - min) / span) * 88;
  const pts = series.map((p, i) => `${x(i).toFixed(2)},${y(p.value).toFixed(2)}`).join(' ');
  const first = series[0]!;
  const last = series.at(-1)!;
  const diff = last.value - first.value;
  return (
    <div data-testid="profile-lp-chart">
      <div className="relative h-36 w-full">
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
          role="img"
          aria-label="Historial de LP"
        >
          <polyline
            points={pts}
            fill="none"
            stroke="var(--color-accent)"
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </svg>
        <span
          className="absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent"
          style={{ left: `${x(series.length - 1)}%`, top: `${y(last.value)}%` }}
          title={last.label}
        />
      </div>
      <div className="num mt-1 flex flex-wrap justify-between gap-x-4 text-xs text-dim">
        <span>{first.label}</span>
        <span className={diff >= 0 ? 'text-ok' : 'text-bad'}>
          {diff >= 0 ? '+' : '−'}
          {Math.abs(diff)} PL en {count(series.length, 'registro', 'registros')}
        </span>
        <span>{last.label}</span>
      </div>
    </div>
  );
}

function RadarChart({
  matches,
  reference,
}: {
  matches: readonly ProfileMatch[];
  reference: Reference | null;
}) {
  const r = reference ? radarAgainst(matches, reference) : radar(matches);
  const S = 220;
  const c = S / 2;
  const R = 78;
  const ang = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / 5;
  const pt = (i: number, v: number) =>
    `${(c + Math.cos(ang(i)) * R * (v / 100)).toFixed(1)},${(c + Math.sin(ang(i)) * R * (v / 100)).toFixed(1)}`;
  const poly = (vals: number[]) => vals.map((v, i) => pt(i, v)).join(' ');
  return (
    <div data-testid="profile-radar">
      <svg
        viewBox={`0 0 ${S} ${S}`}
        className="mx-auto h-56 w-full max-w-xs"
        role="img"
        aria-label="Radar de desempeño"
      >
        {[25, 50, 75, 100].map((g) => (
          <polygon
            key={g}
            points={poly([g, g, g, g, g])}
            fill="none"
            stroke="var(--color-line)"
            strokeWidth="1"
          />
        ))}
        {RADAR_AXES.map((a, i) => (
          <text
            key={a}
            x={c + Math.cos(ang(i)) * (R + 22)}
            y={c + Math.sin(ang(i)) * (R + 16) + 4}
            textAnchor="middle"
            fontSize="10"
            fill="var(--color-dim)"
          >
            {a}
          </text>
        ))}
        <polygon
          points={poly(r.reference)}
          fill="rgba(142,154,178,0.15)"
          stroke="var(--color-dim)"
          strokeWidth="1.5"
          strokeDasharray="4 3"
        />
        <polygon
          points={poly(r.you)}
          fill="rgba(240,178,50,0.25)"
          stroke="var(--color-accent)"
          strokeWidth="2.5"
        />
      </svg>
      <p className="mt-1 text-xs text-dim">
        <span className="text-accent">■</span> Vos (últimas {matches.length}) · <span>▭</span>{' '}
        {reference?.source === 'liga'
          ? `tu liga (${reference.label}, ${count(reference.n, 'partida', 'partidas')} de la meta)`
          : 'referencia aproximada por rol (todavía no hay muestra de tu liga)'}
        .
      </p>
    </div>
  );
}

function scoreTone(s: number): string {
  return s >= 7
    ? 'border-ok/60 text-ok'
    : s >= 4.5
      ? 'border-line text-ink'
      : 'border-bad/60 text-bad';
}

function HistoryRow({ m, maps, now }: { m: ProfileMatch; maps: DdragonMaps; now: number }) {
  const [open, setOpen] = useState(false);
  const champ = maps.champions.get(m.championId);
  const score = performanceScore(m);
  const bs = badges(m);
  return (
    <li
      className={`rounded-lg border border-l-4 ${m.win ? 'border-ally/40 border-l-ally bg-ally/5' : 'border-bad/40 border-l-bad bg-bad/5'}`}
      data-testid="history-row"
    >
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 p-3 text-left"
      >
        <div className="min-w-[5.5rem]">
          <div className={`text-sm font-bold ${m.win ? 'text-ally' : 'text-bad'}`}>
            {queueName(m.queueId)}
          </div>
          <div className="text-xs text-dim">{ago(m.createdAt, now)}</div>
        </div>
        <ChampionAvatar src={champ?.icon} name={championName(maps, m.championId)} size="lg" />
        <div className="flex items-center gap-1" data-testid="history-loadout">
          <div className="flex flex-col gap-0.5">
            {m.spells.slice(0, 2).map((id) => (
              <Icon
                key={id}
                src={maps.spells.get(id)?.icon}
                alt={spellName(maps, id)}
                size="size-5"
              />
            ))}
          </div>
          {m.runes && (
            <div className="flex flex-col gap-0.5">
              <Icon
                src={maps.runes.get(m.runes.keystoneId)?.icon}
                alt={runeName(maps, m.runes.keystoneId)}
                size="size-5"
              />
              <Icon
                src={maps.trees.get(m.runes.subStyleId)?.icon}
                alt={treeName(maps, m.runes.subStyleId)}
                size="size-5"
              />
            </div>
          )}
        </div>
        <div className="min-w-[6.5rem]">
          <div className={`text-sm font-bold ${m.win ? 'text-ally' : 'text-bad'}`}>
            {m.win ? 'Victoria' : 'Derrota'}
          </div>
          <div className="text-xs text-dim">
            {POSITION_LABEL[m.role] ?? 'Sin rol'} · {mmss(m.durationSec)}
          </div>
        </div>
        <div className="num min-w-[5.5rem]">
          <div className="font-semibold">
            {m.kills}/{m.deaths}/{m.assists}
          </div>
          <div className="text-xs text-dim">KDA {dec(kdaOf(m), 1)}</div>
        </div>
        <div className="num min-w-[4.5rem] text-sm">
          {dec(csPerMin(m), 1)} <span className="text-xs text-dim">CS/min</span>
        </div>
        <div className="hidden gap-0.5 md:flex" data-testid="history-items">
          {m.items.slice(0, 7).map((id, i) => (
            <ItemIcon key={`${id}-${i}`} id={id} items={maps.items} size="sm" />
          ))}
        </div>
        <div className="flex flex-1 flex-wrap items-center gap-1.5">
          {bs.map((b) => (
            <span
              key={b.id}
              className="rounded-full border border-accent/40 px-2 py-0.5 text-xs text-accent"
              data-testid="history-badge"
            >
              {b.label}
            </span>
          ))}
        </div>
        <span
          className={`num grid size-11 place-items-center rounded-full border-2 text-base font-bold ${scoreTone(score)}`}
          title="Puntaje de desempeño (0–10)"
          data-testid="history-score"
        >
          {dec(score, 1)}
        </span>
      </button>
      {open && (
        <div className="border-t border-line/60 p-3 text-sm" data-testid="history-detail">
          <p className="num flex flex-wrap gap-x-5 gap-y-1 text-dim">
            {m.gold !== undefined && <span>Oro {num(m.gold)}</span>}
            {m.damage !== undefined && <span>Daño a campeones {num(m.damage)}</span>}
            {m.vision !== undefined && <span>Visión {num(m.vision)}</span>}
            <span>Súbditos {m.cs}</span>
          </p>
          <LaneDetail m={m} maps={maps} />
        </div>
      )}
    </li>
  );
}

/** Los 10 jugadores de la partida: vienen con la partida (búsqueda de otro jugador) o del detalle del cliente (perfil propio). */
function playersOf(m: ProfileMatch, d: MatchDetailLike | null | undefined): MatchPlayer[] | null {
  if (m.players && m.players.length > 0) return m.players;
  if (!d || d.players.length === 0) return null;
  return d.players.map((p) => ({
    teamId: p.teamId,
    championId: p.championId,
    name: p.name,
    ...(p.puuid ? { puuid: p.puuid } : {}),
    role: p.role,
    level: p.level,
    kills: p.kills,
    deaths: p.deaths,
    assists: p.assists,
    cs: p.cs,
    damage: p.damage,
    items: p.items,
    win: p.win,
    me: p.participantId === d.me.participantId,
  }));
}
type MatchDetailLike = NonNullable<ReturnType<typeof useMatchDetail>>;

function LaneDetail({ m, maps }: { m: ProfileMatch; maps: DdragonMaps }) {
  const d = useMatchDetail(m.gameId, !m.players);
  const players = playersOf(m, d);
  if (m.players && m.players.length > 0)
    return (
      <div className="mt-3">
        <MatchPlayers players={m.players} maps={maps} />
      </div>
    );
  if (d === undefined)
    return <p className="mt-2 text-xs text-dim">Leyendo el detalle de la partida…</p>;
  if (d === null)
    return (
      <p className="mt-2 text-xs text-dim" data-testid="lane-unavailable">
        No pude leer el detalle de esta partida del cliente.
      </p>
    );
  const part =
    d.teamKills > 0 ? Math.round(((d.me.kills + d.me.assists) / d.teamKills) * 100) : null;
  const foe = d.laneOpponent;
  const row = (label: string, a: number, b: number, fmt: (n: number) => string = num) => (
    <tr key={label} className="border-t border-line/50">
      <td className="py-1 text-dim">{label}</td>
      <td className={`py-1 text-right ${a >= b ? 'font-semibold text-ok' : ''}`}>{fmt(a)}</td>
      <td className={`py-1 text-right ${b > a ? 'font-semibold text-bad' : ''}`}>{fmt(b)}</td>
    </tr>
  );
  return (
    <div className="mt-3" data-testid="lane-detail">
      {players && <MatchPlayers players={players} maps={maps} />}
      {part !== null && (
        <p className="text-xs text-dim" data-testid="participation">
          Participaste en el {part}% de los asesinatos de tu equipo ({d.me.kills + d.me.assists} de{' '}
          {d.teamKills}).
        </p>
      )}
      {foe ? (
        <div className="mt-2">
          <div
            className="text-xs font-semibold uppercase tracking-wide text-dim"
            data-testid="lane-title"
          >
            Rival de línea · {championName(maps, foe.championId)} ({foe.name})
          </div>
          <table className="num mt-1 w-full max-w-md text-sm">
            <thead className="text-xs text-dim">
              <tr>
                <th className="text-left font-medium"> </th>
                <th className="text-right font-medium">Vos</th>
                <th className="text-right font-medium">Rival</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-line/50">
                <td className="py-1 text-dim">KDA</td>
                <td className="py-1 text-right">
                  {d.me.kills}/{d.me.deaths}/{d.me.assists}
                </td>
                <td className="py-1 text-right">
                  {foe.kills}/{foe.deaths}/{foe.assists}
                </td>
              </tr>
              {row('Súbditos', d.me.cs, foe.cs)}
              {row('Oro', d.me.gold, foe.gold)}
              {row('Daño a campeones', d.me.damage, foe.damage)}
              {row('Visión', d.me.vision, foe.vision)}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="mt-2 text-xs text-dim">No se conoce el rival de tu línea en esta partida.</p>
      )}
    </div>
  );
}

function FocusCard({
  matches,
  reference,
  post,
}: {
  matches: readonly ProfileMatch[];
  reference: Reference | null;
  post: PostGameHistory | null;
}) {
  if (!reference && !post?.focus) return null;
  const tips = reference ? focusTips(matches, reference) : [];
  return (
    <Card title="Foco para la próxima" testId="profile-focus">
      {post?.focus && (
        <div
          className="mb-4 rounded-xl border border-accent/50 bg-accent/10 px-4 py-3"
          data-testid="postgame-focus"
        >
          <div className="text-sm font-semibold text-accent">De tus últimas partidas</div>
          <p className="text-base">{post.focus.text}</p>
          {post.progress.slice(0, 2).map((p) => (
            <p key={p.type} className="num mt-1 text-sm text-dim">
              {p.text}
            </p>
          ))}
        </div>
      )}
      {tips.length === 0 ? (
        <p className="text-sm text-dim">
          Con pocas partidas todavía no puedo recomendarte en qué enfocarte.
        </p>
      ) : (
        <ol className="flex flex-col gap-3">
          {tips.map((t, i) => (
            <li key={t.id} className="flex gap-3" data-testid="focus-tip">
              <span className="num grid size-7 shrink-0 place-items-center rounded-full border border-accent/60 text-sm font-bold text-accent">
                {i + 1}
              </span>
              <div>
                <div className="font-semibold">{t.title}</div>
                <p className="text-sm text-dim">{t.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}

function MasteryCard({ masteries, maps }: { masteries: readonly Mastery[]; maps: DdragonMaps }) {
  return (
    <Card title="Maestrías" testId="profile-mastery">
      {masteries.length === 0 ? (
        <p className="text-sm text-dim">El cliente no informó tus maestrías.</p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {masteries.map((m) => {
            const ch = maps.champions.get(m.championId);
            return (
              <li key={m.championId} className="flex items-center gap-3" data-testid="mastery-row">
                <Icon src={ch?.icon} alt={championName(maps, m.championId)} size="size-9" />
                <span className="min-w-0 flex-1 break-words font-semibold">
                  {championName(maps, m.championId)}
                </span>
                <span className="num text-dim">
                  nivel {m.level} · {num(m.points)} pts
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}

function DuosCard() {
  const { duos } = useDuos(true);
  return (
    <Card title="Jugaste con" testId="profile-duos">
      {duos === null ? (
        <p className="text-sm text-dim">Leyendo tus partidas…</p>
      ) : duos.length === 0 ? (
        <p className="text-sm text-dim">
          Todavía no repetiste compañeros (hacen falta 2 partidas juntos).
        </p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {duos.map((d) => (
            <li
              key={d.name}
              className="flex items-baseline justify-between gap-3"
              data-testid="duo-row"
            >
              <span className="min-w-0 break-words font-semibold">{d.name}</span>
              <span className="num shrink-0 text-dim">
                {count(d.games, 'partida', 'partidas')} · {pct(d.winrate, 0)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PlayedWithCard({
  rows,
}: {
  rows: ReadonlyArray<{ name: string; games: number; winrate: number }>;
}) {
  return (
    <Card title="Jugaste con" testId="profile-duos">
      {rows.length === 0 ? (
        <p className="text-sm text-dim">
          Todavía no repitió compañeros en estas partidas (hacen falta 2 juntos).
        </p>
      ) : (
        <ul className="flex flex-col gap-2 text-sm">
          {rows.map((d) => (
            <li
              key={d.name}
              className="flex items-baseline justify-between gap-3"
              data-testid="duo-row"
            >
              <span className="min-w-0 break-words font-semibold">{d.name}</span>
              <span className="num shrink-0 text-dim">
                {count(d.games, 'partida', 'partidas')} ·{' '}
                <WinRateCell value={d.winrate} digits={0} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** Estadísticas por campeón de las partidas leídas (todas, no solo las 5 de arriba). */
function ChampionsTab({ matches, maps }: { matches: readonly ProfileMatch[]; maps: DdragonMaps }) {
  const rows = championTable([...matches]);
  const byChamp = new Map<number, { cs: number; min: number; roles: Map<string, number> }>();
  for (const m of matches) {
    const e = byChamp.get(m.championId) ?? { cs: 0, min: 0, roles: new Map() };
    e.cs += m.cs;
    e.min += m.durationSec / 60;
    if (m.role) e.roles.set(m.role, (e.roles.get(m.role) ?? 0) + 1);
    byChamp.set(m.championId, e);
  }
  return (
    <Card title="Estadísticas de campeones" testId="profile-champions-tab">
      {rows.length === 0 ? (
        <p className="text-sm text-dim">Todavía no hay partidas para mostrar.</p>
      ) : (
        <table className="num w-full text-sm">
          <thead className="text-left text-xs uppercase tracking-wide text-dim">
            <tr>
              <th className="pb-2 font-medium">Campeón</th>
              <th className="pb-2 text-right font-medium">Partidas</th>
              <th className="pb-2 text-right font-medium">Win rate</th>
              <th className="pb-2 text-right font-medium">KDA</th>
              <th className="pb-2 text-right font-medium">CS/min</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => {
              const ch = maps.champions.get(c.championId);
              const e = byChamp.get(c.championId);
              return (
                <tr key={c.championId} className="border-t border-line/60" data-testid="champ-row">
                  <td className="py-1.5">
                    <span className="flex items-center gap-2">
                      <ChampionAvatar
                        src={ch?.icon}
                        name={championName(maps, c.championId)}
                        size="md"
                      />
                      <span className="break-words">{championName(maps, c.championId)}</span>
                    </span>
                  </td>
                  <td className="text-right">{c.games}</td>
                  <td className="text-right">
                    <WinRateCell value={c.winrate} digits={0} />
                  </td>
                  <td className="text-right">{dec(c.kda, 1)}</td>
                  <td className="text-right">{e && e.min > 0 ? dec(e.cs / e.min, 1) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Card>
  );
}

/** «Partida en vivo»: el scouting que ya existe (solo tu partida; la de otro jugador no se consulta). */
function LiveTab({
  external,
  scouting,
  maps,
  riotState,
}: {
  external: boolean;
  scouting: ScoutedPlayer[];
  maps: DdragonMaps;
  riotState: string | undefined;
}) {
  return (
    <Card title="Partida en vivo" testId="profile-live">
      {external ? (
        <p className="text-sm text-dim" data-testid="live-empty">
          La partida en vivo de otros jugadores no se consulta: solo veo la tuya.
        </p>
      ) : scouting.length === 0 ? (
        <p className="text-sm text-dim" data-testid="live-empty">
          No estás en una partida. Cuando empiece una, acá ves a los jugadores con su rango, su
          maestría y sus etiquetas.
        </p>
      ) : (
        <ScoutingPanel players={scouting} maps={maps} riotState={riotState} />
      )}
    </Card>
  );
}

/** Pantalla de lobby = tu perfil (rango, últimas partidas, desempeño). Todo viene del cliente de LoL: no necesita key de Riot. */
export function ProfileScreen({
  maps,
  lookupId = null,
  onCloseLookup,
  version = null,
  scouting = [],
  riotState,
}: {
  maps: DdragonMaps;
  /** Versión de Data Dragon (para el ícono de invocador). */
  version?: string | null;
  /** Jugadores de la partida actual con scouting (pestaña «Partida en vivo»). */
  scouting?: ScoutedPlayer[];
  riotState?: string | undefined;
  /** Riot ID de otro jugador (buscador): muestra su perfil con la misma pantalla, sin lo que es solo tuyo (metas, foco, dúos). */
  lookupId?: string | null;
  onCloseLookup?: () => void;
}) {
  const own = useProfile(!lookupId);
  const [tab, setTab] = useState<'resumen' | 'campeones' | 'vivo'>('resumen');
  useEffect(() => setTab('resumen'), [lookupId]);
  const other = useLookup(lookupId);
  const external = lookupId !== null;
  const data = external ? other.data : own.data;
  const loading = external ? other.loading : own.loading;
  const error = external ? !!other.error : own.error;
  const postFocus = usePostGameFocus(true);
  const [page, setPage] = useState(0);
  const now = data?.updatedAt ?? 0;
  const matches = useMemo(
    () => [...(data?.matches ?? [])].sort((a, b) => b.createdAt - a.createdAt),
    [data],
  );
  if (loading && !data) return <Skeleton />;
  if (external && !data)
    return (
      <div
        className="flex flex-1 flex-col items-start justify-center gap-3 p-6 sm:p-12"
        data-testid="lookup-error"
      >
        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{lookupId}</h2>
        <p className="max-w-2xl text-lg text-dim" role="alert">
          {other.error ?? 'No encontré a ese jugador.'}
        </p>
        <button
          type="button"
          onClick={onCloseLookup}
          className="rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:border-accent"
          data-testid="lookup-back"
        >
          ← Volver a mi perfil
        </button>
      </div>
    );
  if (!data || !data.available)
    return (
      <div
        className="flex flex-1 flex-col items-start justify-center gap-3 p-6 sm:p-12"
        data-testid="profile-unavailable"
      >
        <h2 className="text-3xl font-bold tracking-tight sm:text-4xl">Estás en el lobby</h2>
        <p className="max-w-2xl text-lg text-dim">
          {error
            ? 'No pude hablar con la app local. Revisá que siga abierta y reintentá.'
            : (data?.reason ?? 'Todavía no hay datos de tu perfil.')}{' '}
          Cuando arranque la selección de campeones te muestro runas y hechizos.
        </p>
        {error && (
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg border border-line px-4 py-2 text-sm font-semibold hover:border-accent"
          >
            Reintentar
          </button>
        )}
      </div>
    );

  const solo = data.ranked.find(
    (q) => q.queueType === 'RANKED_SOLO_5x5' && q.tier && q.tier !== 'NONE',
  );
  const flex = data.ranked.find(
    (q) => q.queueType === 'RANKED_FLEX_SR' && q.tier && q.tier !== 'NONE',
  );
  const s = summarize(matches);
  const champs = championTable(matches).slice(0, 6);
  const roles = roleDistribution(matches);
  const pg = paginate(matches, page, 10);
  const total = (solo?.wins ?? 0) + (solo?.losses ?? 0);

  return (
    <div
      className={`grid gap-4 p-3 sm:p-6 ${tab === 'resumen' ? 'lg:grid-cols-[minmax(0,1fr)_26rem]' : ''}`}
      data-testid="profile"
    >
      <div className="flex min-w-0 flex-col gap-4">
        <section
          className="rounded-2xl border border-accent/40 bg-panel p-4 sm:p-6"
          data-testid="profile-rank"
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4" data-testid="profile-header">
              <ProfileIcon
                version={version}
                iconId={data.summoner?.profileIconId ?? 0}
                name={data.summoner?.gameName ?? 'Invocador'}
                level={data.summoner?.level}
              />
              <div>
                <div className="text-sm font-semibold uppercase tracking-[0.14em] text-dim">
                  {external ? 'Perfil de jugador' : 'Tu perfil'}
                </div>
                <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                  {data.summoner
                    ? `${data.summoner.gameName}#${data.summoner.tagLine}`
                    : 'Invocador'}
                </h2>
                {data.summoner && data.summoner.level > 0 && (
                  <div className="text-sm text-dim">Nivel {data.summoner.level}</div>
                )}
                {!external && (
                  <button
                    type="button"
                    onClick={own.refresh}
                    className="mt-2 rounded-lg border border-line px-3 py-1 text-xs font-semibold hover:border-accent"
                    data-testid="profile-refresh"
                  >
                    Actualizar
                  </button>
                )}
                {external && (
                  <button
                    type="button"
                    onClick={onCloseLookup}
                    className="mt-2 rounded-lg border border-line px-3 py-1 text-xs font-semibold hover:border-accent"
                    data-testid="lookup-back"
                  >
                    ← Volver a mi perfil
                  </button>
                )}
              </div>
            </div>
            {solo ? (
              <div className="text-right">
                <div className="text-sm text-dim">Solo/Dúo</div>
                <div className="text-2xl font-bold text-accent sm:text-3xl">
                  {tierName(solo.tier, solo.division)}
                </div>
                <div className="num text-lg">{solo.lp} PL</div>
              </div>
            ) : (
              <div className="text-sm text-dim">Sin rango en Solo/Dúo</div>
            )}
          </div>
          {solo && (
            <div className="mt-4">
              <div className="num flex flex-wrap justify-between gap-x-4 text-sm">
                <span>
                  {solo.wins}V {solo.losses}D · {pct(total ? solo.wins / total : 0, 0)} de victorias
                </span>
                <span className="text-dim">
                  {solo.hotStreak ? '🔥 En racha · ' : ''}
                  {data.highest
                    ? `Mejor rango: ${tierName(data.highest.tier, data.highest.division)}`
                    : ''}
                </span>
              </div>
              <div
                className="mt-2 h-2.5 overflow-hidden rounded-full bg-bad/40"
                role="progressbar"
                aria-valuenow={Math.round((total ? solo.wins / total : 0) * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-ok"
                  style={{ width: `${Math.round((total ? solo.wins / total : 0) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </section>

        <PillTabs
          tabs={[
            { id: 'resumen', label: 'Resumen' },
            { id: 'campeones', label: 'Estadísticas de campeones' },
            { id: 'vivo', label: 'Partida en vivo' },
          ]}
          value={tab}
          onChange={setTab}
          label="Secciones del perfil"
          testId="profile-tabs"
        />

        {tab === 'campeones' && <ChampionsTab matches={matches} maps={maps} />}
        {tab === 'vivo' && (
          <LiveTab external={external} scouting={scouting} maps={maps} riotState={riotState} />
        )}

        {tab === 'resumen' && (
          <>
            {!external && (
              <Card title="Historial de LP" testId="profile-lp">
                <LpChart data={data} />
              </Card>
            )}

            <Card
              title={
                s.games >= PROFILE_MATCH_LIMIT
                  ? `Últimas ${count(PROFILE_MATCH_LIMIT, 'partida', 'partidas')}`
                  : s.games === 1
                    ? 'Última partida'
                    : `Últimas ${count(s.games, 'partida', 'partidas')}`
              }
              testId="profile-summary"
            >
              {s.games === 0 ? (
                <p className="text-sm text-dim">Todavía no hay partidas para mostrar.</p>
              ) : (
                <dl className="num grid grid-cols-2 gap-4 sm:grid-cols-5">
                  {[
                    ['Victorias', `${s.wins}V ${s.games - s.wins}D · ${pct(s.winrate, 0)}`],
                    ['KDA', dec(s.kda, 2)],
                    ['Promedio', `${dec(s.kills, 1)}/${dec(s.deaths, 1)}/${dec(s.assists, 1)}`],
                    ['CS/min', dec(s.csPerMin, 1)],
                    [
                      'Racha',
                      s.streak > 0
                        ? count(s.streak, 'victoria', 'victorias')
                        : count(Math.abs(s.streak), 'derrota', 'derrotas'),
                    ],
                  ].map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs uppercase tracking-wide text-dim">{k}</dt>
                      <dd className="text-lg font-semibold">{v}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {s.games > 0 && (
                <ul
                  className="flex flex-wrap gap-3 border-t border-line/60 pt-3"
                  data-testid="profile-top3"
                >
                  {champs.slice(0, 3).map((c) => {
                    const ch = maps.champions.get(c.championId);
                    return (
                      <li key={c.championId} className="flex items-center gap-2 text-sm">
                        <ChampionAvatar
                          src={ch?.icon}
                          name={championName(maps, c.championId)}
                          size="md"
                        />
                        <span className="num">
                          <WinRateCell value={c.winrate} digits={0} /> · {c.games} part. ·{' '}
                          <span className="text-dim">KDA {dec(c.kda, 1)}</span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>

            <div className="grid gap-4 sm:grid-cols-2" data-testid="profile-queues">
              {[
                ['Solo/Dúo', solo],
                ['Flex', flex],
              ].map(([label, q]) => {
                const qq = q as typeof solo;
                const t = qq ? qq.wins + qq.losses : 0;
                return (
                  <Card key={label as string} title={label as string}>
                    {qq ? (
                      <div className="flex items-baseline justify-between gap-3">
                        <div>
                          <div className="text-xl font-bold text-accent">
                            {tierName(qq.tier, qq.division)}
                          </div>
                          <div className="num text-sm text-dim">{qq.lp} PL</div>
                        </div>
                        <div className="num text-right text-sm">
                          <div>
                            {qq.wins}V {qq.losses}D
                          </div>
                          <WinRateCell value={t ? qq.wins / t : null} digits={0} />
                        </div>
                      </div>
                    ) : (
                      <p className="text-sm text-dim">Sin clasificar esta temporada.</p>
                    )}
                  </Card>
                );
              })}
            </div>

            {!external && <GoalsCard />}
            {!external && (
              <FocusCard matches={matches} reference={data.reference} post={postFocus} />
            )}

            <Card title="Historial de partidas" testId="profile-history">
              <ul className="flex flex-col gap-2">
                {pg.rows.map((m) => (
                  <HistoryRow key={m.gameId} m={m} maps={maps} now={now} />
                ))}
                {pg.rows.length === 0 && (
                  <li className="text-sm text-dim">Sin partidas todavía.</li>
                )}
              </ul>
              {pg.pages > 1 && (
                <nav
                  className="mt-3 flex items-center justify-between gap-2 text-sm"
                  aria-label="Páginas del historial"
                >
                  <button
                    type="button"
                    disabled={pg.page === 0}
                    onClick={() => setPage(pg.page - 1)}
                    className="rounded-lg border border-line px-3 py-1.5 hover:border-accent disabled:opacity-40"
                    data-testid="history-prev"
                  >
                    ◀ Anterior
                  </button>
                  <span className="num text-dim" data-testid="history-page">
                    Página {pg.page + 1} de {pg.pages}
                  </span>
                  <button
                    type="button"
                    disabled={pg.page >= pg.pages - 1}
                    onClick={() => setPage(pg.page + 1)}
                    className="rounded-lg border border-line px-3 py-1.5 hover:border-accent disabled:opacity-40"
                    data-testid="history-next"
                  >
                    Siguiente ▶
                  </button>
                </nav>
              )}
            </Card>
          </>
        )}
      </div>

      {tab === 'resumen' && (
        <div className="flex min-w-0 flex-col gap-4">
          <Card title="Desempeño" testId="profile-radar-card">
            <RadarChart matches={matches} reference={data.reference} />
          </Card>
          <Card title="Campeones (últimas partidas)" testId="profile-champions">
            <table className="num w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-dim">
                <tr>
                  <th className="pb-2 font-medium">Campeón</th>
                  <th className="pb-2 text-right font-medium">Part.</th>
                  <th className="pb-2 text-right font-medium">Win rate</th>
                  <th className="pb-2 text-right font-medium">KDA</th>
                </tr>
              </thead>
              <tbody>
                {champs.map((c) => {
                  const ch = maps.champions.get(c.championId);
                  return (
                    <tr key={c.championId} className="border-t border-line/60">
                      <td className="py-1.5">
                        <span className="flex items-center gap-2">
                          <ChampionAvatar
                            src={ch?.icon}
                            name={championName(maps, c.championId)}
                            size="md"
                          />
                          <span className="break-words">{championName(maps, c.championId)}</span>
                        </span>
                      </td>
                      <td className="text-right">{c.games}</td>
                      <td className="text-right">
                        <WinRateCell value={c.winrate} digits={0} />
                      </td>
                      <td className="text-right">{dec(c.kda, 1)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
          <MasteryCard masteries={data.masteries} maps={maps} />
          {!external && <MyStatsCard maps={maps} />}
          {external ? <PlayedWithCard rows={data.playedWith} /> : <DuosCard />}
          <Card title="Roles" testId="profile-roles">
            <ul className="flex flex-col gap-2 text-sm">
              {roles.map((r) => (
                <li key={r.role}>
                  <div className="flex justify-between">
                    <span>{POSITION_LABEL[r.role] ?? 'Sin rol'}</span>
                    <span className="num text-dim">
                      {r.games} · {pct(r.share, 0)}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-line">
                    <div
                      className="h-full bg-accent"
                      style={{ width: `${Math.round(r.share * 100)}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          <p className="text-xs text-dim">
            Los datos salen de tu cliente de LoL (no hace falta key de Riot). El puntaje 0–10 es una
            guía simple: KDA, farmeo contra la referencia del rol, pocas muertes y victoria.
          </p>
        </div>
      )}
    </div>
  );
}
