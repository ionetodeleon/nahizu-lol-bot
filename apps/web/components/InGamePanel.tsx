import {
  gameModeLabel,
  normalizeItemId,
  supportsRecommendations,
  unsupportedReason,
  type DiffEvent,
  type HistoryEntry,
  type ItemRecommendation,
  type LiveSnapshot,
  type ThreatProfile,
} from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import type { LoggedEvent } from '@/lib/useServerState';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Nombre del ítem; si Data Dragon no lo conoce, "ítem desconocido (id)": nunca el número pelado. */
export const itemName = (maps: DdragonMaps, id: number): string =>
  maps.items.get(normalizeItemId(id))?.name ?? `ítem desconocido (${id})`;

function describe(e: DiffEvent, maps: DdragonMaps): string {
  const item = (id: number) => itemName(maps, id);
  switch (e.type) {
    case 'enemy_item_bought':
      return `${e.championName} compró ${item(e.itemId)}`;
    case 'enemy_item_sold':
      return `${e.championName} vendió ${item(e.itemId)}`;
    case 'own_item_bought':
      return `Compraste ${item(e.itemId)}`;
    case 'own_item_sold':
      return `Vendiste ${item(e.itemId)}`;
    case 'own_item_upgraded':
      return `Tu ${item(e.fromId)} se mejoró a ${item(e.toId)}`;
    case 'enemy_item_upgraded':
      return `${e.championName} mejoró ${item(e.fromId)} → ${item(e.toId)}`;
    case 'level_up':
      return e.level - e.from > 1
        ? `Subiste del nivel ${e.from} al ${e.level}`
        : `Subiste al nivel ${e.level}`;
    case 'player_died':
      return 'Moriste';
    case 'player_respawned':
      return 'Reapareciste';
    case 'back_at_base':
      return `En base (${e.reason === 'respawn' ? 'reapareciste' : 'compraste'}) con ${Math.round(e.gold)} de oro`;
  }
}

/** De dónde salen los datos de la recomendación: meta del parche, parche anterior (aviso) o solo heurística (con el avance "12/30"). */
function MetaLine({
  meta,
  progress,
}: {
  meta: ItemRecommendation['meta'];
  progress: ItemRecommendation['metaProgress'];
}) {
  const avance = progress ? `${num(progress.games)}/${num(progress.minSample)}` : null;
  if (!meta)
    return (
      <p className="mt-3 text-sm text-dim" data-testid="meta-line">
        {progress
          ? `Meta: ${avance} partidas del parche ${progress.patch} (hacen falta ${num(progress.minSample)}). Mientras tanto, según la composición enemiga.`
          : 'Sin datos de meta para este campeón: recomendación según la composición enemiga.'}
      </p>
    );
  if (meta.fallback)
    return (
      <p className="mt-3 text-sm text-accent" data-testid="meta-line">
        ⚠ Todavía hay pocos datos del parche {meta.currentPatch} (
        {avance ?? `${meta.currentGames} partidas`}): uso el {meta.patch} ({num(meta.games)}{' '}
        partidas).
      </p>
    );
  return (
    <p className="mt-3 text-sm text-dim" data-testid="meta-line">
      Datos del parche {meta.patch} · {num(meta.games)} partidas de alto elo
    </p>
  );
}

const num = (n: number) => Math.round(n).toLocaleString('es-MX');

/** Muestra de la meta detrás del paso: la `n` y, si es menor que la mínima, "dato preliminar". */
function SampleChip({ sample }: { sample: ItemRecommendation['sample'] }) {
  if (!sample) return null;
  return (
    <div className="mt-1 flex items-center gap-2 text-xs text-dim" data-testid="sample">
      <span>n={num(sample.games)}</span>
      {sample.winrate !== null && <span>{Math.round(sample.winrate * 100)}% de victorias</span>}
      {sample.preliminary && (
        <span
          className="rounded bg-accent/15 px-1.5 py-0.5 font-semibold text-accent"
          title={`Menos de ${num(sample.minSample)} partidas: puede cambiar con más datos`}
          data-testid="preliminary"
        >
          dato preliminar
        </span>
      )}
    </div>
  );
}

/** Los tres pasos del core de la meta, cada uno con su `n` (el segundo y el tercero suelen tener menos partidas). */
function CoreSteps({ rec, maps }: { rec: ItemRecommendation; maps: DdragonMaps }) {
  if (!rec.coreSteps || rec.coreSteps.length === 0) return null;
  return (
    <ol className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-dim" data-testid="core-steps">
      {rec.coreSteps.map((s, i) => (
        <li key={s.itemId} className={rec.coreIndex === i + 1 ? 'text-ink' : ''}>
          {i + 1}. {itemName(maps, s.itemId)} · n={num(s.games)}
          {s.preliminary && <span className="ml-1 text-accent">(preliminar)</span>}
        </li>
      ))}
    </ol>
  );
}

