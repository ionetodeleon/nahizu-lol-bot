import { useState } from 'react';
import {
  CALLOUT_SPELLS,
  normalizeItemId,
  spellFromName,
  type CalloutSpell,
  type EnemyThreat,
  type LivePlayer,
  type ThreatProfile,
} from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { GameImage } from '@/components/ui/GameImage';
import { mmss } from '@/lib/format';

/** Etiqueta de cada enemigo y su tono: rojo = amenaza, neutro = dato. */
const LABEL: Array<[EnemyThreat['labels'][number], string, 'bad' | 'ok' | 'neutral']> = [
  ['main_threat', 'Amenaza', 'bad'],
  ['assassin', 'Asesino', 'bad'],
  ['healer', 'Curación', 'bad'],
  ['cc', 'Control', 'bad'],
  ['shielder', 'Escudos', 'bad'],
  ['crit', 'Críticos', 'bad'],
  ['behind', 'Atrasado', 'ok'],
  ['tank', 'Tanque', 'neutral'],
  ['lane', 'Tu línea', 'neutral'],
];

export type TraitTone = 'bad' | 'ok' | 'neutral';
export interface Trait {
  text: string;
  tone: TraitTone;
}

/** Chips del equipo rival: rojo = amenaza, verde = ventaja para vos, neutro = dato ("62 % daño mágico", "2 tanques", "Poca curación"). */
export function teamTraits(t: ThreatProfile): Trait[] {
  const out: Trait[] = [];
  const { ad, ap, true: tr } = t.damage;
  const top = Math.max(ad, ap);
  if (top > 0)
    out.push({
      text: `${Math.round(top * 100)} % daño ${ap > ad ? 'mágico' : 'físico'}`,
      tone: top >= 0.6 ? 'bad' : 'neutral',
    });
  if (tr >= 0.15) out.push({ text: `${Math.round(tr * 100)} % daño verdadero`, tone: 'bad' });
  if (t.tanks.length > 0)
    out.push({
      text: `${t.tanks.length} ${t.tanks.length === 1 ? 'tanque' : 'tanques'}`,
      tone: t.tags.includes('tanky') ? 'bad' : 'neutral',
    });
  if (t.burstThreats.length > 0)
    out.push({
      text: `${t.burstThreats.length} ${t.burstThreats.length === 1 ? 'asesino' : 'asesinos'}`,
      tone: 'bad',
    });
  if (t.healing >= 2.5) out.push({ text: 'Mucha curación', tone: 'bad' });
  else if (t.healing < 1) out.push({ text: 'Poca curación', tone: 'ok' });
  if (t.hardCc >= 5) out.push({ text: 'Mucho control', tone: 'bad' });
  else if (t.hardCc < 2) out.push({ text: 'Poco control', tone: 'ok' });
  if (t.shields >= 4) out.push({ text: 'Muchos escudos', tone: 'bad' });
  if (t.critUsers.length >= 2)
    out.push({ text: `${t.critUsers.length} con críticos`, tone: 'bad' });
  return out;
}

const TONE: Record<TraitTone, string> = {
  bad: 'border-bad/40 bg-bad/10 text-bad',
  ok: 'border-ok/40 bg-ok/10 text-ok',
  neutral: 'border-line bg-raised text-dim',
};

export function TraitChips({ traits }: { traits: Trait[] }) {
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Rasgos del equipo rival" data-testid="traits">
      {traits.map((t) => (
        <li
          key={t.text}
          className={`rounded-full border px-3 py-0.5 text-sm font-medium ${TONE[t.tone]}`}
        >
          {t.text}
        </li>
      ))}
    </ul>
  );
}

/** Lo que el HUD necesita de los timers manuales (es `useCallouts`). */
export interface SpellTimerControls {
  /** Segundo de partida. */
  time: number;
  timers: ReadonlyArray<{ key: string; enemy: number; spell: CalloutSpell; endsAt: number }>;
  enemies: ReadonlyArray<{ name: string }>;
  start: (enemy: number, spell: CalloutSpell, at: number) => unknown;
  remove: (key: string) => void;
}

const CORRECT_AGO = [10, 20, 30] as const;

/**
 * Los 2 hechizos de un rival como íconos. Click = lo gastó AHORA (arranca la cuenta sobre el ícono y avisa cuando vuelve); con el timer en marcha,
 * otro click abre «corregir» (hace 10/20/30 s) o «borrar». Mismo cálculo que por voz (aceleración de Botas jonias, minuto de la partida).
 * 100 % manual: no se deduce nada de la pantalla.
 */
