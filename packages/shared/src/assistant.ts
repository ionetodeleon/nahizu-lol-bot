import { z } from 'zod';
import { objectiveBoard } from './objectives';
import type { LiveSnapshot } from './game';
import type { ItemRecommendation, PreGameRecommendation, ThreatProfile } from './recommendation';
import type { MatchupSheet } from './matchup';
import { count } from './plural';

/** Lo ÚNICO que el asistente puede usar para responder (el LLM recibe esto y nada más). */
export interface AssistantContext {
  modo: string;
  minuto: number;
  /** Hora de la partida (`14:32`). */
  tiempo: string;
  /** Perfil de meta activo (estándar, piso, etc.). */
  perfil: string | null;
  yo: { campeon: string; posicion: string; nivel: number; oro: number; items: string[] };
  /** Los 10 jugadores: campeón, rol (inferido si la Live API no lo da), equipo, nivel, KDA, hechizos de invocador e ítems. */
  jugadores: Array<{
    campeon: string;
    rol: string;
    equipo: 'yo' | 'aliado' | 'rival';
    nivel: number;
    kda: string;
    hechizos: string[];
    items: string[];
  }>;
  /** Timers de hechizos de rivales que anotó el jugador (a mano): `estado` = «vuelve en 2:10» o «ya volvió». */
  timers: Array<{ campeon: string; hechizo: string; estado: string }>;
  /** Opciones de la meta para la ranura de ítem actual, con su n (partidas) y winrate. */
  metaOpciones: Array<{ item: string; n: number; winrate: number }> | null;
  proximoItem: { nombre: string; motivo: string; etapa: string } | null;
  compraAhora: string[];
  runas: string[] | null;
  hechizos: string[] | null;
  enemigos: Array<{
    campeon: string;
    posicion: string;
    nivel: number;
    kda: string;
    items: string[];
  }>;
  amenaza: { rasgos: string[]; dañoFisico: number; dañoMagico: number } | null;
  objetivos: {
    dragon: string;
    larvas: string;
    heraldo: string;
    baron: string;
    dragones: string;
    inhibidoresCaidos: string[];
  };
  matchup: { rival: string; consejos: string[] } | null;
}

const ROL_ES: Record<string, string> = {
  top: 'top',
  middle: 'mid',
  bottom: 'adc',
  utility: 'soporte',
};

const fmtTime = (s: number | null) =>
  s === null ? '' : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Arma el contexto con el estado actual (sin nada que no sea visible en la partida). */
