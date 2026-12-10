import { z } from 'zod';
import { CALLOUT_SPELLS, distance, type CalloutSpell } from './callouts';

/**
 * Entendimiento de lo que dice el jugador (voz o texto), POR REGLAS. Primero esto; la IA solo entra si las reglas no alcanzan.
 * Sale una intención estructurada que la app ejecuta (anotar un timer, contestar, preguntar «¿Jinx o Jhin?»).
 */

/** Un jugador de la partida (los 10), con el rol inferido y el equipo. */
export interface RosterPlayer {
  championName: string;
  /** Id de Data Dragon en inglés (`MonkeyKing`), si se conoce. */
  championId?: string | undefined;
  team: 'ally' | 'enemy';
  /** `top`, `jungle`, `middle`, `bottom`, `utility` o vacío. */
  position: string;
  /** Nombres de sus hechizos de invocador (la Live API los muestra a todos). */
  spells?: readonly string[] | undefined;
  isMe?: boolean | undefined;
}

export const INTENTS = [
  'spell_used',
  'spell_query',
  'build_question',
  'matchup_question',
  'objective_query',
  'unknown',
] as const;
export type IntentName = (typeof INTENTS)[number];
export const OBJECTIVES = ['dragon', 'baron', 'herald', 'inhibitor', 'any'] as const;
export type ObjectiveName = (typeof OBJECTIVES)[number];
export const SPELL_KEYS = CALLOUT_SPELLS.map((s) => s.key) as [CalloutSpell, ...CalloutSpell[]];

/** Salida estructurada (la misma forma para las reglas y para la IA; la IA se valida con esto). */
export const Intent = z.object({
  intent: z.enum(INTENTS),
  /** Nombre del campeón tal como figura en la partida. */
  champion: z.string().max(40).nullable().optional(),
  spell: z.enum(SPELL_KEYS).nullable().optional(),
  /** Minuto de la partida (puede tener decimales: 14,5 = 14:30). `null` = ahora. */
  minute: z.number().min(0).max(240).nullable().optional(),
  objective: z.enum(OBJECTIVES).nullable().optional(),
});
export type Intent = z.infer<typeof Intent>;

/** Respuesta completa de la IA: la intención + una respuesta corta en es_MX (solo con los datos que se le dieron). */
export const AssistantIntentAnswer = Intent.extend({ answer: z.string().min(1).max(400) });
export type AssistantIntentAnswer = z.infer<typeof AssistantIntentAnswer>;

export type Understood =
  | {
      kind: 'intent';
      intent: Intent;
      /** Índice en el roster del campeón nombrado (si hay). */
      who?: number;
      /** «¿gastó flash?» en pasado con pregunta: se anota pero pide confirmar. */
      confirm?: boolean;
    }
  | {
      kind: 'ambiguous';
      /** Candidatos (índices del roster) que empatan: «¿Jinx o Jhin?». */
      options: number[];
      intent: Intent;
      confirm?: boolean;
    }
  | { kind: 'none' };

const strip = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9: ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const squash = (s: string) => strip(s).replace(/[: ]/g, '');

const ROLE_WORDS: Array<{ words: string[]; position: string }> = [
  { words: ['jungla', 'jungle', 'jg', 'jungler', 'jungl', 'selva', 'jungler'], position: 'jungle' },
  { words: ['sup', 'soporte', 'support', 'supp', 'suport'], position: 'utility' },
  { words: ['mid', 'medio', 'central', 'centro', 'midlane', 'mider'], position: 'middle' },
  { words: ['top', 'toplane', 'superior', 'toper'], position: 'top' },
  { words: ['adc', 'bot', 'tirador', 'bottom', 'botlane', 'carry', 'ad'], position: 'bottom' },
];
/** Palabras sueltas que no son nombres ni hechizos. */
const STOP = new Set([
  'ya',
  'no',
  'tiene',
  'tienes',
  'tenes',
  'gasto',
  'uso',
  'el',
  'la',
  'los',
  'las',
  'su',
  'de',
  'y',
  'sin',
  'le',
  'se',
  'lo',
  'un',
  'una',
  'que',
  'es',
  'del',
  'al',
  'a',
  'en',
  'con',
  'por',
  'para',
  'mi',
  'me',
  'te',
  'esta',
  'este',
  'ese',
  'esa',
  'hay',
  'como',
  'cuando',
  'cual',
  'quien',
  'dime',
  'decime',
  'dijo',
  'dice',
  'fue',
  'ahora',
  'hace',
  'tp',
]);

/** Distancia máxima aceptada entre lo escuchado y un nombre: depende del largo (un nombre corto casi no tolera errores). */
const maxDist = (len: number) => (len <= 3 ? 0 : len <= 5 ? 1 : 2);