const ORDINAL_F = ['', 'Primer', 'Segundo', 'Tercer'];
/** Etapa de la build en la que estás: iniciales → core → botas → situacionales. */
function stageLabel(rec: ItemRecommendation): string {
  switch (rec.stage) {
    case 'starting':
      return 'Ítems iniciales';
    case 'core': {
      const n = rec.coreIndex ?? 1;
      return `${ORDINAL_F[Math.min(n, 3)]} ítem core · ${rec.coreSource === 'meta' ? 'de la meta' : 'de la plantilla'}`;
    }
    case 'boots':
      return 'Botas';
    default:
      return 'Situacional · según el equipo enemigo';
  }
}

function NextItemCard({
  rec,
  snapshot,
  maps,
  onRecalculate,
}: {
  rec: ItemRecommendation;
  snapshot: LiveSnapshot;
  maps: DdragonMaps;
  /** Solo si hay IA configurada. */
  onRecalculate?: (() => void) | undefined;
}) {
  const item = maps.items.get(rec.nextItemId);
  const gold = snapshot.activePlayer.currentGold;
  const have = Math.max(0, rec.completionCost - rec.goldMissing);
  const pct = rec.completionCost > 0 ? Math.min(100, (have / rec.completionCost) * 100) : 100;
  const buyNow = rec.buyNowIds.map((id) => itemName(maps, id));
  return (
    <section
      className="rounded-2xl border-2 border-accent/60 bg-panel p-6"
      aria-label="Próximo ítem"
    >
      <div className="flex items-center justify-between">
        <div>
          <div
            className="text-sm font-semibold uppercase tracking-wide text-accent"
            data-testid="stage-label"
          >
            {stageLabel(rec)}
          </div>
          <SampleChip sample={rec.sample} />
        </div>
        <div className="flex items-center gap-3 text-sm text-dim">
          <span data-testid="source-badge">
            {rec.source === 'llm' ? 'Elegido por la IA' : 'Según el motor'}
          </span>
          {onRecalculate && (
            <button
              type="button"
              onClick={onRecalculate}
              className="rounded-lg border border-line px-3 py-1 text-ink hover:border-accent"
            >
              Recalcular
            </button>
          )}
        </div>
      </div>
      {rec.exception && (
        <p
          className="mt-2 rounded-lg border border-accent/60 bg-accent/10 px-3 py-2 text-base"
          data-testid="exception-note"
        >
          {rec.exception}
        </p>
      )}
      {rec.note && (
        <p className="mt-2 rounded-lg bg-line/60 px-3 py-2 text-base" data-testid="deviation-note">
          {rec.note}
        </p>
      )}
      <div className="mt-3 flex items-center gap-5">
        {item ? (
          <img src={item.icon} alt={item.name} className="size-24 rounded-xl border border-line" />
        ) : (
          <div className="size-24 rounded-xl border border-dashed border-line" aria-hidden />
        )}
        <div>
          <div className="text-4xl font-bold">
            {rec.stage === 'starting' && (rec.startingIds?.length ?? 0) > 0
              ? (rec.startingIds ?? []).map((id) => itemName(maps, id)).join(' + ')
              : itemName(maps, rec.nextItemId)}
          </div>
          <div className="mt-1 text-lg text-dim">{rec.reason}</div>
        </div>
      </div>
      <div className="mt-5">
        <div className="flex justify-between text-lg">
          <span>
            {num(Math.min(gold, rec.completionCost))} / {num(rec.completionCost)} de oro
          </span>
          <span className="text-dim">
            {rec.goldMissing > 0 ? `te faltan ${num(rec.goldMissing)}` : 'ya te alcanza'}
          </span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-line">
          <div className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} />
        </div>
      </div>
      {buyNow.length > 0 ? (
        <div className="mt-4 rounded-xl bg-accent/10 px-4 py-3 text-lg text-accent">
          Comprá ahora: {buyNow.join(' + ')}
        </div>
      ) : (
        <div className="mt-4 text-dim">Todavía no te alcanza para nada de esta build.</div>
      )}
      {rec.boots && (
        <p className="mt-4 text-base text-dim" data-testid="boots-hint">
          <span className="font-semibold text-accent">Te faltan botas:</span>{' '}
          {itemName(maps, rec.boots.itemId)}
          {rec.boots.affordable
            ? ' (ya te alcanza)'
            : ` · te faltan ${num(rec.boots.goldMissing)} de oro`}
        </p>
      )}
      <CoreSteps rec={rec} maps={maps} />
      <MetaLine meta={rec.meta} progress={rec.metaProgress} />
    </section>
  );
}

const TAG_LABEL: Record<string, string> = {
  ad_heavy: 'Daño físico',
  ap_heavy: 'Daño mágico',
  mixed_damage: 'Daño mixto',
  heavy_healing: 'Mucha curación',
  heavy_shields: 'Muchos escudos',
  heavy_cc: 'Mucho control',
  tanky: 'Equipo tanque',
  burst_assassins: 'Asesinos',
  crit_heavy: 'Críticos',
};