export function buildAssistantContext(o: {
  snapshot: LiveSnapshot;
  recommendation: ItemRecommendation | null;
  threat: ThreatProfile | null;
  pregame: PreGameRecommendation | null;
  matchup: MatchupSheet | null;
  itemName: (id: number) => string;
  spellName: (id: number) => string;
  runeName: (id: number) => string;
  /** Timers de hechizos anotados por el jugador: segundo en que vuelve cada uno. */
  timers?: ReadonlyArray<{ champion: string; spell: string; endsAt: number }>;
  profile?: string | null;
}): AssistantContext {
  const { snapshot: s } = o;
  const me = s.players.find((p) => p.isActive);
  const board = objectiveBoard(s);
  const row = (id: string) => board.rows.find((r) => r.id === id);
  const obj = (id: string) => {
    const r = row(id);
    if (!r) return '';
    return r.state === 'up'
      ? 'disponible'
      : r.state === 'gone'
        ? 'ya no vuelve'
        : `vuelve en ${fmtTime(r.secondsLeft)}`;
  };
  const rol = (p: (typeof s.players)[number]) => {
    const pos = p.position.toLowerCase();
    if (pos === 'jungle' || p.spells.some((x) => /castigo|smite/i.test(x))) return 'jungla';
    return ROL_ES[pos] ?? '';
  };
  return {
    modo: s.gameMode,
    minuto: Math.floor(s.gameTime / 60),
    tiempo: fmtTime(s.gameTime),
    perfil: o.profile ?? null,
    yo: {
      campeon: me?.championName ?? '',
      posicion: me?.position ?? '',
      nivel: s.activePlayer.level,
      oro: Math.round(s.activePlayer.currentGold),
      items: (me?.items ?? []).map((i) => o.itemName(i.id)),
    },
    jugadores: s.players.map((p) => ({
      campeon: p.championName,
      rol: rol(p),
      equipo: p.isActive
        ? ('yo' as const)
        : me && p.team !== me.team
          ? ('rival' as const)
          : ('aliado' as const),
      nivel: p.level,
      kda: `${p.kills}/${p.deaths}/${p.assists}`,
      hechizos: [...p.spells],
      items: p.items.map((i) => o.itemName(i.id)),
    })),
    timers: (o.timers ?? []).map((t) => ({
      campeon: t.champion,
      hechizo: t.spell,
      estado: t.endsAt > s.gameTime ? `vuelve en ${fmtTime(t.endsAt - s.gameTime)}` : 'ya volvió',
    })),
    metaOpciones: o.recommendation?.slotOptions
      ? o.recommendation.slotOptions.map((x) => ({
          item: o.itemName(x.itemId),
          n: x.games,
          winrate: Math.round(x.winrate * 1000) / 10,
        }))
      : null,
    proximoItem: o.recommendation
      ? {
          nombre: o.itemName(o.recommendation.nextItemId),
          motivo: o.recommendation.reason,
          etapa: o.recommendation.stage ?? '',
        }
      : null,
    compraAhora: o.recommendation
      ? [...o.recommendation.buyNowIds, ...(o.recommendation.buyExtraIds ?? [])].map(o.itemName)
      : [],
    runas: o.pregame ? o.pregame.runes.selectedPerkIds.map(o.runeName) : null,
    hechizos: o.pregame ? o.pregame.summonerSpellIds.map(o.spellName) : null,
    enemigos: s.players
      .filter((p) => me && p.team !== me.team)
      .map((p) => ({
        campeon: p.championName,
        posicion: p.position,
        nivel: p.level,
        kda: `${p.kills}/${p.deaths}/${p.assists}`,
        items: p.items.map((i) => o.itemName(i.id)),
      })),
    amenaza: o.threat
      ? {
          rasgos: o.threat.tags,
          dañoFisico: Math.round(o.threat.damage.ad * 100),
          dañoMagico: Math.round(o.threat.damage.ap * 100),
        }
      : null,
    objetivos: {
      dragon: obj('dragon'),
      larvas: obj('grubs'),
      heraldo: obj('herald'),
      baron: obj('baron'),
      dragones: `${board.dragons.ally} a ${board.dragons.enemy}${board.dragons.soul ? ` (alma ${board.dragons.soul === 'ally' ? 'tuya' : 'rival'})` : ''}`,
      inhibidoresCaidos: board.inhibs.map(
        (i) => `${i.side === 'ally' ? 'tuyo' : 'rival'}, vuelve en ${fmtTime(i.secondsLeft)}`,
      ),
    },
    matchup: o.matchup
      ? { rival: o.matchup.rival, consejos: o.matchup.bullets.map((b) => b.text) }
      : null,
  };
}

export const AssistantAnswer = z.object({ answer: z.string().min(1).max(400) });
export type AssistantAnswer = z.infer<typeof AssistantAnswer>;

