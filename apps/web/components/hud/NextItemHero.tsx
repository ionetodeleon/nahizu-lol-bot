import { itemStatsText } from './itemStats';
import { MetaProfileSwitch } from './MetaProfileSwitch';
import { patchLabel, type ItemRecommendation, type Notice } from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { itemName, num, dec } from '@/lib/format';
import { GameImage } from '@/components/ui/GameImage';
import { count, plural } from '@lolcoach/shared';

const ORDINAL_F = ['', 'Primer', 'Segundo', 'Tercer'];

/** Etapa de la build en la que estás: iniciales → core → botas → situacionales. */
export function stageLabel(rec: ItemRecommendation): string {
  switch (rec.stage) {
    case 'starting':
      return 'Ítems iniciales';
    case 'core': {
      const n = rec.coreIndex ?? 1;
      return `${ORDINAL_F[Math.min(n, 3)]} ítem core`;
    }
    case 'boots':
      return 'Botas';
    default:
      return rec.slot
        ? `Ranura ${rec.slot} · opciones de la meta, ordenadas por el equipo enemigo`
        : 'Situacional · según el equipo enemigo';
  }
}

/** Muestra de la meta detrás del paso: la `n` y, si es menor que la mínima, "dato preliminar". */
/** Fuente del core siempre a la vista: de la meta (perfil, parche y n del primer paso) o de la plantilla (y cuánto le falta a la meta). */
export function coreSourceText(rec: ItemRecommendation): string | null {
  if (rec.stage !== 'core') return null;
  if (rec.coreSource === 'meta') {
    const n = rec.coreSteps?.[0]?.games ?? rec.meta?.games;
    const profile = rec.meta?.profile === 'high_elo' ? 'High elo' : 'Estándar';
    return `· meta ${profile}${rec.meta?.patch ? ` ${rec.meta.patch}` : ''}${n !== undefined ? ` · n=${num(n)}` : ''}`;
  }
  const p = rec.metaProgress;
  const have = p
    ? ` · la meta tiene ${count(p.games, 'partida', 'partidas', num(p.games))} de ${num(p.minSample)}`
    : '';
  return `· plantilla${rec.archetype ? ` (${rec.archetype})` : ''}${have}`;
}

/** Los pasos del core de la meta, cada uno con su `n` (el segundo y el tercero suelen tener menos partidas). */
function CoreSteps({ rec, maps }: { rec: ItemRecommendation; maps: DdragonMaps }) {
  if (!rec.coreSteps || rec.coreSteps.length === 0) return null;
  return (
    <ol className="num flex flex-wrap gap-x-5 gap-y-1 text-sm text-dim" data-testid="core-steps">
      {rec.coreSteps.map((s, i) => (
        <li key={s.itemId} className={rec.coreIndex === i + 1 ? 'font-semibold text-ink' : ''}>
          {i + 1}. {itemName(maps, s.itemId)} · {itemStatsText(rec, s.itemId)}
        </li>
      ))}
    </ol>
  );
}