export function InGamePanel({
  snapshot,
  events,
  maps,
  recommendation,
  threat,
  history,
  onRecalculate,
}: {
  snapshot: LiveSnapshot | null;
  events: LoggedEvent[];
  maps: DdragonMaps;
  recommendation: ItemRecommendation | null;
  threat: ThreatProfile | null;
  history: HistoryEntry[];
  onRecalculate?: (() => void) | undefined;
}) {
  if (!snapshot) return <p className="text-lg text-dim">Cargando datos de la partida…</p>;
  const supported = supportsRecommendations(snapshot.gameMode, snapshot.mapNumber);
  const me = snapshot.players.find((p) => p.isActive);
  const enemies = snapshot.players.filter((p) => me && p.team !== me.team);
  return (
    <div className="grid grid-cols-[1fr_20rem] gap-8">
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-baseline gap-x-8 gap-y-2">
          <span className="text-5xl font-bold tabular-nums">{mmss(snapshot.gameTime)}</span>
          <span className="text-2xl text-accent tabular-nums">
            {num(snapshot.activePlayer.currentGold)} de oro
          </span>
          <span className="text-xl text-dim">Nivel {snapshot.activePlayer.level}</span>
          <span
            className="rounded-full border border-line px-3 py-1 text-sm text-dim"
            data-testid="game-mode"
          >
            {gameModeLabel(snapshot.gameMode)}
          </span>
        </div>
        {!supported ? (
          <p className="max-w-2xl text-xl text-dim" data-testid="unsupported">
            {unsupportedReason(snapshot.gameMode)}
          </p>
        ) : (
          <>
            {recommendation ? (
              <NextItemCard
                rec={recommendation}
                snapshot={snapshot}
                maps={maps}
                onRecalculate={onRecalculate}
              />
            ) : (
              <p className="text-lg text-dim">Calculando la recomendación…</p>
            )}
            {threat && threat.tags.length > 0 && (
              <ul className="flex flex-wrap gap-2" aria-label="Rasgos del equipo rival">
                {threat.tags.map((t) => (
                  <li key={t} className="rounded-full bg-panel px-3 py-1 text-sm text-dim">
                    {TAG_LABEL[t] ?? t}
                  </li>
                ))}
              </ul>
            )}
            <ul className="flex flex-col gap-2" aria-label="Equipo enemigo">
              {enemies.map((p) => (
                <li
                  key={p.name}
                  className="flex items-center gap-4 rounded-xl border border-line bg-panel px-4 py-2"
                >
                  <span className="w-32 font-semibold">{p.championName}</span>
                  <span className="w-20 text-dim tabular-nums">
                    {p.kills}/{p.deaths}/{p.assists}
                  </span>
                  <span className="flex gap-1">
                    {p.items
                      .filter((i) => {
                        const kind = maps.items.get(normalizeItemId(i.id))?.kind;
                        return kind !== 'trinket' && kind !== 'consumable';
                      })
                      .map((i) => {
                        const it = maps.items.get(normalizeItemId(i.id));
                        return it ? (
                          <img
                            key={`${i.slot}-${i.id}`}
                            src={it.icon}
                            alt={it.name}
                            title={it.name}
                            className="size-10 rounded border border-line"
                          />
                        ) : (
                          <span
                            key={`${i.slot}-${i.id}`}
                            className="grid size-10 place-items-center rounded border border-dashed border-line text-sm text-dim"
                            title={`ítem desconocido (${i.id})`}
                            aria-label={`ítem desconocido (${i.id})`}
                          >
                            ?
                          </span>
                        );
                      })}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <aside aria-label="Eventos" className="flex flex-col gap-6">
        {history.length > 0 && (
          <section aria-label="Historial de recomendaciones" data-testid="history">
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-dim">
              Cambios de recomendación
            </h3>
            <ul className="flex flex-col gap-1 text-sm">
              {history.slice(0, 6).map((h, i) => (
                <li key={`${h.at}-${i}`}>
                  <span className="text-dim tabular-nums">min {Math.floor(h.at / 60)}</span> cambió
                  a <span className="font-semibold">{itemName(maps, h.toId)}</span> porque{' '}
                  {h.because}
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-dim">
            Últimos eventos
          </h3>
          <ul className="flex flex-col gap-1 text-sm">
            {events.slice(0, 14).map((e) => (
              <li key={e.seq}>
                <span className="text-dim tabular-nums">{mmss(e.at)}</span> {describe(e, maps)}
              </li>
            ))}
            {events.length === 0 && <li className="text-dim">Sin cambios todavía.</li>}
          </ul>
        </section>
      </aside>
    </div>
  );
}
