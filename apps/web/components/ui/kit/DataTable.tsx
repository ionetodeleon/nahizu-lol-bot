'use client';

import { useState, type ReactNode } from 'react';

export interface Column<R> {
  key: string;
  label: string;
  render: (row: R) => ReactNode;
  /** Valor para ordenar; sin esto la columna no ordena. */
  sort?: (row: R) => number | string;
  align?: 'left' | 'right';
}

/** Tabla densa ordenable (campeón · WR · pick rate · partidas). Click en el encabezado: ordena; otra vez: invierte. */
export function DataTable<R>({
  columns,
  rows,
  rowKey,
  defaultSort,
  maxHeight,
  label,
}: {
  columns: ReadonlyArray<Column<R>>;
  rows: ReadonlyArray<R>;
  rowKey: (row: R) => string | number;
  defaultSort?: { key: string; dir: 'asc' | 'desc' };
  maxHeight?: string;
  label: string;
}) {
  const [sort, setSort] = useState(defaultSort ?? null);
  const col = sort ? columns.find((c) => c.key === sort.key) : undefined;
  const sorted =
    col?.sort && sort
      ? [...rows].sort((a, b) => {
          const x = col.sort!(a);
          const y = col.sort!(b);
          const d = x < y ? -1 : x > y ? 1 : 0;
          return sort.dir === 'asc' ? d : -d;
        })
      : rows;
  return (
    <div className="overflow-auto" style={maxHeight ? { maxHeight } : undefined}>
      <table className="w-full border-collapse text-sm" aria-label={label} data-testid="data-table">
        <thead className="sticky top-0 bg-panel text-[11px] uppercase tracking-wide text-dim">
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  className={`px-2 py-1.5 font-semibold ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {c.sort ? (
                    <button
                      type="button"
                      onClick={() =>
                        setSort(
                          active
                            ? { key: c.key, dir: sort!.dir === 'asc' ? 'desc' : 'asc' }
                            : { key: c.key, dir: 'desc' },
                        )
                      }
                      className={`uppercase ${active ? 'text-ink' : 'hover:text-ink'}`}
                    >
                      {c.label}
                      {active ? (sort!.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr key={rowKey(r)} className="border-t border-line/60 hover:bg-panel2/60">
              {columns.map((c) => (
                <td
                  key={c.key}
                  className={`num px-2 py-1.5 ${c.align === 'right' ? 'text-right' : 'text-left'}`}
                >
                  {c.render(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
