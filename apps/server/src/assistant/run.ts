import {
  ASSISTANT_SYSTEM,
  AssistantIntentAnswer,
  INTENTS,
  OBJECTIVES,
  SPELL_KEYS,
  answerFromRules,
  guardIntent,
  understand,
  type AssistantContext,
  type IntentName,
  type ObjectiveName,
  type RosterPlayer,
} from '@lolcoach/shared';
import type { LlmClient } from '../llm/client';

/** Respuesta estructurada del asistente: la app ejecuta la intención (anotar un timer, contestar, preguntar «¿Jinx o Jhin?»). */
export interface AssistantReply {
  intent: IntentName;
  champion: string | null;
  spell: string | null;
  minute: number | null;
  objective: ObjectiveName | null;
  answer: string;
  /** Entre quiénes hay que elegir (empate de nombres). */
  ambiguous: string[] | null;
  /** «¿gastó flash?»: se anota pidiendo confirmar. */
  confirm: boolean;
  source: 'reglas' | 'datos' | 'ia' | 'none';
}

const empty = (over: Partial<AssistantReply>): AssistantReply => ({
  intent: 'unknown',
  champion: null,
  spell: null,
  minute: null,
  objective: null,
  answer: '',
  ambiguous: null,
  confirm: false,
  source: 'none',
  ...over,
});

/** JSON Schema estricto para el proveedor (todas las claves requeridas, las opcionales aceptan null). */
const nullable = (type: string, extra: Record<string, unknown> = {}) => ({
  type: [type, 'null'],
  ...extra,
});
const JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intent', 'champion', 'spell', 'minute', 'objective', 'answer'],
  properties: {
    intent: { type: 'string', enum: [...INTENTS] },
    champion: nullable('string'),
    spell: { type: ['string', 'null'], enum: [...SPELL_KEYS, null] },
    minute: nullable('number'),
    objective: { type: ['string', 'null'], enum: [...OBJECTIVES, null] },
    answer: { type: 'string' },
  },
};

/**
 * Pipeline del asistente: 1) reglas (instantáneo, sin IA) para hechizos, objetivos, build y matchup; 2) la IA solo si las reglas no alcanzan,
 * con el contexto completo de la partida y salida estructurada validada con zod (el campeón tiene que existir en la partida).
 */
export async function runAssistant(o: {
  question: string;
  ctx: AssistantContext;
  roster: RosterPlayer[];
  nowSec: number;
  llm?: Pick<LlmClient, 'chatJson'> | undefined;
}): Promise<AssistantReply> {
  const { question, ctx, roster } = o;
  const u = understand(question, roster, o.nowSec);

  if (u.kind === 'ambiguous') {
    const names = u.options.map((i) => roster[i]!.championName);
    return empty({
      intent: u.intent.intent,
      spell: u.intent.spell ?? null,
      minute: u.intent.minute ?? null,
      ambiguous: names,
      confirm: u.confirm === true,
      answer: `¿${names.join(' o ')}?`,
      source: 'reglas',
    });
  }
  if (u.kind === 'intent') {
    const i = u.intent;
    if (i.intent === 'spell_used' || i.intent === 'spell_query')
      return empty({
        intent: i.intent,
        champion: i.champion ?? null,
        spell: i.spell ?? null,
        minute: i.minute ?? null,
        confirm: u.confirm === true,
        source: 'reglas',
      });
    const text = answerFromRules(question, ctx);
    if (text)
      return empty({
        intent: i.intent,
        champion: i.champion ?? null,
        objective: i.objective ?? null,
        answer: text,
        source: 'datos',
      });
  } else {
    // Preguntas de la ficha que las reglas viejas sí reconocen (runas, etc.).
    const text = answerFromRules(question, ctx);
    if (text) return empty({ answer: text, source: 'datos' });
  }

  if (!o.llm)
    return empty({
      answer:
        'No tengo IA para responder eso. Probá con: «qué me armo», «cuándo sale el dragón» o «jinx gastó flash».',
    });
  const names = new Set(roster.map((p) => p.championName));
  try {
    const { data } = await o.llm.chatJson({
      system: ASSISTANT_SYSTEM,
      user: JSON.stringify({ pregunta: question, contexto: ctx }),
      name: 'intencion_del_asistente',
      jsonSchema: JSON_SCHEMA,
      schema: AssistantIntentAnswer,
      validate: (d) =>
        d.champion && !names.has(d.champion)
          ? [`"${d.champion}" no está en la partida; usá un campeón de "jugadores" o null.`]
          : [],
    });
    // Guardia: la IA propone, pero solo una frase con el verbo o la palabra clara dispara una acción (un temporizador, una consulta).
    const checked = guardIntent(question, question, data);
    if (checked.intent === 'unknown' && data.intent !== 'unknown')
      return empty({
        answer: 'No entendí eso como una acción. Decime, por ejemplo: «jinx gastó flash».',
        source: 'ia',
      });
    return empty({
      intent: data.intent,
      champion: data.champion ?? null,
      spell: data.spell ?? null,
      minute: data.minute ?? null,
      objective: data.objective ?? null,
      answer: data.answer,
      source: 'ia',
    });
  } catch {
    return empty({ answer: 'No pude consultar a la IA ahora. Probá de nuevo en un rato.' });
  }
}

/** Fuera de una partida el asistente no tiene datos que usar. */
export const runAssistantIdle = (): AssistantReply =>
  empty({ answer: 'Esto funciona durante la partida.' });
