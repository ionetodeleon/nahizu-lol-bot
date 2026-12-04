import { RecalcButton } from '@/components/ui/RecalcButton';
import { MetaProfileSwitch } from './MetaProfileSwitch';
import {
  patchLabel,
  type ItemRecommendation,
  type LiveSnapshot,
  type Notice,
} from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { itemName, num, pct, dec } from '@/lib/format';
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
    const where = [rec.meta?.profileLabel, rec.meta?.patch].filter(Boolean).join(' · ');
    return `· meta${where ? ` ${where}` : ''}${n !== undefined ? ` · n=${num(n)}` : ''}`;
  }
  const p = rec.metaProgress;
  const have = p
    ? ` · la meta tiene ${count(p.games, 'partida', 'partidas', num(p.games))} de ${num(p.minSample)}`
    : '';
  return `· plantilla${rec.archetype ? ` (${rec.archetype})` : ''}${have}`;
}

function SampleChip({ sample }: { sample: ItemRecommendation['sample'] }) {
  if (!sample) return null;
  return (
    <div className="num flex items-center gap-2 text-sm text-dim" data-testid="sample">
      <span>n={num(sample.games)}</span>
      {sample.winrate !== null && <span>· {pct(sample.winrate)} de victorias</span>}
      {sample.preliminary && (
        <span
          className="rounded bg-accent/15 px-1.5 py-0.5 text-xs font-semibold text-accent"
          title={`Menos de ${count(sample.minSample, 'partida', 'partidas', num(sample.minSample))}: puede cambiar con más datos`}
          data-testid="preliminary"
        >
          dato preliminar
        </span>
      )}
    </div>
  );
}

