import type { IntentName, ObjectiveName, RosterPlayer } from '../../src';

/** Rosters de la evaluación del asistente (los 10 jugadores de una partida inventada). */
export const ROSTERS: Record<string, RosterPlayer[]> = {
  A: [
    { championName: 'Malphite', championId: 'Malphite', team: 'enemy', position: 'top' },
    { championName: 'Lee Sin', championId: 'LeeSin', team: 'enemy', position: 'jungle' },
    { championName: 'Syndra', championId: 'Syndra', team: 'enemy', position: 'middle' },
    { championName: 'Jinx', championId: 'Jinx', team: 'enemy', position: 'bottom' },
    { championName: 'Nami', championId: 'Nami', team: 'enemy', position: 'utility' },
    { championName: 'Garen', championId: 'Garen', team: 'ally', position: 'top' },
    { championName: 'Vi', championId: 'Vi', team: 'ally', position: 'jungle' },
    { championName: 'Yone', championId: 'Yone', team: 'ally', position: 'middle', isMe: true },
    { championName: 'Jhin', championId: 'Jhin', team: 'ally', position: 'bottom' },
    { championName: 'Lulu', championId: 'Lulu', team: 'ally', position: 'utility' },
  ],
  B: [
    { championName: 'Cho’Gath', championId: 'Chogath', team: 'enemy', position: 'top' },
    { championName: 'Wukong', championId: 'MonkeyKing', team: 'enemy', position: 'jungle' },
    { championName: 'Vel’Koz', championId: 'Velkoz', team: 'enemy', position: 'middle' },
    { championName: 'Kai’Sa', championId: 'Kaisa', team: 'enemy', position: 'bottom' },
    { championName: 'Renata Glasc', championId: 'Renata', team: 'enemy', position: 'utility' },
    { championName: 'Darius', championId: 'Darius', team: 'ally', position: 'top' },
    { championName: 'Sejuani', championId: 'Sejuani', team: 'ally', position: 'jungle' },
    { championName: 'Ahri', championId: 'Ahri', team: 'ally', position: 'middle', isMe: true },
    { championName: 'Ezreal', championId: 'Ezreal', team: 'ally', position: 'bottom' },
    { championName: 'Karma', championId: 'Karma', team: 'ally', position: 'utility' },
  ],
};

export interface EvalCase {
  text: string;
  roster: 'A' | 'B';
  intent: IntentName;
  champion?: string;
  spell?: string;
  objective?: ObjectiveName;
  /** Debe pedir elegir entre estos campeones. */
  ambiguous?: string[];
  /** Minuto esperado (la hora de la partida en la evaluación es 10:00). */
  minute?: number;
  /** `false` = las reglas no lo cubren a propósito (lo resuelve la IA). */
  rules?: boolean;
}
export const NOW_SEC = 600;

type S = EvalCase['spell'];
const used = (
  roster: 'A' | 'B',
  champion: string,
  spell: S,
  texts: string[],
  extra: Partial<EvalCase> = {},
): EvalCase[] =>
  texts.map((text) => ({ text, roster, intent: 'spell_used', champion, spell, ...extra }));
const query = (roster: 'A' | 'B', champion: string, spell: S, texts: string[]): EvalCase[] =>
  texts.map((text) => ({ text, roster, intent: 'spell_query', champion, spell }));
const simple = (
  roster: 'A' | 'B',
  intent: IntentName,
  texts: string[],
  extra: Partial<EvalCase> = {},
): EvalCase[] => texts.map((text) => ({ text, roster, intent, ...extra }));