/** Los nombres con los que se puede nombrar a un campeón: completo, id de Data Dragon y la primera palabra («lee», «renata»). */
function namesOf(p: RosterPlayer): string[] {
  const full = squash(p.championName);
  const id = squash(p.championId ?? '');
  const first = strip(p.championName).split(' ')[0] ?? '';
  const out = new Set<string>([full, id].filter((x) => x.length >= 2));
  if (first.length >= 3 && strip(p.championName).includes(' ')) out.add(first);
  return [...out];
}

interface Cand {
  i: number;
  d: number;
}

/** Campeones nombrados en el texto. Devuelve los de mejor distancia (varios = empate = ambiguo). */
function championCandidates(words: string[], roster: readonly RosterPlayer[]): Cand[] {
  const grams = new Set<string>();
  const sig = words.filter((w) => !STOP.has(w));
  for (const w of sig) if (w.length >= 3) grams.add(w);
  for (let n = 0; n < sig.length - 1; n++) grams.add(sig[n]! + sig[n + 1]!);
  const found: Cand[] = [];
  for (const [i, p] of roster.entries()) {
    let best = Infinity;
    for (const name of namesOf(p))
      for (const g of grams) {
        if (g.length < 3) continue;
        const d = distance(g, name);
        const allowed = maxDist(name.length);
        if (d <= allowed && d < best) best = d;
      }
    if (best < Infinity) found.push({ i, d: best });
  }
  if (found.length === 0) return [];
  const min = Math.min(...found.map((f) => f.d));
  return found.filter((f) => f.d === min);
}

/** El rol nombrado («el jungla», «mi adc», «el sup rival»): si es de los rivales o de los aliados según la palabra. */
function roleCandidates(words: string[], roster: readonly RosterPlayer[]): Cand[] {
  const mine = words.some((w) =>
    ['mi', 'nuestro', 'nuestra', 'aliado', 'aliada', 'mio', 'amigo'].includes(w),
  );
  const side: RosterPlayer['team'] = mine ? 'ally' : 'enemy';
  for (const w of words) {
    const r = ROLE_WORDS.find((x) => x.words.includes(w));
    if (!r) continue;
    const hits = roster
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.team === side && p.position === r.position && !p.isMe);
    if (hits.length) return hits.map(({ i }) => ({ i, d: 0 }));
  }
  return [];
}

/** El hechizo nombrado: sinónimos en español e inglés, con tolerancia a errores («flas», «destelo»). «f» suelta = Destello. */
export function findSpellFuzzy(words: string[]): CalloutSpell | null {
  for (const s of CALLOUT_SPELLS)
    if (words.some((w) => w.length > 1 && (s.words as readonly string[]).includes(w))) return s.key;
  // Un error de transcripción (una letra) en palabras largas.
  for (const s of CALLOUT_SPELLS)
    for (const alias of s.words) {
      if (alias.length < 5) continue;
      if (words.some((w) => w.length >= 4 && distance(w, alias) <= 1)) return s.key;
    }
  // Jerga: «flasheó», «tepeó», «prendió».
  for (const w of words) {
    if (/^fl[ae]sh|^flas/.test(w)) return 'flash';
    if (/^tep[ea]|^tele?p|^tele$/.test(w)) return 'teleport';
    if (/^igni|^prend/.test(w)) return 'ignite';
  }
  if (words.includes('f')) return 'flash';
  return null;
}

const USED =
  /\b(gasto|gastaron|gastado|uso|usaron|usado|quemo|quemaron|tiro|tiraron|flasheo|flasheado|tepeo|prendio|se fue|se quedo sin|quedo sin|sin)\b/;
/** Notas cortas claras: «no f», «no flash», «sin tp»… */
const TERSE_USED =
  /\bno (f|fl\w*|tp|tele\w*|ign\w*|prend\w*|heal\w*|cura\w*|barr\w*|exh\w*|agot\w*|cleanse|limpi\w*|smite|ghost|fantasma|destello)\b/;
const NEG_HAS = /\b(no tiene|no tienes|no tenes|ya no tiene|no le queda|no hay)\b/;
const HAS_Q =
  /\b(tiene|tienes|tenes|tendra|tendria|le queda|queda|disponible|volvio|vuelve|ya tiene|esta listo|listo)\b/;

