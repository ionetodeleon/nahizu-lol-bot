import { createHash } from 'node:crypto';
import {
  ItemChoice,
  allowedChoiceIds,
  normalizeItemId,
  reasonText,
  type BuildAdvice,
  type Champion,
  type ItemIndex,
  type LiveSnapshot,
  type ScoredItem,
} from '@lolcoach/shared';

export const SYSTEM_PROMPT = `Sos el asistente de ítems de Nahizu Sensei, una app para jugadores de League of Legends en LAS. Hablás en español latinoamericano.

Tu trabajo: elegir el PRÓXIMO ÍTEM entre las "candidatas" que te paso, que son las opciones válidas de la ETAPA actual de la build. No decidís la estructura de la build (iniciales → ítems core → botas → situacionales): el motor ya la fijó y vos elegís DENTRO de la etapa ("etapa").
Reglas no negociables:
- Elegí únicamente ids que estén en "candidatas". Nunca inventes ni propongas un ítem fuera de esa lista.
- Las candidatas ya están filtradas y puntuadas por un motor determinístico con datos reales de la partida. "puntaje" es su valoración (0 a 100) y "motivos" explican por qué.
- En las etapas de core el orden viene de la meta o de la plantilla del arquetipo: la composición enemiga NO cambia el core, solo los situacionales y las botas.
- "meta" (si existe) son estadísticas REALES del parche actual (winrate y partidas de jugadores de alto elo). Si la muestra es grande, dale mucho peso; no las contradigas sin una razón fuerte de la composición enemiga.
- No conocés el parche actual: no afirmes nada sobre ítems o campeones que no esté en los datos que te paso.
- Cada enemigo trae "forma" (su KDA, ítems completos y fuerza relativa al promedio de la partida): un asesino atrasado casi no es una amenaza y uno adelantado sí. No justifiques con un enemigo atrasado.
- Priorizá lo que contrarresta la amenaza enemiga más importante (daño físico/mágico, curación, control, asesinos con burst) sin descuidar lo que el campeón necesita para hacer daño.
- "reason": máximo 2 frases cortas en español, directo y sin relleno, usando los nombres de ítems EXACTAMENTE como aparecen en la lista. Citá el dato clave (por ejemplo, "el 62% del daño es mágico" o "Syndra va 7/1").
- "pathIds": el resto de la build en orden de compra (hasta 5 ids de las listas, sin repetir el próximo ítem).
- "confidence": entre 0 y 1; bajá si las candidatas están muy parejas o hay poca información.`;

interface CandidateView {
  id: number;
  nombre: string;
  puntaje: number;
  motivos: string[];
  meta: { winrate: number; partidas: number } | null;
}

const view = (c: ScoredItem, advice: BuildAdvice): CandidateView => {
  const meta = c.reasons.find((r) => r.code === 'meta');
  return {
    id: c.item.id,
    nombre: c.item.name,
    puntaje: c.score,
    motivos: c.reasons
      .filter((r) => r.code !== 'fit' && r.value !== 0)
      .map(
        (r) => `${reasonText(r, advice.threat) ?? r.code} (${r.value > 0 ? '+' : ''}${r.value})`,
      ),
    meta:
      meta?.detail !== undefined && meta.detail2 !== undefined
        ? { winrate: Math.round(meta.detail * 1000) / 1000, partidas: meta.detail2 }
        : null,
  };
};

export interface PromptInput {
  advice: BuildAdvice;
  snapshot: LiveSnapshot;
  items: ItemIndex;
  champions: ReadonlyMap<number, Champion>;
}

const nameOf = (items: ItemIndex, id: number) =>
  items.get(normalizeItemId(id))?.name ?? `ítem desconocido (${id})`;

