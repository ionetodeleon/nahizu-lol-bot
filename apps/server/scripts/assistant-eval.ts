/**
 * Evaluación del asistente de voz/texto sobre el set de frases (packages/shared/test/fixtures/assistant-eval.ts).
 *   tsx scripts/assistant-eval.ts legacy   → el asistente ANTERIOR (parseCallout + reglas viejas), para el «antes»
 *   tsx scripts/assistant-eval.ts rules    → las reglas nuevas (lo que corre en CI)
 *   tsx scripts/assistant-eval.ts ai       → pipeline completo contra la IA real (LLM_API_KEY); falla si baja de 95 %
 * Opciones: --out=archivo.md (reporte), --min=0.95
 */
import fs from 'node:fs';
import {
  answerFromRules,
  parseCallout,
  understand,
  rosterFromSnapshot as _unused,
  type AssistantContext,
  type RosterPlayer,
} from '@lolcoach/shared';
import { CASES, NOW_SEC, ROSTERS } from '../../../packages/shared/test/fixtures/assistant-eval';
import {
  evaluate,
  fromUnderstood,
  matches,
  describeCase,
  describePrediction,
  summarize,
  type EvalResult,
  type EvalRow,
  type Prediction,
} from '../../../packages/shared/test/helpers/eval-runner';
import { loadConfig } from '../src/config';
import { LlmClient } from '../src/llm/client';
import { runAssistant } from '../src/assistant/run';

void _unused;
const mode = process.argv[2] ?? 'rules';
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.split('=')[1];
const pct = (x: number) => `${(x * 100).toFixed(1).replace('.', ',')} %`;

const ctxFor = (roster: RosterPlayer[]): AssistantContext => {
  const enemies = roster.filter((p) => p.team === 'enemy');
  return {
    modo: 'CLASSIC',
    minuto: 10,
    tiempo: '10:00',
    perfil: 'standard',
    yo: {
      campeon: roster.find((p) => p.isMe)?.championName ?? '',
      posicion: 'middle',
      nivel: 9,
      oro: 900,
      items: [],
    },
    jugadores: roster.map((p) => ({
      campeon: p.championName,
      rol: p.position,
      equipo: p.isMe ? 'yo' : p.team === 'ally' ? 'aliado' : 'rival',
      nivel: 9,
      kda: '1/1/1',
      hechizos: ['Destello', 'Ignición'],
      items: [],
    })),
    timers: [],
    metaOpciones: null,
    proximoItem: { nombre: 'Zhonya', motivo: 'Te protege de la burst.', etapa: 'core' },
    compraAhora: [],
    runas: null,
    hechizos: null,
    enemigos: enemies.map((e) => ({
      campeon: e.championName,
      posicion: e.position,
      nivel: 9,
      kda: '1/1/1',
      items: [],
    })),
    amenaza: null,
    objetivos: {
      dragon: 'disponible',
      heraldo: 'disponible',
      baron: 'vuelve en 5:00',
      dragones: '0 a 0',
      inhibidoresCaidos: [],
    },
    matchup: {
      rival: enemies.find((e) => e.position === 'middle')?.championName ?? '',
      consejos: ['Esquivá su Q.', 'Pega fuerte en el 6.'],
    },
  };
};

