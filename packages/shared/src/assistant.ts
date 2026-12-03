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
  yo: { campeon: string; posicion: string; nivel: number; oro: number };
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
    heraldo: string;
    baron: string;
    dragones: string;
    inhibidoresCaidos: string[];
  };
  matchup: { rival: string; consejos: string[] } | null;
}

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
  return {
    modo: s.gameMode,
    minuto: Math.floor(s.gameTime / 60),
    yo: {
      campeon: me?.championName ?? '',
      posicion: me?.position ?? '',
      nivel: s.activePlayer.level,
      oro: Math.round(s.activePlayer.currentGold),
    },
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

export const ASSISTANT_SYSTEM = `Sos el asistente de Nahizu Sensei (League of Legends, LAS) dentro de una partida. Hablás en español latinoamericano, corto y directo (máximo 2 frases).
Respondé SOLO con los datos de "contexto" que te paso: el estado de la partida, la recomendación del motor, los objetivos y la ficha del matchup. Si el dato no está en el contexto, decí que no lo sabés; no inventes habilidades, números, tiempos ni ítems.
Nunca sugieras acciones fuera del juego ni nada que automatice el juego: solo información.`;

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
      ? `El dragón ${c.objetivos.dragon}. Van ${c.objetivos.dragones} en dragones.`
      : null;
  if (/\bbar[oó]n|baron/.test(q))
    return c.objetivos.baron ? `El barón ${c.objetivos.baron}.` : null;
  if (/\bheraldo/.test(q)) return c.objetivos.heraldo ? `El heraldo ${c.objetivos.heraldo}.` : null;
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