/** Los pasos del core de la meta, cada uno con su `n` (el segundo y el tercero suelen tener menos partidas). */
function CoreSteps({ rec, maps }: { rec: ItemRecommendation; maps: DdragonMaps }) {
  if (!rec.coreSteps || rec.coreSteps.length === 0) return null;
  return (
    <ol className="num flex flex-wrap gap-x-5 gap-y-1 text-sm text-dim" data-testid="core-steps">
      {rec.coreSteps.map((s, i) => (
        <li key={s.itemId} className={rec.coreIndex === i + 1 ? 'font-semibold text-ink' : ''}>
          {i + 1}. {itemName(maps, s.itemId)} · n={num(s.games)}
          {s.preliminary && <span className="ml-1 text-accent">(preliminar)</span>}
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
function CompleteHero({
  rec,
  snapshot,
  maps,
  compact,
}: {
  rec: ItemRecommendation;
  snapshot: LiveSnapshot;
  maps: DdragonMaps;
  compact: boolean;
}) {
  const swap = rec.swap;
  const sell = swap ? maps.items.get(swap.sellId) : undefined;
  const buy = swap ? maps.items.get(swap.buyId) : undefined;
  const gold = snapshot.activePlayer.currentGold;
  return (
    <section
      className={`flex h-full flex-col justify-between rounded-2xl border border-accent/50 bg-panel p-4 ${compact ? 'gap-2' : 'gap-3 sm:p-6'}`}
      data-compact={compact || undefined}
      data-testid="build-complete"
      aria-label="Build completa"
    >
      <div className="flex flex-col gap-1">
        <div className="truncate text-sm font-semibold uppercase tracking-[0.14em] text-accent">
          Tu build está completa
        </div>
        {!swap && (
          <div
            className={`font-bold leading-[1.05] tracking-tight ${compact ? 'text-3xl' : 'text-4xl sm:text-5xl'}`}
            data-testid="build-complete-ok"
          >
            Build completa ✓
          </div>
        )}
      </div>
      {swap ? (
        <div className="flex flex-col gap-2" data-testid="swap">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            {sell && (
              <GameImage
                src={sell.icon}
                alt={sell.name}
                className={`rounded-2xl border border-line ${compact ? 'size-14' : 'size-16'}`}
              />
            )}
            <span className="text-2xl text-dim" aria-hidden>
              →
            </span>
            {buy && (
              <GameImage
                src={buy.icon}
                alt={buy.name}
                className={`rounded-2xl border-2 border-accent/60 ${compact ? 'size-14' : 'size-16'}`}
              />
            )}
            <div
              className={`min-w-0 font-bold leading-tight ${compact ? 'text-xl' : 'text-2xl sm:text-3xl'}`}
              data-testid="swap-title"
            >
              Vendé {itemName(maps, swap.sellId)} → comprá {itemName(maps, swap.buyId)}
            </div>
          </div>
          <p className="text-base text-dim" data-testid="swap-reason">
            {swap.reason.charAt(0).toUpperCase() + swap.reason.slice(1)}.
          </p>
          <div className="num flex flex-wrap items-baseline justify-between gap-x-4 text-lg">
            <span>
              <span className="font-bold">{num(gold)}</span>
              <span className="text-dim">
                {' '}
                de oro + {num(swap.refund)} por la venta · cuesta {num(swap.cost)}
              </span>
            </span>
            <span
              className={swap.goldMissing > 0 ? 'text-dim' : 'font-semibold text-accent'}
              data-testid="swap-gold"
            >
              {swap.goldMissing > 0 ? `te faltan ${num(swap.goldMissing)}` : 'ya te alcanza'}
            </span>
          </div>
        </div>
      ) : (
        <p className="text-base text-dim" data-testid="swap-none">
          No hay un cambio que valga la pena contra el equipo rival: seguí con esta build.
        </p>
      )}
      {!swap && rec.spare && rec.spare.itemIds.length > 0 && (
        <p className="rounded-xl bg-accent/10 px-4 py-2 text-base" data-testid="spare">
          Te sobran {num(Math.round(rec.spare.gold))} de oro:{' '}
          {rec.spare.itemIds.map((id) => itemName(maps, id)).join(' o ')}.
        </p>
      )}
    </section>
  );
}

/** El protagonista: ícono grande, nombre, barra de oro y "Comprá ahora" con lo que sobra. */
export function NextItemHero({
  rec,
  snapshot,
  maps,
  onRecalculate,
  compact = false,
}: {
  rec: ItemRecommendation;
  snapshot: LiveSnapshot;
  maps: DdragonMaps;
  /** Solo si hay IA configurada. */
  onRecalculate?: (() => void) | undefined;
  /** Ventana chica (1366×768, 1280×720…): ícono y textos más chicos. */
  compact?: boolean;
}) {
  if (rec.complete)
    return <CompleteHero rec={rec} snapshot={snapshot} maps={maps} compact={compact} />;
  const item = maps.items.get(rec.nextItemId);
  const gold = snapshot.activePlayer.currentGold;
  const have = Math.max(0, rec.completionCost - rec.goldMissing);
  const pct = rec.completionCost > 0 ? Math.min(100, (have / rec.completionCost) * 100) : 100;
  const buyNow = [...rec.buyNowIds, ...(rec.buyExtraIds ?? [])].map((id) => ({
    id,
    item: maps.items.get(id),
  }));
  // El server ya descuenta las recetas (una suma de precios acá se pasaría); sin ese dato (versión vieja), se estima.
  const leftover =
    rec.leftover ?? Math.max(0, gold - buyNow.reduce((a, b) => a + (b.item?.goldTotal ?? 0), 0));
  const starting = rec.stage === 'starting' && (rec.startingIds?.length ?? 0) > 0;

  return (
    <section
      className={`flex h-full flex-col justify-between rounded-2xl border border-accent/50 bg-panel p-4 shadow-[0_0_0_1px_rgba(240,178,50,0.06)] ${compact ? 'gap-2 sm:p-4' : 'gap-3 sm:p-6'}`}
      data-compact={compact || undefined}
      aria-label="Próximo ítem"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div
            className="truncate text-sm font-semibold uppercase tracking-[0.14em] text-accent"
            data-testid="stage-label"
          >
            {stageLabel(rec)}
            {coreSourceText(rec) && (
              <span
                className="ml-2 font-normal normal-case tracking-normal text-dim"
                data-testid="core-source"
                title={coreSourceText(rec) ?? ''}
              >
                {coreSourceText(rec)}
              </span>
            )}
          </div>
          <SampleChip sample={rec.sample} />
        </div>
        <div className="flex items-center gap-3 text-sm text-dim">
          <span data-testid="source-badge">
            {rec.source === 'llm' ? 'Elegido por la IA' : 'Según el motor'}
          </span>
          {onRecalculate && <RecalcButton onClick={onRecalculate} watch={rec} />}
        </div>
      </div>

      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:gap-6">
        {starting ? (
          <div className="flex gap-3">
            {(rec.startingIds ?? []).map((id) => {
              const it = maps.items.get(id);
              return it ? (
                <GameImage
                  key={id}
                  src={it.icon}
                  alt={it.name}
                  className={`rounded-2xl border border-line ${compact ? 'size-16' : 'size-20 sm:size-24'}`}
                />
              ) : (
                <div
                  key={id}
                  className={`rounded-2xl border border-dashed border-line ${compact ? 'size-16' : 'size-20 sm:size-24'}`}
                  aria-hidden
                />
              );
            })}
          </div>
        ) : item ? (
          <GameImage
            src={item.icon}
            alt={item.name}
            className={`rounded-2xl border-2 border-accent/60 ${compact ? 'size-20' : 'size-24 sm:size-32'}`}
          />
        ) : (
          <div
            className={`rounded-2xl border border-dashed border-line ${compact ? 'size-20' : 'size-24 sm:size-32'}`}
            aria-hidden
          />
        )}
        <div className="min-w-0">
          <div
            className={`font-bold leading-[1.05] tracking-tight ${compact ? 'text-3xl' : 'text-4xl sm:text-5xl'}`}
            data-testid="next-item-name"
          >
            {starting
              ? (rec.startingIds ?? []).map((id) => itemName(maps, id)).join(' + ')
              : itemName(maps, rec.nextItemId)}
          </div>
          <p
            className={`mt-1 line-clamp-2 max-w-3xl leading-snug text-dim ${compact ? 'line-clamp-1 text-sm' : 'text-base sm:text-lg'}`}
            title={rec.reason}
          >
            {rec.reason}
          </p>
        </div>
      </div>

      <div>
        <div
          className={`num flex flex-wrap items-baseline justify-between gap-x-4 ${compact ? 'text-lg' : 'text-lg sm:text-2xl'}`}
        >
          <span>
            <span className="font-bold">{num(Math.min(gold, rec.completionCost))}</span>
            <span className="text-dim"> / {num(rec.completionCost)} de oro</span>
          </span>
          <span className={rec.goldMissing > 0 ? 'text-dim' : 'font-semibold text-accent'}>
            {rec.goldMissing > 0 ? `te faltan ${num(rec.goldMissing)}` : 'ya te alcanza'}
          </span>
        </div>
        <div
          className="mt-1.5 h-3 overflow-hidden rounded-full bg-line"
          role="progressbar"
          aria-valuenow={Math.round(pct)}
          aria-valuemin={0}
          aria-valuemax={100}
        >
          <div
            className="h-full rounded-full bg-accent transition-[width] duration-500"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {buyNow.length > 0 ? (
        <div
          className={`flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl bg-accent/10 px-4 ${compact ? 'py-1' : 'py-2'}`}
          data-testid="buy-now"
        >
          <span className={`font-semibold text-accent ${compact ? 'text-base' : 'text-lg'}`}>
            Comprá ahora
          </span>
          <span className="flex flex-wrap items-center gap-3">
            {buyNow.map((b, i) => (
              <span key={`${b.id}-${i}`} className="flex items-center gap-2 text-lg">
                {b.item && (
                  <GameImage
                    src={b.item.icon}
                    alt={itemName(maps, b.id)}
                    className="size-8 rounded border border-line"
                  />
                )}
                {itemName(maps, b.id)}
                {i < buyNow.length - 1 && <span className="text-dim">+</span>}
              </span>
            ))}
          </span>
          <span className="num ml-auto text-base text-dim" data-testid="leftover">
            te sobran {num(leftover)}
          </span>
        </div>
      ) : (
        <div className="rounded-xl bg-raised px-5 py-3.5 text-lg text-dim">
          Todavía no te alcanza para nada de esta build.
        </div>
      )}

      {rec.skill && (
        <p
          className={`swap-in flex items-center gap-3 rounded-xl border border-accent/60 bg-accent/10 px-3 font-semibold ${compact ? 'py-1 text-base' : 'py-1.5 text-lg'}`}
          data-testid="skill-hint"
          role="status"
        >
          <span
            className={`grid place-items-center rounded-lg bg-accent font-black text-bg ${compact ? 'size-8 text-xl' : 'size-9 text-2xl'}`}
            aria-hidden="true"
          >
            {rec.skill.skill}
          </span>
          <span>
            Subí la {rec.skill.skill}
            {rec.skill.unspent > 1 && (
              <span className="ml-2 text-base font-normal text-dim">
                ({count(rec.skill.unspent, 'punto', 'puntos')} sin gastar)
              </span>
            )}
            <span className={`truncate text-sm font-normal text-dim ${compact ? 'ml-3' : 'block'}`}>
              {rec.skill.reason}
            </span>
          </span>
        </p>
      )}
    </section>
  );
}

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
