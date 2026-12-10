import { describe, expect, it } from 'vitest';
import type { AssistantContext, RosterPlayer } from '@lolcoach/shared';
import { ROSTERS } from '../../../packages/shared/test/fixtures/assistant-eval';
import { runAssistant } from '../src/assistant/run';
import type { ChatJsonArgs } from '../src/llm/client';

const roster: RosterPlayer[] = ROSTERS.A!;
const ctx = {
  modo: 'CLASSIC',
  minuto: 10,
  tiempo: '10:00',
  perfil: 'standard',
  yo: { campeon: 'Yone', posicion: 'middle', nivel: 9, oro: 800, items: [] },
  jugadores: [],
  timers: [],
  metaOpciones: null,
  proximoItem: { nombre: 'Zhonya', motivo: 'Te salva de la burst.', etapa: 'core' },
  compraAhora: [],
  runas: null,
  hechizos: null,
  enemigos: [{ campeon: 'Syndra', posicion: 'middle', nivel: 9, kda: '1/0/0', items: [] }],
  amenaza: null,
  objetivos: {
    dragon: 'vuelve en 1:40',
    larvas: '',
    heraldo: '',
    baron: '',
    dragones: '0 a 0',
    inhibidoresCaidos: [],
  },
  matchup: null,
} as AssistantContext;

/** IA falsa: devuelve lo que le digan, pasando por la MISMA validación (zod + validate) que la real. */
const fakeLlm = (out: unknown) => {
  const calls: string[] = [];
  return {
    calls,
    llm: {
      async chatJson<T>(args: ChatJsonArgs<T>) {
        calls.push(args.user);
        const data = args.schema.parse(out);
        const problems = args.validate?.(data) ?? [];
        if (problems.length) throw new Error(problems.join(' '));
        return { data, usage: { promptTokens: 1, completionTokens: 1 } };
      },
    },
  };
};
const run = (question: string, llm?: ReturnType<typeof fakeLlm>['llm']) =>
  runAssistant({ question, ctx, roster, nowSec: 600, llm });

describe('asistente del server: reglas primero, IA solo si hace falta', () => {
  it('«Jinx gastó flash» se resuelve por reglas, sin llamar a la IA', async () => {
    const f = fakeLlm({});
    const r = await run('Jinx gastó flash', f.llm);
    expect(r).toMatchObject({
      intent: 'spell_used',
      champion: 'Jinx',
      spell: 'flash',
      source: 'reglas',
    });
    expect(f.calls).toHaveLength(0);
  });

  it('«yinx gasto flas» (error de transcripción) también', async () => {
    expect(await run('yinx gasto flas')).toMatchObject({
      intent: 'spell_used',
      champion: 'Jinx',
      spell: 'flash',
    });
  });

  it('nombre ambiguo: pregunta «¿Jinx o Jhin?» con los dos candidatos', async () => {
    const r = await run('jin gastó flash');
    expect(r.ambiguous).toEqual(expect.arrayContaining(['Jinx', 'Jhin']));
    expect(r).toMatchObject({ intent: 'spell_used', spell: 'flash', champion: null });
  });

  it('«¿el jungla tiene flash?» es una consulta, no una anotación', async () => {
    expect(await run('¿el jungla tiene flash?')).toMatchObject({
      intent: 'spell_query',
      champion: 'Lee Sin',
      spell: 'flash',
    });
  });

  it('preguntas de la ficha (dragón) las contestan las reglas con los datos, sin IA', async () => {
    const f = fakeLlm({});
    const r = await run('cuándo sale el dragón', f.llm);
    expect(r).toMatchObject({ intent: 'objective_query', source: 'datos' });
    expect(r.answer).toContain('1:40');
    expect(f.calls).toHaveLength(0);
  });

  it('lenguaje libre: va a la IA con el contexto completo y valida la salida', async () => {
    const f = fakeLlm({
      intent: 'spell_used',
      champion: 'Malphite',
      spell: 'flash',
      minute: null,
      objective: null,
      answer: 'Anoté que Malphite gastó Destello.',
    });
    const r = await run('el gordo de arriba se quedó sin el salto', f.llm);
    expect(r).toMatchObject({
      intent: 'spell_used',
      champion: 'Malphite',
      spell: 'flash',
      source: 'ia',
    });
    expect(JSON.parse(f.calls[0]!).contexto.tiempo).toBe('10:00');
  });

  it('si la IA inventa un campeón que no está en la partida, se descarta', async () => {
    const f = fakeLlm({
      intent: 'spell_used',
      champion: 'Ahri',
      spell: 'flash',
      minute: null,
      objective: null,
      answer: 'ok',
    });
    const r = await run('la de la cola gastó el salto', f.llm);
    expect(r.source).toBe('none');
    expect(r.champion).toBeNull();
  });

  it('sin IA y sin reglas: lo dice, no inventa', async () => {
    const r = await run('contame un chiste');
    expect(r).toMatchObject({ intent: 'unknown', source: 'none' });
    expect(r.answer).toMatch(/No tengo IA/);
  });
});