/** «hace 30 segundos», «al minuto 14», «a los 14:20», «14:20»: segundo de partida, o `null` si no dice. */
export function parseWhen(text: string, nowSec: number): number | null {
  const t = strip(text);
  const ago = /hace (\d{1,3}) ?(segundos|segundo|seg|s|minutos|minuto|min|m)\b/.exec(t);
  if (ago) {
    const n = Number(ago[1]);
    return Math.max(0, nowSec - (/^m/.test(ago[2]!) ? n * 60 : n));
  }
  const clock = /\b(\d{1,2}):(\d{2})\b/.exec(t);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const min = /(?:al |en el |a los |minuto )(?:minuto )?(\d{1,2})\b(?! ?(?:segundos|seg))/.exec(t);
  if (min && /minuto|min\b|a los|al \d/.test(t)) return Number(min[1]) * 60;
  return null;
}

const BUILD =
  /\b(que me armo|que me compro|que compro|que item|que items|proximo item|siguiente item|que construyo|build|que armo|armo|me conviene comprar|compro)\b/;
const MATCHUP =
  /\b(como juego|como le gano|como lo gano|como gano|matchup|counter|contra quien|le gano|juego contra|me counterea|me ganan)\b/;
const AGAINST = /\bcontra\b/;
const OBJ: Array<[RegExp, ObjectiveName]> = [
  [/\b(dragon|drag|dragones|alma)\b/, 'dragon'],
  [/\b(baron|nashor|barones)\b/, 'baron'],
  [/\b(heraldo|heralds?|rift herald)\b/, 'herald'],
  [/\b(inhibidor|inhibidores|inhib|inhi)\b/, 'inhibitor'],
];
const OBJ_Q =
  /\b(cuando|cuanto|sale|vuelve|nace|aparece|spawnea|respawnea|renace|revive|llega|reaparece|falta|queda|ya salio|hay)\b/;

/**
 * Reglas: campeón (o rol), hechizo, verbo/pregunta, minuto; build, matchup y objetivos. `nowSec` = segundo actual de la partida.
 * Devuelve `none` cuando no entiende (entonces responde la IA, si hay): nunca inventa un campeón ni un hechizo.
 */
export function understand(
  transcript: string,
  roster: readonly RosterPlayer[],
  nowSec = 0,
): Understood {
  const raw = transcript.trim();
  const text = strip(raw);
  if (!text) return { kind: 'none' };
  const words = text.split(' ');
  const hasMark = /[?¿]/.test(raw);

  const spell = findSpellFuzzy(words);
  // Campeón: primero por nombre; si no, por rol.
  let cands = championCandidates(words, roster);
  if (cands.length === 0) cands = roleCandidates(words, roster);

  if (spell && cands.length > 0) {
    // Para los verbos se saca el nombre del campeón («Lee Sin» no es «sin»).
    let verbs = ` ${text} `;
    for (const c of cands)
      for (const n of [strip(roster[c.i]!.championName), strip(roster[c.i]!.championId ?? '')])
        if (n) verbs = verbs.replace(` ${n} `, '  ');
    verbs = verbs.trim();
    const neg = NEG_HAS.test(verbs);
    // «no f», «no flash» y «flash 9:20» son notas cortas claras; «jinx flash» a secas no dice qué pasó.
    const when = parseWhen(raw, nowSec);
    const terse = TERSE_USED.test(verbs) || when !== null;
    const used = USED.test(verbs) || terse;
    const asksHas = HAS_Q.test(verbs) && !neg;
    const question = hasMark || asksHas;
    // Hechizo + campeón sin verbo claro («jinx flash», «cuidado con el flash de jinx») no anota nada: lo decide el resto del pipeline.
    if (!used && !neg && !question) return { kind: 'none' };
    const minute = when === null ? null : Math.round((when / 60) * 100) / 100;
    // «¿gastó flash?» (pasado + pregunta) se anota pidiendo confirmar; «¿tiene flash?» es una consulta.
    const isQuery = question && !used && !neg;
    const intent: Intent = {
      intent: isQuery ? 'spell_query' : 'spell_used',
      champion: null,
      spell,
      minute: isQuery ? null : minute,
    };
    const confirm = question && used && !neg;
    if (cands.length > 1) {
      return {
        kind: 'ambiguous',
        options: cands.map((c) => c.i),
        intent,
        ...(confirm ? { confirm } : {}),
      };
    }
    const who = cands[0]!.i;
    return {
      kind: 'intent',
      intent: { ...intent, champion: roster[who]!.championName },
      who,
      ...(confirm ? { confirm } : {}),
    };
  }

  // Objetivos.
  for (const [re, objective] of OBJ)
    if (re.test(text) && (OBJ_Q.test(text) || hasMark || words.length <= 3))
      return { kind: 'intent', intent: { intent: 'objective_query', objective } };

  // Hechizo sin campeón o campeón sin hechizo: no alcanza para anotar; lo resuelve la IA o se pregunta.
  const whoOnly = cands.length === 1 ? cands[0]!.i : undefined;
  const champion = whoOnly !== undefined ? roster[whoOnly]!.championName : null;

  if (MATCHUP.test(text) || (AGAINST.test(text) && !BUILD.test(text)))
    return {
      kind: 'intent',
      intent: { intent: 'matchup_question', champion },
      ...(whoOnly !== undefined ? { who: whoOnly } : {}),
    };
  if (BUILD.test(text))
    return {
      kind: 'intent',
      intent: { intent: 'build_question', champion },
      ...(whoOnly !== undefined ? { who: whoOnly } : {}),
    };
  return { kind: 'none' };
}

