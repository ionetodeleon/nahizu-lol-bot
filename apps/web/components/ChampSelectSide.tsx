'use client';

import type { Champion, ChampSelectState, DraftAdvice } from '@lolcoach/shared';
import { count } from '@lolcoach/shared';
import { GameImage } from '@/components/ui/GameImage';
import { Panel } from '@/components/ui/kit/Panel';
import { Chip } from '@/components/ui/kit/Chip';
import { DataTable, type Column } from '@/components/ui/kit/DataTable';
import { pct, POSITION_LABEL } from '@/lib/format';
import { TEXT, wrTone } from '@/components/ui/kit/tone';
import { composition } from '@/lib/lobbyInsights';

type Champions = ReadonlyMap<number, Champion>;

/** Tabla de mejores picks para tu rol (los mismos del coach de draft, en forma de tabla ordenable). Solo sugiere. */
export function BestPicksTable({
  advice,
  champions,
}: {
  advice: DraftAdvice | null;
  champions: Champions;
}) {
  const rows = (advice?.picks ?? []).filter((r) => r.games > 0);
  const noData = advice?.noData ?? [];
  const cols: Column<(typeof rows)[number]>[] = [
    {
      key: 'c',
      label: 'Campeón',
      sort: (r) => r.championName,
      render: (r) => {
        const c = champions.get(r.championId);
        return (
          <span className="flex items-center gap-2" title={r.line}>
            {c && (
              <GameImage src={c.icon} alt={c.name} className="size-6 rounded border border-line" />
            )}
            <span className="truncate font-medium">{r.championName}</span>
          </span>
        );
      },
    },
    {
      key: 'wr',
      label: 'Win rate',
      align: 'right',
      sort: (r) => r.winrate ?? -1,
      render: (r) =>
        r.winrate === null ? (
          <span className="text-dim">—</span>
        ) : (
          <span className={TEXT[wrTone(r.winrate)]}>{pct(r.winrate)}</span>
        ),
    },
    { key: 'n', label: 'Partidas', align: 'right', sort: (r) => r.games, render: (r) => r.games },
    {
      key: 's',
      label: 'Puntaje',
      align: 'right',
      sort: (r) => r.score,
      render: (r) => (
        <span className={r.score >= 0 ? 'text-ok' : 'text-bad'}>
          {r.score > 0 ? '+' : ''}
          {r.score}
        </span>
      ),
    },
  ];
  return (
    <Panel
      title={`Mejores picks${advice ? ` · ${POSITION_LABEL[advice.role.toLowerCase()] ?? advice.role.toLowerCase()}` : ''}`}
      testId="best-picks"
    >
      {rows.length === 0 ? (
        <p className="text-sm text-dim">
          Cuando haya meta de tu rol te muestro acá los campeones que mejor encajan con tu pool y
          con lo que ya se ve en el draft.
        </p>
      ) : (
        <DataTable
          label="Mejores picks"
          columns={cols}
          rows={rows}
          rowKey={(r) => r.championId}
          defaultSort={{ key: 's', dir: 'desc' }}
          maxHeight="18rem"
        />
      )}
      {noData.length > 0 && (
        <div className="mt-2 text-xs text-dim" data-testid="best-picks-nodata">
          <span className="font-semibold">Sin datos de la meta en este rol:</span>{' '}
          {noData.map((r) => r.championName).join(', ')}
        </div>
      )}
    </Panel>
  );
}

/** Lectura rápida de las composiciones a partir de lo que ya es visible en el champ select (campeones, nunca invocadores). */
export function LobbyInsights({
  state,
  champions,
}: {
  state: ChampSelectState;
  champions: Champions;
}) {
  const pick = (ps: ChampSelectState['myTeam']) =>
    ps
      .map((p) => champions.get(p.championId || p.championPickIntent))
      .filter((c): c is Champion => !!c);
  const mine = composition(pick(state.myTeam));
  const theirs = composition(pick(state.theirTeam));
  const row = (label: string, c: ReturnType<typeof composition>) => (
    <div className="flex flex-col gap-1">
      <div className="text-xs font-semibold text-dim">
        {label} · {count(c.total, 'campeón visible', 'campeones visibles')}
      </div>
      {c.total === 0 ? (
        <span className="text-xs text-dim">Todavía no se ve ninguno.</span>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          <Chip tone={c.magicShare > 0.6 ? 'accent' : 'neutral'}>
            {Math.round(c.magicShare * 100)} % daño mágico
          </Chip>
          <Chip tone={c.magicShare < 0.4 ? 'accent' : 'neutral'}>
            {Math.round((1 - c.magicShare) * 100)} % daño físico
          </Chip>
          {c.tanks > 0 && <Chip>{count(c.tanks, 'tanque', 'tanques')}</Chip>}
          {c.assassins > 0 && <Chip>{count(c.assassins, 'asesino', 'asesinos')}</Chip>}
          {c.tanks === 0 && c.total >= 3 && <Chip tone="accent">sin tanques</Chip>}
        </div>
      )}
    </div>
  );
  return (
    <Panel title="Lectura del lobby" testId="lobby-insights">
      {row('Tu equipo', mine)}
      {row('Equipo rival', theirs)}
    </Panel>
  );
}