/** El asistente anterior: el parser viejo de hechizos + las reglas viejas de respuesta (qué intención se le puede atribuir). */
function legacy(text: string, roster: RosterPlayer[]): Prediction {
  const enemies = roster.filter((p) => p.team === 'enemy');
  const c = parseCallout(
    text,
    enemies.map((e) => ({
      position: e.position,
      championName: e.championName,
      championId: e.championId,
    })),
  );
  if (c)
    return {
      intent: c.kind === 'statement' ? 'spell_used' : 'spell_query',
      champion: enemies[c.enemy]!.championName,
      spell: c.spell,
    };
  const ans = answerFromRules(text, ctxFor(roster));
  if (!ans) return { intent: 'unknown' };
  const q = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const enemy = enemies.find((e) =>
    q.includes(e.championName.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')),
  );
  if (/drag/.test(q)) return { intent: 'objective_query', objective: 'dragon' };
  if (/baron/.test(q)) return { intent: 'objective_query', objective: 'baron' };
  if (/heraldo/.test(q)) return { intent: 'objective_query', objective: 'herald' };
  if (/armo|compro|item/.test(q))
    return { intent: 'build_question', champion: enemy?.championName ?? null };
  return { intent: 'matchup_question', champion: enemy?.championName ?? null };
}

async function runAi(): Promise<EvalResult> {
  const cfg = loadConfig(process.env);
  if (!cfg.llmApiKey) throw new Error('Falta LLM_API_KEY para la corrida contra la IA real.');
  const llm = new LlmClient({
    apiKey: cfg.llmApiKey,
    baseUrl: cfg.llmBaseUrl,
    model: cfg.llmModel,
    log: undefined as never,
  });
  const rows: EvalRow[] = [];
  for (const c of CASES) {
    const roster = ROSTERS[c.roster]!;
    const r = await runAssistant({
      question: c.text,
      ctx: ctxFor(roster),
      roster,
      nowSec: NOW_SEC,
      llm,
    });
    const p: Prediction = {
      intent: r.intent,
      champion: r.champion,
      spell: r.spell,
      objective: r.objective,
      minute: r.minute,
      ambiguous: r.ambiguous ?? undefined,
    };
    rows.push({
      text: c.text,
      expected: describeCase(c),
      got: describePrediction(p),
      ok: matches(c, p),
      covered: c.rules !== false,
      intent: c.intent,
      gotChampion: r.champion,
      expectedChampion: c.champion ?? null,
    });
    await new Promise((res) => setTimeout(res, 300)); // cuida el límite de pedidos por minuto
  }
  return summarize(rows);
}

(async () => {
  const res: EvalResult =
    mode === 'legacy'
      ? evaluate((t, r) => legacy(t, r))
      : mode === 'ai'
        ? await runAi()
        : evaluate((t, r) => fromUnderstood(understand(t, r, NOW_SEC), r));
  const title =
    {
      legacy: 'Asistente anterior (v0.9.2)',
      rules: 'Reglas nuevas (v0.9.3)',
      ai: 'Pipeline completo con IA real',
    }[mode] ?? mode;
  const md = [
    `## ${title}`,
    '',
    `Frases: ${res.all.total} · aciertos: ${res.all.ok} · **precisión: ${pct(res.all.accuracy)}**`,
    `En lo que las reglas cubren (${res.covered.total}): **${pct(res.covered.accuracy)}**`,
    '',
    '| Intención | Frases | Aciertos | Precisión |',
    '|---|---|---|---|',
    ...Object.entries(res.byIntent).map(
      ([k, v]) => `| ${k} | ${v.total} | ${v.ok} | ${pct(v.accuracy)} |`,
    ),
    '',
    ...(res.rows.some((r) => !r.ok)
      ? [
          '<details><summary>Fallos</summary>',
          '',
          ...res.rows
            .filter((r) => !r.ok)
            .map((r) => `- «${r.text}» → esperaba [${r.expected}], entendió [${r.got}]`),
          '',
          '</details>',
          '',
        ]
      : []),
  ].join('\n');
  console.log(md);
  const out = arg('out');
  if (out) fs.writeFileSync(out, md);
  const min = Number(arg('min') ?? (mode === 'ai' ? 0.95 : 0));
  const score = mode === 'ai' ? res.all.accuracy : res.covered.accuracy;
  if (min && score < min) {
    console.error(`Precisión ${pct(score)} por debajo del mínimo ${pct(min)}.`);
    process.exit(1);
  }
})().catch((e) => {
  console.error(e);
  process.exit(2);
});
