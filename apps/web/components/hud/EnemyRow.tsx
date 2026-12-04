import {
  normalizeItemId,
  type EnemyThreat,
  type LivePlayer,
  type ThreatProfile,
} from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { GameImage } from '@/components/ui/GameImage';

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

/** Equipo enemigo en una fila al pie: campeón, KDA, etiquetas e ítems. */
export function EnemyRow({
  enemies,
  threat,
  maps,
  compact = false,
}: {
  enemies: LivePlayer[];
  threat: ThreatProfile | null;
  maps: DdragonMaps;
  compact?: boolean;
}) {
  return (
    <section
      aria-label="Equipo enemigo"
      className={`flex flex-col ${compact ? 'gap-1.5' : 'gap-2'}`}
    >
      {threat && <TraitChips traits={teamTraits(threat)} />}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" data-testid="enemies">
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
              <div className="flex items-center gap-3">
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
                <div className="min-w-0">
                  <div className="break-words font-semibold">
                    {champion?.name ?? p.championName}
                  </div>
                  <div className="num text-sm text-dim" title={info?.summary}>
                    {p.kills}/{p.deaths}/{p.assists}
                  </div>
                </div>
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