function SpellIcons({
  player,
  maps,
  ctl,
  compact,
}: {
  player: LivePlayer;
  maps: DdragonMaps;
  ctl: SpellTimerControls;
  compact: boolean;
}) {
  const [open, setOpen] = useState<CalloutSpell | null>(null);
  const idx = ctl.enemies.findIndex((e) => e.name === player.name);
  const size = compact ? 'size-7' : 'size-8';
  return (
    <div className="relative ml-auto flex shrink-0 gap-1" data-testid="enemy-spells">
      {player.spells.map((raw, n) => {
        const key = spellFromName(raw);
        const meta = key ? CALLOUT_SPELLS.find((c) => c.key === key) : undefined;
        const dd = meta ? [...maps.spells.values()].find((x) => x.id === meta.id) : undefined;
        const name = meta?.name ?? raw;
        if (!key || idx < 0)
          return (
            <GameImage
              key={n}
              src={dd?.icon}
              alt={name}
              className={`rounded border border-line ${size}`}
            />
          );
        const t = ctl.timers.find((x) => x.enemy === idx && x.spell === key);
        const left = t ? Math.ceil(t.endsAt - ctl.time) : null;
        const ready = t !== undefined && left !== null && left <= 0;
        return (
          <div key={n} className="relative">
            <button
              type="button"
              onClick={() =>
                t ? setOpen(open === key ? null : key) : ctl.start(idx, key, ctl.time)
              }
              className={`relative block overflow-hidden rounded border ${size} ${t ? (ready ? 'border-ok' : 'border-bad/70') : 'border-line hover:border-accent'}`}
              aria-label={
                t
                  ? `${name} de ${player.championName}: ${ready ? 'ya volvió' : `vuelve en ${mmss(left ?? 0)}`}. Tocá para corregir o borrar`
                  : `${player.championName} gastó ${name}: tocá para anotarlo ahora`
              }
              data-tip={
                t
                  ? `${name}: ${ready ? 'volvió' : `vuelve en ${mmss(left ?? 0)}`} · tocá para corregir o borrar`
                  : `${name}: tocá si lo gastó ahora`
              }
              data-testid="enemy-spell"
              data-spell={key}
              data-state={t ? (ready ? 'ready' : 'cooling') : 'idle'}
            >
              <GameImage
                src={dd?.icon}
                alt={name}
                className={`size-full object-cover ${t && !ready ? 'opacity-40 grayscale' : ''}`}
              />
              {t && (
                <span
                  className={`num absolute inset-0 grid place-items-center text-[11px] font-bold leading-none ${ready ? 'bg-ok/30 text-ok' : 'bg-bg/50 text-ink'}`}
                  data-testid="enemy-spell-clock"
                >
                  {ready ? '✓' : (left ?? 0) >= 60 ? mmss(left ?? 0) : left}
                </span>
              )}
            </button>
            {t && open === key && (
              <div
                className="absolute right-0 top-full z-30 mt-1 flex w-40 flex-col gap-1 rounded-lg border border-line bg-raised p-1.5 text-xs shadow-xl"
                role="menu"
                data-testid="enemy-spell-menu"
              >
                <span className="px-1 text-dim">Gastado hace…</span>
                <div className="flex gap-1">
                  {CORRECT_AGO.map((ago) => (
                    <button
                      key={ago}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        ctl.start(idx, key, Math.max(0, ctl.time - ago));
                        setOpen(null);
                      }}
                      className="num flex-1 rounded border border-line px-1 py-1 hover:border-accent"
                    >
                      {ago} s
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    ctl.remove(t.key);
                    setOpen(null);
                  }}
                  className="rounded border border-bad/50 px-2 py-1 text-bad hover:bg-bad/10"
                  data-testid="enemy-spell-remove"
                >
                  Borrar
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Versión mínima para el HUD Simple (que no muestra la fila de enemigos): una tira con cada rival y sus 2 hechizos, para anotarlos con un click.
 * Una sola línea, así entra en 1920×1080 sin scroll.
 */
export function EnemySpellStrip({
  enemies,
  maps,
  spellTimers,
  compact = false,
}: {
  enemies: LivePlayer[];
  maps: DdragonMaps;
  spellTimers: SpellTimerControls;
  compact?: boolean;
}) {
  return (
    <ul
      className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-5"
      aria-label="Hechizos de los rivales"
      data-testid="enemy-spell-strip"
    >
      {enemies.map((p) => {
        const champion = p.championId !== null ? maps.champions.get(p.championId) : undefined;
        return (
          <li
            key={p.name}
            className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-1.5 py-1"
          >
            {champion && (
              <GameImage
                src={champion.icon}
                alt={champion.name}
                className={`rounded border border-line ${compact ? 'size-6' : 'size-7'}`}
              />
            )}
            <span className="min-w-0 truncate text-xs font-semibold">
              {champion?.name ?? p.championName}
            </span>
            <SpellIcons player={p} maps={maps} ctl={spellTimers} compact />
          </li>
        );
      })}
    </ul>
  );
}

/** Equipo enemigo en una fila al pie: campeón, KDA, etiquetas e ítems. */
export function EnemyRow({
  enemies,
  threat,
  maps,
  compact = false,
  spellTimers,
}: {
  enemies: LivePlayer[];
  threat: ThreatProfile | null;
  maps: DdragonMaps;
  compact?: boolean;
  spellTimers?: SpellTimerControls;
}) {
  return (
    <section
      aria-label="Equipo enemigo"
      className={`flex flex-col ${compact ? 'gap-1.5' : 'gap-2'}`}
    >
      {threat && <TraitChips traits={teamTraits(threat)} />}
      <ul
        className="grid grid-cols-1 gap-3 min-[520px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
        data-testid="enemies"
      >
        {enemies.map((p) => {
          const champion = p.championId !== null ? maps.champions.get(p.championId) : undefined;
          const info = threat?.enemies.find((e) => e.name === p.name);
          const labels = LABEL.filter(([id]) => info?.labels.includes(id));
          const items = p.items.filter((i) => {
            const k = maps.items.get(normalizeItemId(i.id))?.kind;
            return k !== 'trinket' && k !== 'consumable';
          });
          return (
            <li
              key={p.name}
              className={`flex flex-col rounded-xl border bg-panel ${compact ? 'gap-1 p-2' : 'gap-1.5 p-2.5'} ${p.isDead ? 'opacity-50' : ''} ${info?.labels.includes('main_threat') ? 'border-bad/50' : 'border-line'}`}
            >
              <div className={`flex items-center gap-x-3 gap-y-1.5 ${compact ? '' : 'flex-wrap'}`}>
                {champion ? (
                  <GameImage
                    src={champion.icon}
                    alt={champion.name}
                    className={`rounded-lg border border-line ${compact ? 'size-9' : 'size-11'}`}
                  />
                ) : (
                  <div
                    className={`rounded-lg border border-dashed border-line ${compact ? 'size-9' : 'size-11'}`}
                    aria-hidden
                  />
                )}
                <div className={compact ? 'min-w-0' : ''}>
                  <div className="break-words font-semibold">
                    {champion?.name ?? p.championName}
                  </div>
                  <div className="num text-sm text-dim" title={info?.summary}>
                    {p.kills}/{p.deaths}/{p.assists}
                  </div>
                </div>
                {spellTimers && (
                  <SpellIcons player={p} maps={maps} ctl={spellTimers} compact={compact} />
                )}
              </div>
              <div
                className={`flex gap-1 ${compact ? 'flex-nowrap overflow-hidden' : 'min-h-5 flex-wrap'}`}
              >
                {labels.map(([id, text, tone]) => (
                  <span
                    key={id}
                    className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${TONE[tone]}`}
                  >
                    {text}
                  </span>
                ))}
              </div>
              <div className="flex gap-1">
                {items.map((i) => {
                  const it = maps.items.get(normalizeItemId(i.id));
                  return it ? (
                    <GameImage
                      key={`${i.slot}-${i.id}`}
                      src={it.icon}
                      alt={it.name}
                      title={it.name}
                      className={`rounded border border-line ${compact ? 'size-5' : 'size-8'}`}
                    />
                  ) : (
                    <span
                      key={`${i.slot}-${i.id}`}
                      className="grid size-8 place-items-center rounded border border-dashed border-line text-xs text-dim"
                      title={`ítem desconocido (${i.id})`}
                      aria-label={`ítem desconocido (${i.id})`}
                    >
                      ?
                    </span>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Tu equipo en una fila (solo pantallas grandes): campeón, nivel, KDA e ítems. Vos con borde dorado. */
export function AllyRow({ allies, maps }: { allies: LivePlayer[]; maps: DdragonMaps }) {
  return (
    <section aria-label="Tu equipo" data-testid="allies">
      <ul className="grid grid-cols-5 gap-3">
        {allies.map((p) => {
          const champion = p.championId !== null ? maps.champions.get(p.championId) : undefined;
          const items = p.items.filter((i) => {
            const k = maps.items.get(normalizeItemId(i.id))?.kind;
            return k !== 'trinket' && k !== 'consumable';
          });
          return (
            <li
              key={p.name}
              className={`flex items-center gap-2 rounded-xl border bg-panel p-2 ${p.isDead ? 'opacity-50' : ''} ${p.isActive ? 'border-accent/70' : 'border-line border-l-2 border-l-ally/70'}`}
              data-testid="ally"
            >
              {champion && (
                <GameImage
                  src={champion.icon}
                  alt={champion.name}
                  className="size-9 shrink-0 rounded-lg border border-line"
                />
              )}
              <div className="min-w-0 flex-1 leading-tight">
                <div className="text-sm font-semibold">{champion?.name ?? p.championName}</div>
                <div className="num text-xs text-dim">
                  nv. {p.level} · {p.kills}/{p.deaths}/{p.assists}
                </div>
              </div>
              <div className="flex shrink-0 gap-0.5">
                {items.slice(0, 3).map((i) => {
                  const it = maps.items.get(normalizeItemId(i.id));
                  return it ? (
                    <GameImage
                      key={`${i.slot}-${i.id}`}
                      src={it.icon}
                      alt={it.name}
                      title={it.name}
                      className="size-5 rounded border border-line"
                    />
                  ) : null;
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