export const CASES: EvalCase[] = [
  // ── Destello gastado (Jinx, ADC enemiga): nombres, errores de transcripción y apodos de rol
  ...used('A', 'Jinx', 'flash', [
    'Jinx gastó flash',
    'jinx gasto flash',
    'yinx gasto flas',
    'la jinx sin f',
    'jinx no tiene flash',
    'jinx quemó el flash',
    'jinx usó destello',
    'jinx no f',
    'jinx se quedó sin flash',
    'jinx flasheó',
    'ya gastó flash jinx',
    'la jinx gastó el destello',
    'jinx gasto el flash',
    'jinx gastó el f',
    'el adc gastó flash',
    'el adc enemigo no tiene flash',
    'el bot gastó flash',
    'tirador gastó f',
    'adc sin flash',
    'ahí gastó flash la jinx',
    'chicos jinx no tiene flash',
    'jinx gastó flash ya',
    'jinx usó el flash',
    'jinx quemó flash en la pelea',
    'la jinx se quemó el destello',
    'jinx no tiene destello',
    'se quedó sin flash la jinx',
    'jinx gastó flasch',
  ]),
  // ── Jungla
  ...used('A', 'Lee Sin', 'flash', [
    'el jungla gastó flash',
    'jungla no tiene flash',
    'lee sin gastó flash',
    'leesin sin f',
    'lisin gasto flash',
    'lee gastó flash',
    'jg no tiene flash',
    'el jungla enemigo gastó el destello',
    'lee sin quemó flash',
    'el jungler gastó flash',
    'jungla sin f',
    'jungla flasheó',
    'lee sin no tiene flash',
    'el jungla se quedó sin flash',
  ]),
  ...used('A', 'Lee Sin', 'smite', [
    'lee sin gastó castigo',
    'el jungla sin smite',
    'jungla gastó smite',
  ]),
  ...used('A', 'Lee Sin', 'teleport', ['lee sin gastó tp']),
  // ── Mid
  ...used('A', 'Syndra', 'teleport', [
    'syndra usó el tp',
    'sindra gasto tp',
    'mid gastó teleport',
    'mid tepeó',
    'el mid gastó tele',
    'syndra tepeó',
    'mid se quedó sin tp',
  ]),
  ...used('A', 'Syndra', 'flash', [
    'la mid sin flash',
    'mid no f',
    'syndra no tiene f',
    'mid gastó flash',
    'syndra gasto flash',
    'el medio gastó flash',
  ]),
  ...used('A', 'Syndra', 'ignite', [
    'mid gastó ignite',
    'syndra prendió',
    'syndra gastó encender',
    'mid usó ignición',
  ]),
  // ── Top
  ...used('A', 'Malphite', 'flash', [
    'malphite gastó flash',
    'malfite gasto flash',
    'top no f',
    'el top sin flash',
    'malphite flasheó',
    'el top gastó el destello',
  ]),
  ...used('A', 'Malphite', 'teleport', [
    'el top no tiene tp',
    'top gastó teleport',
    'malphite sin tp',
    'top tepeó',
  ]),
  ...used('A', 'Malphite', 'ignite', ['top gastó ignite']),
  ...used('A', 'Malphite', 'barrier', ['top usó barrera']),
  ...used('A', 'Malphite', 'ghost', ['malphite usó fantasma', 'top gastó ghost']),
  // ── Soporte
  ...used('A', 'Nami', 'exhaust', [
    'nami gastó exhaust',
    'sup gastó exhaust',
    'el soporte enemigo usó extenuación',
    'nami usó agotar',
    'sup no tiene exh',
  ]),
  ...used('A', 'Nami', 'flash', ['nami sin flash', 'sup sin f']),
  ...used('A', 'Nami', 'heal', ['nami gastó curar', 'nami uso heal']),
  // ── Otros hechizos de Jinx
  ...used('A', 'Jinx', 'heal', ['jinx gastó heal', 'jinx usó curar']),
  ...used('A', 'Jinx', 'barrier', ['jinx gastó barrera']),
  ...used('A', 'Jinx', 'cleanse', ['jinx gastó limpiar', 'jinx gastó cleanse']),
  ...used('A', 'Jinx', 'ghost', ['jinx usó fantasma', 'jinx gastó ghost']),
  ...used('A', 'Jinx', 'ignite', ['jinx gastó encender', 'jinx gastó ign']),
  // ── Cuándo gastó
  ...used('A', 'Jinx', 'flash', ['jinx gastó flash hace 30 segundos'], { minute: 9.5 }),
  ...used('A', 'Jinx', 'flash', ['jinx gastó flash hace 1 minuto'], { minute: 9 }),
  ...used(
    'A',
    'Jinx',
    'flash',
    ['jinx gastó flash al minuto 8', 'jinx gastó flash en el minuto 8'],
    { minute: 8 },
  ),
  ...used('A', 'Jinx', 'flash', ['jinx gastó flash a los 9:20', 'jinx flash 9:20'], {
    minute: 9.33,
  }),
  ...used('A', 'Lee Sin', 'flash', ['el jungla gastó flash hace 45 segundos'], { minute: 9.25 }),
  // ── Un aliado (se entiende, la app aclara que es de tu equipo)
  ...used('A', 'Jhin', 'flash', ['jhin gastó flash', 'jhin sin f']),
  // ── Ambiguo: «jin» puede ser Jinx (rival) o Jhin (aliado) → pregunta «¿Jinx o Jhin?»
  ...used(
    'A',
    'Jinx',
    'flash',
    ['jin gastó flash', 'jin sin flash', 'jin no tiene f'].map((t) => t),
    { ambiguous: ['Jinx', 'Jhin'] },
  ).map(({ champion: _c, ...rest }) => rest as EvalCase),
  // ── ¿Tiene hechizo? (consulta: se responde con los timers anotados)
  ...query('A', 'Lee Sin', 'flash', [
    '¿el jungla tiene flash?',
    'el jungla tiene flash?',
    '¿tiene flash el jungla?',
    '¿cuándo vuelve el flash del jungla?',
    'lee sin tiene flash?',
    '¿ya volvió el flash de lee sin?',
  ]),
  ...query('A', 'Jinx', 'flash', [
    'jinx tiene flash?',
    '¿tiene flash la jinx?',
    '¿el adc tiene flash?',
    '¿ya tiene flash jinx?',
    '¿ya volvió el flash de jinx?',
  ]),
  ...query('A', 'Malphite', 'teleport', [
    '¿ya tiene tp el top?',
    'malphite tiene tp?',
    '¿el top tiene teleport?',
  ]),
  ...query('A', 'Syndra', 'flash', ['¿le queda flash a la mid?', '¿syndra tiene flash?']),
  ...query('A', 'Syndra', 'ignite', ['¿syndra tiene ignite?']),
  ...query('A', 'Nami', 'exhaust', ['la nami tiene exhaust?', '¿el sup tiene exhaust?']),
  // ── ¿Gastó? (pasado + pregunta: se anota pidiendo confirmar)
  ...used('A', 'Jinx', 'flash', ['¿jinx gastó flash?', '¿gastó flash la jinx?']),
  ...used('A', 'Lee Sin', 'flash', ['¿gastó flash el jungla?']),
  ...used('A', 'Malphite', 'teleport', ['¿gastó tp el top?']),
  // ── Qué me armo
  ...simple('A', 'build_question', [
    'qué me armo',
    'qué compro ahora',
    '¿qué ítem me conviene?',
    'próximo ítem',
    'que items me faltan',
    'qué construyo',
    '¿qué armo?',
    'qué me compro',
  ]),
  ...simple(
    'A',
    'build_question',
    ['qué me armo contra malphite', 'build contra malphite', 'qué me armo contra el top'],
    { champion: 'Malphite' },
  ),
  ...simple(
    'A',
    'build_question',
    ['qué me compro contra jinx', '¿qué le armo a la jinx?', 'qué me armo contra la jinx'],
    { champion: 'Jinx' },
  ),
  ...simple(
    'A',
    'build_question',
    ['¿qué construyo contra la syndra?', 'qué me armo contra syndra'],
    { champion: 'Syndra' },
  ),
  ...simple(
    'A',
    'build_question',
    ['qué me armo contra lee sin', 'qué me compro contra el jungla'],
    { champion: 'Lee Sin' },
  ),
  // ── Matchup
  ...simple(
    'A',
    'matchup_question',
    ['cómo juego contra syndra', 'cómo le gano a syndra', '¿cómo juego contra la syndra?'],
    { champion: 'Syndra' },
  ),
  ...simple(
    'A',
    'matchup_question',
    ['cómo le gano a malphite', 'como juego contra malphite', 'matchup contra malphite'],
    { champion: 'Malphite' },
  ),
  ...simple('A', 'matchup_question', ['¿cómo le gano a la jinx?', 'cómo juego contra jinx'], {
    champion: 'Jinx',
  }),
  ...simple('A', 'matchup_question', ['cómo juego contra el jungla'], { champion: 'Lee Sin' }),
  ...simple('A', 'matchup_question', [
    'cómo juego este matchup',
    'cómo le gano a mi rival',
    'contra quién juego',
    'cómo gano mi línea',
  ]),
  // ── Objetivos
  ...simple(
    'A',
    'objective_query',
    [
      'cuándo sale el dragón',
      'cuándo nace el dragon',
      '¿ya salió el dragón?',
      'qué dragón viene',
      '¿el dragón ya está?',
      'dragón?',
    ],
    { objective: 'dragon' },
  ),
  ...simple(
    'A',
    'objective_query',
    ['cuándo vuelve el barón', 'barón?', 'cuánto falta para el barón', 'cuándo sale el nashor'],
    { objective: 'baron' },
  ),
  ...simple(
    'A',
    'objective_query',
    ['¿cuánto falta para el heraldo?', 'heraldo cuándo', 'cuándo sale el heraldo'],
    { objective: 'herald' },
  ),
  ...simple(
    'A',
    'objective_query',
    [
      'cuándo salen los inhibidores',
      'cuándo reaparece el inhibidor',
      '¿cuándo vuelve el inhibidor?',
    ],
    { objective: 'inhibitor' },
  ),
  // ── Ruido: no entiende, no inventa (la IA responde, o se dice que no se sabe)
  ...simple('A', 'unknown', [
    'hola',
    'gracias',
    'qué hora es',
    'jinx está pusheando',
    'gastó flash',
    'ahri gastó flash',
    'vamos a ganar',
    'estoy tiltado',
    'el jungla está en top',
    'ward en el río',
    'jinx tiene muchas kills',
    'cuántas kills tengo',
  ]),
  // ── Negativos (decisión 262): hablan de rivales o del mapa pero sin verbo de hechizo ni objetivo: nunca una acción ni un temporizador
  ...simple('A', 'unknown', [
    'viene el jungla',
    'cuidado bot',
    'ojo con el jungla',
    'jinx está farmeando',
    'los de arriba están pusheando',
    'jinx flash',
    'qué lindo el flash de jinx',
    'jinx flas',
    'se viene gank',
    'el soporte está lejos',
    'vamos a pelear',
    'no tengo mana',
    'falta un ward',
    'qué linda partida',
    'me voy a base',
    'dale que ganamos',
    'ese malphite es un tanque',
    'garen está bajo de vida',
    'syndra está en la línea',
    'nami se fue a bot',
    'lee sin está en el río',
  ]),
  // ── Otro roster: nombres con apóstrofes y de dos palabras
  ...used('B', 'Wukong', 'flash', [
    'wukong gastó flash',
    'wukon gasto flash',
    'el jungla gastó flash',
    'wukong sin f',
  ]),
  ...used('B', 'Kai’Sa', 'flash', [
    'kaisa gasto flash',
    'kai sa sin f',
    'kaisa sin flash',
    'kai gastó flash',
    'el adc no tiene flash',
  ]),
  ...used('B', 'Cho’Gath', 'teleport', [
    'chogat gastó tp',
    'cho gath gastó tp',
    'chogath tepeó',
    'el top gastó tp',
  ]),
  ...used('B', 'Vel’Koz', 'flash', [
    'velkoz usó flash',
    'vel koz gastó flash',
    'bel kos gasto flash',
    'el mid gastó flash',
  ]),
  ...used('B', 'Renata Glasc', 'exhaust', [
    'renata gastó exhaust',
    'renata glasc gastó exhaust',
    'la renata usó extenuación',
  ]),
  ...used('B', 'Renata Glasc', 'flash', ['la renata sin f', 'el sup gastó flash']),
  ...query('B', 'Wukong', 'teleport', ['wukong tiene tp?', '¿el jungla tiene tp?']),
  ...query('B', 'Kai’Sa', 'flash', ['¿kaisa tiene flash?']),
  ...simple('B', 'build_question', ['qué me armo contra wukong'], { champion: 'Wukong' }),
  ...simple('B', 'matchup_question', ['cómo juego contra kaisa'], { champion: 'Kai’Sa' }),
  ...simple('B', 'objective_query', ['cuándo sale el dragón'], { objective: 'dragon' }),
  // ── Solo con IA (lenguaje libre): las reglas no lo cubren a propósito
  {
    text: 'el gordo de arriba se quedó sin el salto',
    roster: 'A',
    intent: 'spell_used',
    champion: 'Malphite',
    spell: 'flash',
    rules: false,
  },
  {
    text: 'la de la selva gastó el salto',
    roster: 'A',
    intent: 'spell_used',
    champion: 'Lee Sin',
    spell: 'flash',
    rules: false,
  },
  {
    text: 'el tirador rival ya no tiene el salto',
    roster: 'A',
    intent: 'spell_used',
    champion: 'Jinx',
    spell: 'flash',
    rules: false,
  },
  {
    text: 'la que juega en el medio quemó la curación',
    roster: 'A',
    intent: 'spell_used',
    champion: 'Syndra',
    spell: 'heal',
    rules: false,
  },
  {
    text: 'qué le compro a esa que pega con cohetes',
    roster: 'A',
    intent: 'build_question',
    champion: 'Jinx',
    rules: false,
  },
  {
    text: 'cómo le hago frente al mago del medio',
    roster: 'A',
    intent: 'matchup_question',
    champion: 'Syndra',
    rules: false,
  },
  ...simple(
    'A',
    'objective_query',
    ['cuándo respawnea el dragón elemental', 'cuándo renace el barón'],
    { objective: 'dragon' },
  ).slice(0, 1),
  ...simple('A', 'objective_query', ['cuándo renace el barón'], { objective: 'baron' }),
];
