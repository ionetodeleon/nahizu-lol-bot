'use client';

import { useEffect, useState } from 'react';
import { useExpiring } from '@/lib/noticeTiming';
import { GOAL_DEFS, GOAL_MIN_GAMES, type GoalType } from '@lolcoach/shared';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { useToast } from '@/components/ui/Toast';
import { useGoals, type GoalView } from '@/lib/useGoals';
import { count } from '@lolcoach/shared';

const STATUS = {
  ok: { text: 'Vas cumpliendo', cls: 'text-ok', bar: 'bg-ok' },
  risk: { text: 'Hoy no llegás', cls: 'text-accent', bar: 'bg-accent' },
  pending: { text: 'En curso', cls: 'text-dim', bar: 'bg-dim' },
} as const;

function Goal({
  g,
  onEdit,
  onDismiss,
}: {
  g: GoalView;
  onEdit: (t: number) => void;
  onDismiss: () => void;
}) {
  const s = STATUS[g.status];
  const [editing, setEditing] = useState(false);
  const [val, setVal] = useState(String(g.target));
  return (
    <li
      className="flex flex-col gap-1.5 rounded-xl border border-line bg-bg/40 p-3"
      data-testid="goal"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1 font-semibold">{g.label}</span>
        <span className={`text-xs font-semibold ${s.cls}`}>{s.text}</span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-valuenow={Math.round(g.progress * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Progreso: ${g.label}`}
      >
        <div
          className={`h-full rounded-full ${s.bar} transition-[width] duration-300`}
          style={{ width: `${Math.round(g.progress * 100)}%` }}
        />
      </div>
      <p className="num text-xs text-dim">
        {g.current === null
          ? 'Todavía sin partidas analizadas esta semana'
          : `Esta semana: ${g.current.toLocaleString('es-MX')} ${g.unit} en ${g.games} ${g.games === 1 ? 'partida' : 'partidas'}`}
        {g.games > 0 && g.games < GOAL_MIN_GAMES
          ? ` (con ${count(GOAL_MIN_GAMES, 'partida', 'partidas')} se confirma)`
          : ''}
        {' · '}
        {g.why}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {editing ? (
          <>
            <input
              type="number"
              step={g.step}
              value={val}
              onChange={(e) => setVal(e.target.value)}
              aria-label="Nuevo valor del objetivo"
              className="w-24 rounded-lg border border-line bg-bg px-2 py-1"
              data-testid="goal-input"
            />
            <button
              type="button"
              onClick={() => {
                const n = Number(val);
                if (Number.isFinite(n) && n >= 0) onEdit(n);
                setEditing(false);
              }}
              className="rounded-lg bg-accent px-3 py-1 text-xs font-semibold text-bg"
              data-testid="goal-save"
            >
              Guardar
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg border border-line px-3 py-1 text-xs"
            >
              Cancelar
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={() => setEditing(true)}
              className="rounded-lg border border-line px-3 py-1 text-xs hover:border-accent"
              data-testid="goal-edit"
            >
              Editar número
            </button>
            <ConfirmButton
              label="Descartar"
              confirmLabel="¿Descartar? Tocá de nuevo"
              onConfirm={onDismiss}
              className="rounded-lg border border-line px-3 py-1 text-xs hover:border-bad hover:text-bad"
              testId="goal-dismiss"
            />
          </>
        )}
      </div>
    </li>
  );
}

/** «Objetivos de la semana»: 1–3 metas medibles propuestas con tus partidas; las elegís, editás o descartás. Seguimiento automático. */
export function GoalsCard() {
  const { toast } = useToast();
  const { data, error, add, edit, dismiss } = useGoals();
  const { value: shownErr, set: setShownErr, hover: errHover } = useExpiring<string>();
  useEffect(() => {
    if (error) setShownErr(error);
  }, [error, setShownErr]);
  const [pick, setPick] = useState<GoalType | ''>('');
  if (!data)
    return (
      <section className="rounded-2xl border border-line bg-panel p-4 sm:p-5" aria-busy="true">
        <div className="skeleton h-20" />
      </section>
    );
  const free = data.catalog.filter((c) => !data.goals.some((g) => g.type === c.type));
  return (
    <section className="rounded-2xl border border-line bg-panel p-4 sm:p-5" data-testid="goals">
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-dim">
        Objetivos de la semana
      </h3>
      {shownErr && (
        <p className="mb-2 text-sm text-bad" role="alert" {...errHover}>
          ✕ {shownErr}
        </p>
      )}
      {data.goals.length === 0 ? (
        <p className="text-sm text-dim" data-testid="goals-empty">
          No tenés objetivos esta semana. Elegí uno de la lista de abajo y lo sigo solo, partida a
          partida.
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {data.goals.map((g) => (
            <Goal
              key={g.id}
              g={g}
              onEdit={async (t) => (await edit(g.id, t)) && toast('ok', 'Objetivo actualizado.')}
              onDismiss={async () => (await dismiss(g.id)) && toast('info', 'Objetivo descartado.')}
            />
          ))}
        </ul>
      )}
      {data.goals.length < data.maxActive && free.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            value={pick}
            onChange={(e) => setPick(e.target.value as GoalType)}
            aria-label="Agregar un objetivo"
            className="min-w-0 rounded-lg border border-line bg-bg px-2 py-1.5 text-sm"
            data-testid="goal-pick"
          >
            <option value="">Agregar un objetivo…</option>
            {free.map((c) => (
              <option key={c.type} value={c.type}>
                {GOAL_DEFS[c.type as GoalType].label(defaultTarget(c.type as GoalType))}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={!pick}
            onClick={async () => {
              if (pick && (await add(pick, defaultTarget(pick)))) {
                setPick('');
                toast('ok', 'Objetivo agregado. Podés cambiarle el número.');
              }
            }}
            className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:border-accent"
            data-testid="goal-add"
          >
            Agregar
          </button>
        </div>
      )}
      {data.lastWeek && (
        <div className="mt-4 border-t border-line pt-3" data-testid="goals-lastweek">
          <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-dim">
            Resumen de la semana pasada
          </h4>
          <ul className="flex flex-col gap-1 text-sm">
            {data.lastWeek.goals.map((g) => (
              <li key={g.id} className="flex gap-2">
                <span
                  className={
                    g.done ? 'text-ok' : g.status === 'pending' ? 'text-dim' : 'text-accent'
                  }
                  aria-hidden="true"
                >
                  {g.done ? '✓' : '•'}
                </span>
                <span>
                  {g.label}:{' '}
                  {g.current === null
                    ? 'sin datos'
                    : `${g.current.toLocaleString('es-MX')} ${g.unit}`}{' '}
                  {g.done
                    ? '· cumplido'
                    : g.status === 'pending'
                      ? '· pocas partidas'
                      : '· no llegaste'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

const DEFAULTS: Record<GoalType, number> = {
  cs_per_min: 7,
  deaths_per_game: 5,
  early_deaths: 1,
  gold_deaths: 1,
  build_adherence: 70,
  control_ward_rate: 70,
};
const defaultTarget = (t: GoalType) => DEFAULTS[t];