// ── Guardia de la IA: una frase solo dispara una acción si trae el verbo o la palabra que esa acción necesita ──
const G_SPELL_USED =
  /\b(gast\w*|us[oa]\w*|quem\w*|tir[oa]\w*|flashe\w*|tepe\w*|prendi\w*|consum\w*|sin|qued\w*|se fue|ya no tiene|ya no tienes|ya no tenes|no tiene|no tienes|no tenes|no le queda)\b/;
const G_SPELL_QUERY =
  /\b(tiene\w*|tienes|tenes|tendr\w*|queda|disponible|volvio|vuelve|listo|esta listo)\b/;
const G_BUILD = /\b(arm\w*|compr\w*|item\w*|build|construy\w*|me conviene|pongo|llevo)\b/;
const G_MATCHUP =
  /\b(como|contra|counter\w*|matchup|enfrent\w*|frente|ganar\w*|gano|gana|juego|jugar|le hago)\b/;
const G_OBJECTIVE =
  /\b(dragon\w*|drag|alma|baron\w*|nashor|heraldo\w*|heralds?|rift herald|inhibidor\w*|inhib\w*|inhi|elemental)\b/;

export const UNKNOWN_INTENT: Intent = {
  intent: 'unknown',
  champion: null,
  spell: null,
  minute: null,
  objective: null,
};

/**
 * Revisa lo que entendió la IA contra el texto: la acción solo se mantiene si la frase trae lo que esa acción exige.
 * Hechizos: un campeón de la partida + un verbo de hechizo claro (gastó / usó / tiró / sin…; para consultar, «tiene», «queda» o «?»).
 * Objetivo: la palabra del objetivo. Build: un verbo de compra. Matchup: «cómo», «contra»… Si no, `unknown`: nunca un temporizador.
 */
export function guardIntent(text: string, raw: string, i: Intent): Intent {
  const t = strip(text);
  const mark = /[?¿]/.test(raw);
  switch (i.intent) {
    case 'spell_used':
      return i.champion &&
        i.spell &&
        (G_SPELL_USED.test(t) || TERSE_USED.test(t) || parseWhen(raw, 0) !== null)
        ? i
        : UNKNOWN_INTENT;
    case 'spell_query':
      return i.champion && i.spell && (mark || G_SPELL_QUERY.test(t) || G_SPELL_USED.test(t))
        ? i
        : UNKNOWN_INTENT;
    case 'objective_query':
      return G_OBJECTIVE.test(t) ? i : UNKNOWN_INTENT;
    case 'build_question':
      return G_BUILD.test(t) ? i : UNKNOWN_INTENT;
    case 'matchup_question':
      return G_MATCHUP.test(t) ? i : UNKNOWN_INTENT;
    default:
      return i;
  }
}

/** Texto de la confirmación visible: «Anoté: Jinx · Destello · vuelve 14:32 ✓». */
export function confirmationLine(champion: string, spell: CalloutSpell, backAtSec: number): string {
  const name = CALLOUT_SPELLS.find((s) => s.key === spell)?.name ?? spell;
  const m = Math.floor(backAtSec / 60);
  const s = String(Math.floor(backAtSec % 60)).padStart(2, '0');
  return `Anoté: ${champion} · ${name} · vuelve ${m}:${s} ✓`;
}

/** Los 10 jugadores de la Live API como roster del asistente. El rol sale de la posición; sin ella, el que lleva Castigo es la jungla. */
export function rosterFromSnapshot(s: {
  players: ReadonlyArray<{
    championName: string;
    team: string;
    position: string;
    spells: readonly string[];
    isActive: boolean;
  }>;
}): RosterPlayer[] {
  const me = s.players.find((p) => p.isActive);
  return s.players.map((p) => {
    const smite = p.spells.some((x) => /castigo|smite/i.test(x));
    return {
      championName: p.championName,
      championId: p.championName.replace(/[^A-Za-z0-9]/g, ''),
      team: me && p.team === me.team ? ('ally' as const) : ('enemy' as const),
      position: p.position ? p.position.toLowerCase() : smite ? 'jungle' : '',
      spells: p.spells,
      isMe: p.isActive,
    };
  });
}