/** Entrada compacta para el LLM: el estado de la partida y la lista de candidatas con sus estadísticas. */
export function buildUserPrompt({ advice, snapshot, items, champions }: PromptInput): string {
  const me = snapshot.players.find((p) => p.isActive);
  const champ = me?.championId != null ? champions.get(me.championId) : undefined;
  const t = advice.threat;
  const payload = {
    minuto: Math.floor(snapshot.gameTime / 60),
    campeon: {
      nombre: champ?.name ?? me?.championName ?? '?',
      nivel: snapshot.activePlayer.level,
      posicion: me?.position || 'desconocida',
      rol: advice.role,
    },
    oro: Math.round(snapshot.activePlayer.currentGold),
    itemsPropios: (me?.items ?? [])
      .map((i) => nameOf(items, i.id))
      .filter((n) => !n.startsWith('Centinela')),
    enemigos: t.enemies.map((e) => {
      const p = snapshot.players.find((x) => x.name === e.name);
      return {
        campeon: e.championName,
        nivel: p?.level ?? 0,
        kda: `${e.kills}/${e.deaths}/${e.assists}`,
        dano: e.damageType === 'ad' ? 'físico' : e.damageType === 'ap' ? 'mágico' : 'mixto',
        items: (p?.items ?? []).map((i) => nameOf(items, i.id)),
        rasgos: e.labels,
        forma: `${e.summary} (fuerza ${e.strength} respecto del promedio de la partida)`,
      };
    }),
    amenaza: {
      danoFisico: t.damage.ad,
      danoMagico: t.damage.ap,
      danoVerdadero: t.damage.true,
      curacion: t.healing,
      escudos: t.shields,
      controlDuro: t.hardCc,
      armadura: t.armor,
      resistenciaMagica: t.magicResist,
      amenazaPrincipal: t.mainThreat,
      rivalDeLinea: t.laneOpponent,
      rasgos: t.tags,
    },
    etapa: advice.build
      ? {
          nombre: advice.build.stage,
          numeroDeCore: advice.build.coreIndex,
          arquetipo: advice.build.archetype,
          origenDelCore:
            advice.build.coreSource === 'meta' ? 'meta del parche' : 'plantilla del arquetipo',
          notas: advice.build.notes,
        }
      : null,
    candidatas: (advice.build?.options ?? advice.candidates).map((c) => view(c, advice)),
    sugerenciaDelMotor: advice.next
      ? { id: advice.next.item.id, nombre: advice.next.item.name }
      : null,
  };
  return JSON.stringify(payload);
}

/** JSON Schema de la respuesta: los ids se limitan (`enum`) a la lista permitida. Sin min/max: no todos los proveedores los aceptan en modo estricto (zod los valida). */
export function responseJsonSchema(allowed: readonly number[]): Record<string, unknown> {
  const id = { type: 'integer', enum: [...allowed] };
  return {
    type: 'object',
    additionalProperties: false,
    required: ['nextItemId', 'pathIds', 'reason', 'confidence'],
    properties: {
      nextItemId: id,
      pathIds: { type: 'array', items: id },
      reason: { type: 'string' },
      confidence: { type: 'number' },
    },
  };
}

export { ItemChoice as ItemChoiceSchema, allowedChoiceIds };

/**
 * Hash del estado RELEVANTE para el LLM: mis ítems, los ítems de cada enemigo (sin consumibles) y las candidatas.
 * No incluye oro, nivel ni tiempo: así no se llama de nuevo por cambios que no alteran la decisión (el plan de compra y el oro se recalculan solos).
 */
export function relevantStateHash(
  advice: BuildAdvice,
  snapshot: LiveSnapshot,
  items: ItemIndex,
): string {
  const me = snapshot.players.find((p) => p.isActive);
  const ids = (p: { items: Array<{ id: number }> } | undefined) =>
    (p?.items ?? [])
      .map((i) => normalizeItemId(i.id))
      .filter((id) => {
        const k = items.get(id)?.kind;
        return k !== 'consumable' && k !== 'trinket';
      })
      .sort((a, b) => a - b);
  const state = {
    champ: me?.championId ?? null,
    own: ids(me),
    enemies: snapshot.players
      .filter((p) => me && p.team !== me.team)
      .map((p) => [p.championId ?? p.championName, ids(p)])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    stage: advice.build?.stage ?? null,
    options: (advice.build?.options ?? advice.candidates).map((c) => c.item.id),
  };
  return createHash('sha1').update(JSON.stringify(state)).digest('hex').slice(0, 16);
}