/** Instrucciones para la IA: solo contexto, es_MX corto, salida estructurada por intención. */
export const ASSISTANT_SYSTEM = `Sos el asistente de Nahizu Sensei (League of Legends, LAS) dentro de una partida. Hablás en español latinoamericano (es_MX), corto y directo (máximo 2 frases).
Respondé SOLO con los datos de "contexto": el minuto, mis datos, los 10 jugadores (campeón, rol, equipo, hechizos, ítems, KDA), los timers de hechizos que anotó el jugador, mi build recomendada, las opciones de la meta con su n (partidas), el perfil activo, objetivos y la ficha del matchup. Si un dato no está en el contexto, decí que no lo tenés: nunca inventes habilidades, números, tiempos, ítems ni hechizos.
Devolvé SIEMPRE un JSON con la intención entendida:
- "intent": "spell_used" (el jugador cuenta que un rival gastó un hechizo), "spell_query" (pregunta si un rival tiene un hechizo), "build_question" (qué comprar), "matchup_question" (cómo jugar contra alguien), "objective_query" (dragón, barón, heraldo, inhibidores) o "unknown".
- "champion": el campeón EXACTAMENTE como aparece en "jugadores" (o null). Si el jugador dice un rol («el jungla», «el adc»), usá el campeón rival que juega ese rol.
- "spell": flash, teleport, ignite, heal, barrier, exhaust, cleanse, smite o ghost (o null). «El salto», «destello» y «f» son flash.
- "minute": minuto de la partida en que ocurrió (decimales permitidos) solo si el jugador lo dice; si no, null.
- "objective": dragon, baron, herald, inhibitor o any (solo en objective_query).
- "answer": la respuesta o confirmación en 1 o 2 frases.
Usá una intención distinta de "unknown" SOLO si la frase trae lo que esa acción exige: spell_used = un campeón de "jugadores" + un verbo claro de hechizo (gastó, usó, tiró, quemó, «sin», «ya no tiene») + el hechizo; spell_query = campeón + hechizo + «¿tiene…?»/«¿le queda…?»; objective_query = nombra el objetivo; build_question = pregunta qué comprar; matchup_question = pregunta cómo jugar contra alguien. Comentarios, avisos y charla («jinx está pusheando», «viene el jungla», «cuidado bot», «tiene muchas kills») son "unknown", con una respuesta corta si hace falta.
Si el nombre que dijo el jugador puede ser de dos campeones de "jugadores", usá intent "unknown" y en "answer" preguntá cuál de los dos.
Nunca sugieras acciones fuera del juego ni nada que automatice el juego: solo información.`;

const estado = (e: string) => (e === 'disponible' ? 'está disponible' : e);
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Respuestas por reglas para las preguntas más comunes, SOLO con el contexto: sirven sin IA y como respaldo. `null` si no reconoce la pregunta
 * (entonces responde la IA, si hay; si no, el asistente dice que no lo sabe).
 */
export function answerFromRules(question: string, c: AssistantContext): string | null {
  const q = norm(question);
  if (/\b(runa|runas)\b/.test(q))
    return c.runas
      ? `Tus runas: ${c.runas.slice(0, 6).join(', ')}.`
      : 'No tengo tus runas de esta partida (se ven en el champ select).';
  if (/\bdrag/.test(q))
    return c.objetivos.dragon
      ? `El dragón ${estado(c.objetivos.dragon)}. Van ${c.objetivos.dragones} en dragones.`
      : null;
  if (/\bbar[oó]n|baron/.test(q))
    return c.objetivos.baron ? `El barón ${estado(c.objetivos.baron)}.` : null;
  if (/\binhib/.test(q))
    return c.objetivos.inhibidoresCaidos.length
      ? `Inhibidores caídos: ${c.objetivos.inhibidoresCaidos.join('; ')}.`
      : 'No hay inhibidores caídos ahora.';
  if (/\blarva|grubs?\b/.test(q))
    return c.objetivos.larvas ? `Las larvas del Vacío ${estado(c.objetivos.larvas)}.` : null;
  if (/\bheraldo/.test(q))
    return c.objetivos.heraldo ? `El heraldo ${estado(c.objetivos.heraldo)}.` : null;
  const enemy = c.enemigos.find((e) => e.campeon && q.includes(norm(e.campeon)));
  if (/(que me armo|que compro|proximo item|que item|que me compro|armo)/.test(q)) {
    if (!c.proximoItem) return 'Todavía no tengo una recomendación de ítem.';
    const base = `Lo próximo es ${c.proximoItem.nombre}: ${c.proximoItem.motivo}`;
    return enemy
      ? `${base} (${enemy.campeon} va ${enemy.kda} con ${count(enemy.items.length, 'ítem', 'ítems')}).`
      : base;
  }
  // Con «contra X» solo si X es el rival de línea de la ficha; sin «contra», la ficha de la línea.
  const againstOther = /contra\s+\S+/.test(q) && !enemy;
  if (
    /(como juego|como le gano|contra)/.test(q) &&
    c.matchup &&
    !againstOther &&
    (!enemy || norm(c.matchup.rival) === norm(enemy.campeon))
  )
    return c.matchup.consejos.slice(0, 2).join(' ');
  return null;
}