/** Opciones de la ranura 4–6 que muestra la meta, cada una con su winrate y su n (como MetaSRC). */
function SlotOptions({ rec, maps }: { rec: ItemRecommendation; maps: DdragonMaps }) {
  if (!rec.slotOptions || rec.slotOptions.length === 0) return null;
  return (
    <ul
      className="num flex flex-wrap gap-2"
      data-testid="slot-options"
      aria-label={`Opciones de la ranura ${rec.slot}`}
    >
      {rec.slotOptions.slice(0, 6).map((o) => {
        const it = maps.items.get(o.itemId);
        const chosen = o.itemId === rec.nextItemId;
        return (
          <li
            key={o.itemId}
            className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm ${chosen ? 'border-accent/60 bg-accent/10 text-ink' : 'border-line text-dim'}`}
          >
            {it && (
              <GameImage src={it.icon} alt={itemName(maps, o.itemId)} className="size-6 rounded" />
            )}
            <span>{itemName(maps, o.itemId)}</span>
            <span className="font-semibold">{Math.round(o.winrate * 100)}%</span>
            <span className="text-xs">n={num(o.games)}</span>
            {!o.reliable && <span className="text-xs text-accent">prelim.</span>}
          </li>
        );
      })}
    </ul>
  );
}

function MetaLine({
  meta,
  progress,
  maps,
}: {
  meta: ItemRecommendation['meta'];
  progress: ItemRecommendation['metaProgress'];
  maps: DdragonMaps;
}) {
  const avance = progress ? `${num(progress.games)}/${num(progress.minSample)}` : null;
  if (!meta)
    return (
      <p className="text-sm text-dim" data-testid="meta-line">
        {progress
          ? `Meta: ${avance} ${plural(progress.games, 'partida', 'partidas')} del parche ${patchLabel(progress.patch)} (hacen falta ${num(progress.minSample)}). Mientras tanto, según la composición enemiga.`
          : 'Sin datos de meta para este campeón: recomendación según la composición enemiga.'}
      </p>
    );
  if (meta.fallback)
    return (
      <div className="flex flex-col gap-1" data-testid="meta-line">
        <p className="text-sm text-accent">
          ⚠ Pocos datos del parche {patchLabel(meta.currentPatch)} (
          {avance ?? `${count(meta.currentGames, 'partida', 'partidas')}`}): uso el{' '}
          {patchLabel(meta.patch)} ({count(meta.games, 'partida', 'partidas', num(meta.games))}).
        </p>
        <MetaProfileSwitch meta={meta} maps={maps} />
      </div>
    );
  return (
    <div className="flex flex-col gap-1" data-testid="meta-line">
      <p className="text-sm text-dim">Datos del parche {patchLabel(meta.patch)}</p>
      <MetaProfileSwitch meta={meta} maps={maps} />
    </div>
  );
}

/** Build completa: no hay «próximo ítem». Muestra «Tu build está completa» y, solo si mejora claramente, un intercambio con su motivo y el oro que falta. */
/** Los avisos de la recomendación como texto corto para el presupuesto de avisos (cada uno con su clave: no se repite lo mismo). */
export function heroNoticeLines(rec: ItemRecommendation, maps: DdragonMaps): Notice[] {
  const out: Notice[] = [];
  if (rec.exception) out.push({ kind: 'buy', key: `exc:${rec.exception}`, text: rec.exception });
  if (rec.note) out.push({ kind: 'buy', key: `note:${rec.note}`, text: rec.note });
  if (rec.sellId != null)
    out.push({
      kind: 'buy',
      key: `sell:${rec.sellId}`,
      text: `Inventario lleno: vendé ${itemName(maps, rec.sellId)} para hacer lugar.`,
    });
  if (rec.complete && rec.swap)
    out.push({
      kind: 'buy',
      key: `swap:${rec.swap.sellId}:${rec.swap.buyId}`,
      text: `Vendé ${itemName(maps, rec.swap.sellId)} → comprá ${itemName(maps, rec.swap.buyId)}: ${rec.swap.reason}.`,
    });
  if (rec.boots)
    out.push({
      kind: 'buy',
      key: `boots:${rec.boots.itemId}:${rec.boots.sellId ?? ''}`,
      text: `Te faltan botas: ${itemName(maps, rec.boots.itemId)}${rec.boots.sellId != null ? ` · vendé ${itemName(maps, rec.boots.sellId)} para hacer lugar` : ''}`,
    });
  if (rec.personal)
    out.push({ kind: 'buy', key: `pers:${rec.personal.text}`, text: rec.personal.text });
  if (rec.vision)
    out.push({
      kind: 'vision',
      key: `vis:${rec.vision.trinketId}`,
      text: `Nivel ${rec.vision.level}: cambiá el amuleto por ${itemName(maps, rec.vision.trinketId)} (gratis).`,
    });
  if (rec.ai && rec.ai.state !== 'used')
    out.push({ kind: 'ai', key: `ai:${rec.ai.state}`, text: rec.ai.message });
  return out;
}

/** Firma de los avisos temporales de la recomendación (cambia cuando aparece o cambia alguno). */
export function noticeSignature(rec: ItemRecommendation): string {
  return [
    rec.exception,
    rec.note,
    rec.vision?.trinketId,
    rec.sellId,
    rec.personal?.text,
    rec.boots?.itemId,
    rec.boots?.sellId,
    rec.swap ? `${rec.swap.sellId}>${rec.swap.buyId}` : '',
    rec.ai?.state,
  ]
    .map((x) => x ?? '')
    .join('|');
}

/** Avisos de la recomendación: se muestran como superposición un rato y quedan en la pestaña «Avisos»; no empujan el layout. */
export function HeroNotices({ rec, maps }: { rec: ItemRecommendation; maps: DdragonMaps }) {
  const any =
    rec.exception ||
    rec.note ||
    rec.ai ||
    rec.vision ||
    rec.sellId != null ||
    rec.personal ||
    rec.swap ||
    rec.boots;
  if (!any) return <p className="text-sm text-dim">Sin avisos por ahora.</p>;
  return (
    <div className="flex flex-col gap-2">
      {rec.exception && (
        <p
          className="rounded-lg border border-accent/50 bg-accent/10 px-4 py-2 text-base"
          data-testid="exception-note"
        >
          {rec.exception}
        </p>
      )}
      {rec.note && (
        <p className="rounded-lg bg-raised px-4 py-2 text-base" data-testid="deviation-note">
          {rec.note}
        </p>
      )}

      {rec.ai && (
        <p
          className={`text-sm ${rec.ai.state === 'used' ? 'text-accent' : rec.ai.state === 'failed' ? 'text-bad' : 'text-dim'}`}
          data-testid="ai-status"
          title={
            rec.ai.tokens
              ? `${rec.ai.tokens.prompt} tokens de entrada · ${rec.ai.tokens.completion} de salida`
              : undefined
          }
        >
          {rec.ai.state === 'used'
            ? `✦ Justificación de la IA${rec.ai.latencyMs !== undefined ? ` · ${dec(rec.ai.latencyMs / 1000)} s` : ''}`
            : rec.ai.message}
        </p>
      )}
      {rec.vision && (
        <p className="w-full text-base text-ok" data-testid="vision-trinket">
          <span className="mr-2 rounded-full border border-ok/50 bg-ok/10 px-2 py-0.5 text-xs font-semibold">
            Visión
          </span>
          Nivel {rec.vision.level}: cambiá el amuleto por {itemName(maps, rec.vision.trinketId)}{' '}
          (gratis).
        </p>
      )}
      {rec.complete && rec.swap && (
        <p className="w-full text-base text-accent" data-testid="swap-hint">
          Vendé {itemName(maps, rec.swap.sellId)} → comprá {itemName(maps, rec.swap.buyId)}:{' '}
          {rec.swap.reason}.
        </p>
      )}
      {rec.sellId != null && (
        <p className="w-full text-base text-accent" data-testid="sell-hint">
          Inventario lleno: vendé {itemName(maps, rec.sellId)} para hacer lugar.
        </p>
      )}
      {rec.personal && (
        <p className="text-base text-ok" data-testid="personal-item">
          <span className="mr-2 rounded-full border border-ok/50 bg-ok/10 px-2 py-0.5 text-xs font-semibold">
            Para vos
          </span>
          {rec.personal.text}
        </p>
      )}
      {rec.boots && (
        <p className="text-base text-dim" data-testid="boots-hint">
          <span className="font-semibold text-accent">Te faltan botas:</span>{' '}
          {itemName(maps, rec.boots.itemId)}
          {rec.boots.sellId != null
            ? ` · vendé ${itemName(maps, rec.boots.sellId)} para hacer lugar`
            : rec.boots.affordable
              ? ' (ya te alcanza)'
              : ` · te faltan ${num(rec.boots.goldMissing)} de oro`}
        </p>
      )}
    </div>
  );
}

/** Detalle de la build de la meta: pasos del core, opciones de la ranura y de dónde salen los datos. */
export function BuildDetails({ rec, maps }: { rec: ItemRecommendation; maps: DdragonMaps }) {
  return (
    <div className="flex flex-col gap-1.5">
      <CoreSteps rec={rec} maps={maps} />
      <SlotOptions rec={rec} maps={maps} />
      <MetaLine meta={rec.meta} progress={rec.metaProgress} maps={maps} />
    </div>
  );
}
