'use client';

import { useEffect, useState } from 'react';
import { PERSONAL } from '@lolcoach/shared';
import { useToast } from '@/components/ui/Toast';
import { POSITION_LABEL, pct } from '@/lib/format';
import type { DdragonMaps } from '@/lib/useDdragon';
import {
  usePersonal,
  type PersonalChampion,
  type PersonalRow,
  type PersonalTable,
} from '@/lib/usePersonal';
import { count } from '@lolcoach/shared';

function Table({
  title,
  rows,
  name,
}: {
  title: string;
  rows: readonly PersonalRow[];
  name: (key: string) => string;
}) {
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h4 className="text-xs font-semibold uppercase tracking-[0.14em] text-dim">{title}</h4>
      <table className="num w-full text-left text-sm">
        <thead className="text-xs text-dim">
          <tr>
            <th className="py-1 font-normal">Opción</th>
            <th className="py-1 text-right font-normal">Partidas</th>
            <th className="py-1 text-right font-normal">Tu WR</th>
            <th className="py-1 text-right font-normal">Meta</th>
            <th className="py-1 text-right font-normal">Diferencia</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const few = r.games < PERSONAL.minGames;
            return (
              <tr key={r.key} className="border-t border-line" data-testid="my-row">
                <td className="max-w-0 truncate py-1.5 pr-2" data-tip={name(r.key)}>
                  {name(r.key)}
                </td>
                <td className="py-1.5 text-right">{r.games}</td>
                <td
                  className={`py-1.5 text-right ${few ? 'text-dim' : ''}`}
                  data-tip={few ? 'Muestra chica: dato preliminar' : undefined}
                >
                  {r.winrate === null ? '—' : pct(r.winrate, 0)}
                  {few ? '*' : ''}
                </td>
                <td className="py-1.5 text-right text-dim">
                  {r.metaWinrate === null ? '—' : pct(r.metaWinrate, 0)}
                </td>
                <td
                  className={`py-1.5 text-right font-semibold ${
                    r.diff === null || few
                      ? 'text-dim'
                      : r.diff >= 0.05
                        ? 'text-ok'
                        : r.diff <= -0.05
                          ? 'text-bad'
                          : 'text-ink'
                  }`}
                >
                  {r.diff === null ? '—' : `${r.diff > 0 ? '+' : ''}${Math.round(r.diff * 100)}`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** «Mis estadísticas» por campeón: tabla compacta de runas e ítems con tu winrate, partidas y diferencia contra el promedio de la meta. */
export function MyStatsCard({ maps }: { maps: DdragonMaps }) {
  const { toast } = useToast();
  const { list, busy, table, update } = usePersonal(true);
  const [sel, setSel] = useState<PersonalChampion | null>(null);
  const [data, setData] = useState<PersonalTable | null>(null);
  useEffect(() => {
    if (!sel && list?.champions[0]) setSel(list.champions[0]);
  }, [list, sel]);
  useEffect(() => {
    if (!sel) return;
    let live = true;
    void table(sel).then((t) => live && setData(t));
    return () => {
      live = false;
    };
  }, [sel, table]);

  const item = (k: string) => maps.items.get(Number(k))?.name ?? `ítem ${k}`;
  const spells = (k: string) =>
    k
      .split(',')
      .map((n) => maps.spells.get(Number(n))?.name ?? n)
      .join(' + ');
  const champName = (id: number) => maps.champions.get(id)?.name ?? `Campeón ${id}`;

  return (
    <section className="rounded-2xl border border-line bg-panel p-4 sm:p-5" data-testid="my-stats">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-sm font-semibold uppercase tracking-[0.14em] text-dim">
          Mis estadísticas
        </h3>
        <button
          type="button"
          disabled={busy}
          onClick={async () => {
            const r = await update();
            if (!r)
              toast('error', 'No pude bajar tus partidas. Revisá tu conexión y probá de nuevo.');
            else if ('unavailable' in r && r.unavailable)
              toast(
                'info',
                'Necesito la key de Riot (o el acceso compartido) y estar en el cliente para bajar tus partidas.',
              );
            else
              toast(
                'ok',
                r.added > 0
                  ? `Listo: sumé ${count(r.added, 'partida', 'partidas')} nuevas.`
                  : 'Tus partidas ya estaban al día.',
              );
          }}
          className="rounded-lg border border-line px-3 py-1 text-sm hover:border-accent"
          data-testid="my-stats-update"
        >
          {busy ? (
            <>
              <span className="spinner" aria-hidden="true" /> Actualizando…
            </>
          ) : (
            'Actualizar mis partidas'
          )}
        </button>
      </div>
      {!list ? (
        <div className="skeleton h-24 w-full" aria-busy="true" />
      ) : list.champions.length === 0 ? (
        <p className="text-sm text-dim" data-testid="my-stats-empty">
          Todavía no tengo partidas tuyas. Se bajan solas al terminar cada partida ranked (hace
          falta la key de Riot o el acceso compartido), o tocá «Actualizar mis partidas».
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm text-dim">
              Campeón
              <select
                className="rounded-lg border border-line bg-bg px-2 py-1 text-ink"
                value={sel ? `${sel.championId}:${sel.role}` : ''}
                onChange={(e) =>
                  setSel(
                    list.champions.find((c) => `${c.championId}:${c.role}` === e.target.value) ??
                      null,
                  )
                }
                data-testid="my-stats-champ"
              >
                {list.champions.map((c) => (
                  <option key={`${c.championId}:${c.role}`} value={`${c.championId}:${c.role}`}>
                    {champName(c.championId)} · {POSITION_LABEL[c.role.toLowerCase()] ?? c.role} (
                    {c.games})
                  </option>
                ))}
              </select>
            </label>
            <span className="num text-sm text-dim">
              {count(list.total, 'partida', 'partidas')} tuyas guardadas
              {sel &&
                ` · ${Math.round((sel.wins / Math.max(1, sel.games)) * 100)} % con ${champName(sel.championId)}`}
            </span>
          </div>
          {data ? (
            <div className="grid gap-4 lg:grid-cols-2">
              <Table
                title="Runa clave"
                rows={data.keystone}
                name={(k) => maps.runes.get(Number(k))?.name ?? `runa ${k}`}
              />
              <Table title="Hechizos" rows={data.spells} name={spells} />
              <Table
                title="Primer ítem"
                rows={data.core
                  .filter((r) => r.key.startsWith('1:'))
                  .map((r) => ({ ...r, key: r.key.split(':')[1]! }))}
                name={item}
              />
              <Table title="Botas" rows={data.boots} name={item} />
              <div className="lg:col-span-2">
                <Table title="Ítems finales" rows={data.items} name={item} />
              </div>
            </div>
          ) : (
            <div className="skeleton h-32 w-full" aria-busy="true" />
          )}
          <p className="text-xs text-dim">
            Tu winrate pesa más los parches recientes. «*» = menos de{' '}
            {count(PERSONAL.minGames, 'partida', 'partidas')}
            (dato preliminar): nunca se compara con la meta.
          </p>
        </div>
      )}
    </section>
  );
}
