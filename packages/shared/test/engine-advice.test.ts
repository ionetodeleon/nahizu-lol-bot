import { describe, expect, it } from 'vitest';
import type { ItemChoice, MetaProvider } from '../src';
import {
  allowedChoiceIds,
  buildAdvice,
  championRole,
  choiceErrors,
  eligibleFor,
  explain,
  itemFlags,
  passiveConflict,
  thresholdsFor,
  toItemRecommendation,
} from '../src';
import { CHAMPION_MAP, CHAMPS as C, INDEX, player, snapshot } from './helpers/catalog';

const base = { champions: CHAMPION_MAP, items: INDEX };
const foe = (c: keyof typeof C, ids: number[] = [], o = {}) =>
  player({ champ: C[c]!, ids, position: '', ...o });
const yone = (ids: number[] = [], extra = {}) =>
  player({ champ: C.Yone!, ids, position: 'middle', ...extra });
const apTeam = () => [
  foe('Karma'),
  foe('Evelynn', [3089]),
  foe('Syndra', [3089]),
  foe('Veigar'),
  foe('Lux'),
];
const adTankTeam = () => [
  foe('Darius', [3071]),
  foe('Sejuani', [3075]),
  foe('Zed', [3036]),
  foe('Caitlyn', [3031]),
  foe('Alistar', [3143]),
];
/** Yone con el core de la plantilla ya armado (Infinito, Acero, Dominik, Recordatorio): lo que sigue son situacionales. */
const CORE_DONE = [3031, 3047, 3036, 3033];
const topIds = (a: ReturnType<typeof buildAdvice>, n = 3) =>
  a.candidates.slice(0, n).map((c) => c.item.id);

describe('rol del campeón e ítems elegibles', () => {
  it('rol por clase y daño dominante', () => {
    expect(championRole(C.Yone)).toBe('ad');
    expect(championRole(C.Syndra)).toBe('ap');
    expect(championRole(C.Ornn)).toBe('tank');
    expect(championRole(C.Janna)).toBe('support');
    expect(championRole(undefined)).toBe('hybrid');
  });

  it('un campeón AD no recibe ítems solo-AP ni de soporte; un AP no recibe ítems solo-AD', () => {
    const f = (id: number) => itemFlags(INDEX.get(id)!);
    expect(eligibleFor('ad', f(3089))).toBe(false); // Rabadon
    expect(eligibleFor('ad', f(3157))).toBe(false); // Zhonya
    expect(eligibleFor('ad', f(3504))).toBe(false); // Pebetero Ardiente (soporte/AP, trae AttackSpeed)
    expect(eligibleFor('ad', f(3156))).toBe(true); // Maw (AD + RM)
    expect(eligibleFor('ap', f(3031))).toBe(false); // Filo del Infinito
    expect(eligibleFor('ap', f(3157))).toBe(true);
    expect(eligibleFor('tank', f(3075))).toBe(true);
    expect(eligibleFor('tank', f(3031))).toBe(false);
  });

  it('el candidato nunca es un ítem de otro campeón ni uno ya comprado ni uno excluido', () => {
    const a = buildAdvice({
      ...base,
      snapshot: snapshot(
        player({ champ: C.Syndra!, position: 'middle', ids: [3089] }),
        adTankTeam(),
      ),
      topN: 40,
    });
    const ids = a.candidates.map((c) => c.item.id);
    expect(ids).not.toContain(9001); // requiredChampion: Viktor
    expect(ids).not.toContain(3089); // ya lo tiene
    expect(ids).not.toContain(3041); // Mejai excluido
  });

  it('un componente con la misma pasiva NO excluye al ítem que se arma con él (Tiamat → hidras)', () => {
    expect(passiveConflict(INDEX.get(3074)!, [3077], INDEX)).toBe(false);
    expect(passiveConflict(INDEX.get(3748)!, [3077], INDEX)).toBe(false);
  });

  it('mejoras gratuitas de evento (cuestan lo mismo que su base) no son candidatas', () => {
    const a = buildAdvice({
      ...base,
      snapshot: snapshot(yone([3031]), adTankTeam(), { time: 900 }),
    });
    expect(a.boots.map((b) => b.item.id)).not.toContain(3174);
    expect(a.boots.map((b) => b.item.id)).toContain(3006); // la de por defecto del arquetipo
  });

  it('pasivas en conflicto: con Hidra Voraz no se recomienda Hidra Titánica', () => {
    expect(passiveConflict(INDEX.get(3748)!, [3074], INDEX)).toBe(true);
    expect(passiveConflict(INDEX.get(3748)!, [], INDEX)).toBe(false);
  });
});

describe('recomendación según la composición enemiga (Yone mid)', () => {
  it('contra mucho AP sube la resistencia mágica (Maw / Mercurial) y baja la armadura pura', () => {
    const a = buildAdvice({ ...base, snapshot: snapshot(yone(), apTeam()) });
    expect(a.threat.tags).toContain('ap_heavy');
    const ids = topIds(a, 4);
    expect(ids.some((id) => [3156, 3139].includes(id))).toBe(true);
    expect(
      a.candidates.find((c) => c.item.id === 3156)?.reasons.some((r) => r.code === 'vs_magic'),
    ).toBe(true);
    expect(a.candidates.find((c) => c.item.id === 3075)?.score ?? 0).toBeLessThan(
      a.candidates[0]!.score,
    );
  });

  it('contra AD/tanque sube la penetración de armadura y la armadura', () => {
    const a = buildAdvice({ ...base, snapshot: snapshot(yone(), adTankTeam()), topN: 10 });
    expect(a.threat.tags).toEqual(expect.arrayContaining(['ad_heavy', 'tanky']));
    const ids = topIds(a, 5);
    expect(ids.some((id) => [3071, 3036, 3033, 3814, 6695].includes(id))).toBe(true); // penetración
    expect(ids.some((id) => [6333, 3026].includes(id))).toBe(true); // armadura
    const penetrationReasons = a.candidates
      .slice(0, 6)
      .flatMap((c) => c.reasons.map((r) => r.code));
    expect(penetrationReasons).toContain('vs_armor');
    expect(penetrationReasons).toContain('vs_physical');
  });

  it('el motivo es una frase en español que menciona la causa', () => {
    // Con el core ya armado el próximo ítem es situacional y el motivo cita la composición enemiga.
    const ap = buildAdvice({
      ...base,
      snapshot: snapshot(yone(CORE_DONE), apTeam(), { time: 1800, gold: 4000 }),
    });
    expect(ap.build?.stage).toBe('situational');
    expect(ap.reason).toMatch(/mágico/);
    expect(ap.reason).not.toContain(ap.next!.item.name); // el nombre ya va de título en la UI
    expect(ap.reason.charAt(0)).toBe(ap.reason.charAt(0).toUpperCase());
    expect(ap.reason.endsWith('.')).toBe(true);
    expect(ap.reason.length).toBeLessThanOrEqual(400);
  });

  it('concordancia: un asesino "te puede matar", dos "te pueden matar"', () => {
    const textFor = (enemies: ReturnType<typeof foe>[]) => {
      const a = buildAdvice({
        ...base,
        snapshot: snapshot(yone(), enemies, { time: 300 }),
        topN: 40,
      });
      const ga = a.candidates.find((c) => c.item.id === 3026)!; // Ángel Guardián: anti-burst
      return explain({ ...ga, reasons: ga.reasons.filter((r) => r.code === 'vs_burst') }, a.threat);
    };
    expect(textFor([foe('Zed'), foe('Karma'), foe('Lux'), foe('Veigar'), foe('Syndra')])).toBe(
      'Zed te puede matar de golpe.',
    );
    expect(textFor([foe('Zed'), foe('Evelynn'), foe('Lux'), foe('Veigar'), foe('Syndra')])).toBe(
      'Zed y Evelynn te pueden matar de golpe.',
    );
  });

  it('mucha curación → prioriza heridas graves; escudos → Colmillo de Serpiente', () => {
    const heal = buildAdvice({
      ...base,
      snapshot: snapshot(yone(), [
        foe('Soraka'),
        foe('Warwick', [3074]),
        foe('Darius'),
        foe('Karma'),
        foe('Lux'),
      ]),
      topN: 40,
    });
    expect(heal.threat.tags).toContain('heavy_healing');
    expect(
      heal.candidates.find((c) => c.item.id === 3033)?.reasons.some((r) => r.code === 'vs_healing'),
    ).toBe(true);
  });

  it('un tanque no recibe el bono de "supervivencia contra burst" (ya es resistente)', () => {
    const t = buildAdvice({
      ...base,
      snapshot: snapshot(player({ champ: C.Ornn!, position: 'top' }), [
        foe('Zed'),
        foe('Karma'),
        foe('Lux'),
        foe('Veigar'),
        foe('Syndra'),
      ]),
      topN: 40,
    });
    expect(t.candidates.find((c) => c.item.id === 3031)).toBeUndefined(); // Filo del Infinito: puro daño, no es de tanque
    for (const c of t.candidates) expect(c.reasons.some((r) => r.code === 'vs_burst')).toBe(false);
  });
});

describe('próximo ítem, botas y plan de compra', () => {
  it('sin ítems y poco tiempo: primero un legendario; el plan usa el oro actual', () => {
    const a = buildAdvice({
      ...base,
      snapshot: snapshot(yone(), apTeam(), { gold: 1000, time: 300 }),
    });
    expect(a.next?.item.kind).toBe('legendary');
    expect(a.plan?.buyNow.length).toBeGreaterThan(0);
    expect(a.plan!.goldMissing).toBeGreaterThan(0);
    expect(a.path[0]).toBe(a.next!.item);
  });

  it('las botas son un aviso APARTE: nunca reemplazan al próximo ítem ni frenan la build', () => {
    const ap = buildAdvice({ ...base, snapshot: snapshot(yone(), apTeam(), { time: 700 }) });
    expect(ap.next?.item.kind).toBe('legendary');
    expect(ap.bootsHint?.item.item.id).toBe(3006); // por defecto del arquetipo (Grebas); Mercurio solo con control alto
    const ad = buildAdvice({ ...base, snapshot: snapshot(yone(), adTankTeam(), { time: 700 }) });
    expect(ad.next?.item.kind).toBe('legendary');
    expect(ad.bootsHint?.item.item.id).toBe(3006); // un solo tirador no justifica las Punteras
    const r = toItemRecommendation(ap, 700)!;
    expect(r.boots).toMatchObject({ itemId: 3006, affordable: false });
    expect(r.nextItemId).toBe(ap.next!.item.id);
    expect(r.nextItemId).not.toBe(3006);
  });

  it('el aviso de botas aparece pasados los 10 min o con el primer legendario; antes no molesta', () => {
    const early = buildAdvice({ ...base, snapshot: snapshot(yone(), apTeam(), { time: 400 }) });
    expect(early.bootsHint).toBeNull();
    const withLegendary = buildAdvice({
      ...base,
      snapshot: snapshot(yone([3031]), apTeam(), { time: 400 }),
    });
    // Con el primer legendario el siguiente paso de la estructura SON las botas (etapa "boots").
    expect(withLegendary.build?.stage).toBe('boots');
    expect(withLegendary.next?.item.kind).toBe('boots');
  });

  it('con botas (de cualquier nivel, o mejoradas por una misión de rol) ya no se sugieren', () => {
    for (const boots of [
      3047, 3006, 3172 /* mejora de misión de rol: existe en el catálogo pero no es comprable */,
    ]) {
      const a = buildAdvice({
        ...base,
        snapshot: snapshot(yone([3031, boots]), apTeam(), { time: 1200 }),
      });
      expect(a.boots, `botas ${boots}`).toEqual([]);
      expect(a.bootsHint).toBeNull();
      expect(a.next?.item.kind).toBe('legendary');
    }
  });

  it('las botas básicas no cuentan como "ya tengo botas" (se espera la mejora)', () => {
    const a = buildAdvice({
      ...base,
      snapshot: snapshot(yone([3031, 1001]), apTeam(), { time: 1200 }),
    });
    expect(a.build?.stage).toBe('boots');
    expect(a.next?.item.kind).toBe('boots');
    expect(a.next?.item.id).not.toBe(1001);
  });

  it('el amuleto no ocupa espacio y un séptimo ítem (espacio extra) no rompe el plan', () => {
    // 6 ítems + amuleto en el slot 6
    const ids = [3031, 3047, 3089, 3157, 3135, 3102];
    const six = buildAdvice({
      ...base,
      snapshot: snapshot(yone([...ids, 3340]), apTeam(), { gold: 5000, time: 1500 }),
    });
    expect(six.next).not.toBeNull();
    // 7 ítems sin contar el amuleto (espacio extra de una misión): capacidad ajustada, sigue recomendando
    const seven = buildAdvice({
      ...base,
      snapshot: snapshot(yone([...ids, 3156, 3340]), apTeam(), { gold: 5000, time: 1500 }),
    });
    expect(seven.next).not.toBeNull();
  });

  it('el progreso de componentes evita cambiar de objetivo: con Picacha + Rubí sigue Cuchilla Oscura', () => {
    const a = buildAdvice({
      ...base,
      snapshot: snapshot(yone([1037, 1028]), adTankTeam(), { gold: 600, time: 400 }),
    });
    expect(a.next?.item.id).toBe(3071);
    expect(a.next?.reasons.some((r) => r.code === 'progress')).toBe(true);
    expect(a.plan?.ownedComponents.map((i) => i.id).sort()).toEqual([1028, 1037]);
  });

  it('es determinístico: mismo estado, misma recomendación', () => {
    const s = snapshot(yone(), apTeam());
    expect(
      buildAdvice({ ...base, snapshot: s }).candidates.map((c) => [c.item.id, c.score]),
    ).toEqual(buildAdvice({ ...base, snapshot: s }).candidates.map((c) => [c.item.id, c.score]));
  });

  it('la ruta no repite ítems ni mete ítems con la misma pasiva', () => {
    const a = buildAdvice({ ...base, snapshot: snapshot(yone(), adTankTeam()), topN: 40 });
    const ids = a.path.map((i) => i.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.includes(3074) && ids.includes(3748)).toBe(false);
  });
});

describe('modos de juego', () => {
  it('herramienta de práctica: recomienda con la build de la Grieta', () => {
    const a = buildAdvice({
      ...base,
      snapshot: snapshot(yone(), apTeam(), { mode: 'PRACTICETOOL' }),
    });
    expect(a.supported).toBe(true);
    expect(a.next).not.toBeNull();
  });

  it('ARAM recomienda con los umbrales de ARAM; los modos sin soporte y sin jugador activo no rompen', () => {
    const aram = buildAdvice({
      ...base,
      snapshot: snapshot(yone(), apTeam(), { mode: 'ARAM', map: 12 }),
    });
    expect(aram.supported).toBe(true);
    expect(aram.threat.mode).toBe('ARAM');
    expect(
      buildAdvice({ ...base, snapshot: snapshot(yone(), apTeam(), { mode: 'TUTORIAL' }) })
        .supported,
    ).toBe(false);
    const s = snapshot(yone(), apTeam());
    s.players = s.players.map((p) => ({ ...p, isActive: false }));
    expect(buildAdvice({ ...base, snapshot: s }).supported).toBe(false);
  });
});

describe('ARAM', () => {
  it('el sustain suma solo en ARAM (y se explica); los umbrales de ARAM son más sensibles al control', () => {
    const reasons = (mode: string) =>
      buildAdvice({
        ...base,
        snapshot: snapshot(yone(), apTeam(), { mode, map: mode === 'ARAM' ? 12 : 11 }),
      }).candidates.flatMap((c) => c.reasons.map((r) => r.code));
    expect(reasons('ARAM')).toContain('aram_sustain');
    expect(reasons('CLASSIC')).not.toContain('aram_sustain');
    expect(thresholdsFor('ARAM').heavyCc).toBeLessThan(thresholdsFor('CLASSIC').heavyCc);
    expect(thresholdsFor('KIWI')).toBe(thresholdsFor('ARAM'));
  });
});

describe('meta enchufable', () => {
  const metaFor = (
    stats: Record<number, { winrate: number; games: number; reliable: boolean }>,
  ): MetaProvider => ({
    itemStat: (id) => stats[id],
  });

  it('un ítem con winrate alto y muestra confiable sube; sin muestra suficiente se ignora', () => {
    const s = snapshot(yone(), apTeam());
    const none = buildAdvice({ ...base, snapshot: s, topN: 40 });
    const reliable = buildAdvice({
      ...base,
      snapshot: s,
      topN: 40,
      meta: metaFor({ 3156: { winrate: 0.62, games: 400, reliable: true } }),
    });
    const unreliable = buildAdvice({
      ...base,
      snapshot: s,
      topN: 40,
      meta: metaFor({ 3156: { winrate: 0.9, games: 3, reliable: false } }),
    });
    const score = (a: typeof none) => a.candidates.find((c) => c.item.id === 3156)!.score;
    expect(score(reliable)).toBeGreaterThan(score(none));
    expect(score(unreliable)).toBe(score(none));
    const meta = reliable.candidates
      .find((c) => c.item.id === 3156)!
      .reasons.find((r) => r.code === 'meta');
    expect(meta).toMatchObject({ detail: 0.62, detail2: 400 });
  });

  it('en situacionales el motivo cita winrate y partidas; la meta no puede tapar una amenaza clara', () => {
    const s = snapshot(yone(CORE_DONE), apTeam(), { time: 1800, gold: 4000 });
    const a = buildAdvice({
      ...base,
      snapshot: s,
      topN: 40,
      meta: metaFor({ 3156: { winrate: 0.7, games: 900, reliable: true } }),
    });
    expect(a.build?.stage).toBe('situational');
    expect(a.next?.item.id).toBe(3156);
    expect(a.reason).toMatch(/70% de victorias en 900 partidas/);
    // La meta aporta como máximo +18: Sterak con 70% de winrate no desplaza a lo que contrarresta el daño mágico.
    const b = buildAdvice({
      ...base,
      snapshot: s,
      topN: 40,
      meta: metaFor({ 3053: { winrate: 0.7, games: 900, reliable: true } }),
    });
    expect(b.next?.item.id).not.toBe(3053);
  });
});

describe('toItemRecommendation', () => {
  it('arma el formato que viaja a la UI (ids, oro que falta, fuente heurística)', () => {
    const a = buildAdvice({
      ...base,
      snapshot: snapshot(yone(), apTeam(), { gold: 1300, time: 300 }),
    });
    const r = toItemRecommendation(a, 300)!;
    expect(r).toMatchObject({ nextItemId: a.next!.item.id, source: 'heuristic', gameTime: 300 });
    expect(r.pathIds[0]).toBe(r.nextItemId);
    expect(r.buyNowIds).toEqual(a.plan!.buyNow.map((i) => i.id));
    expect(r.goldMissing).toBe(a.plan!.goldMissing);
    expect(r.completionCost).toBe(a.plan!.completionCost);
    expect(r.completionCost - 1300).toBeCloseTo(r.goldMissing, 5);
    expect(r.confidence).toBeGreaterThan(0);
    expect(r.confidence).toBeLessThanOrEqual(0.7);
  });
});

describe('elección del LLM (solo entre las opciones de la etapa de la build)', () => {
  const snap = () => snapshot(yone(CORE_DONE), apTeam(), { gold: 4000, time: 1800 });
  const choiceOf = (nextItemId: number, over: Partial<ItemChoice> = {}): ItemChoice => ({
    nextItemId,
    pathIds: [],
    reason: 'Porque sí, y hay mucho daño mágico.',
    confidence: 0.8,
    ...over,
  });

  it('los ids permitidos son exactamente las opciones de la etapa (no todo el catálogo)', () => {
    const a = buildAdvice({ ...base, snapshot: snap(), topN: 8 });
    const allowed = allowedChoiceIds(a);
    expect(a.build?.stage).toBe('situational');
    expect(allowed).toEqual(a.build!.options.map((o) => o.item.id));
    expect(allowed.length).toBeGreaterThanOrEqual(2);
    expect(allowed.length).toBeLessThanOrEqual(6);
    expect(allowed).not.toContain(9001); // ítem de otro campeón
    for (const id of CORE_DONE) expect(allowed).not.toContain(id); // ya lo tiene
    // En la etapa de core la estructura manda: con el inventario vacío todo son iniciales, nada de legendarios.
    const start = buildAdvice({ ...base, snapshot: snapshot(yone(), apTeam(), { time: 0 }) });
    expect(start.build?.stage).toBe('starting');
    expect(allowedChoiceIds(start).every((id) => INDEX.get(id)?.kind !== 'legendary')).toBe(true);
  });

  it('una elección válida cambia el próximo ítem, trae su motivo y fuente "llm", y el plan de compra se recalcula para ese ítem', () => {
    const heuristic = buildAdvice({ ...base, snapshot: snap(), topN: 8 });
    const other = heuristic.build!.options.find((c) => c !== heuristic.next)!.item;
    const a = buildAdvice({
      ...base,
      snapshot: snap(),
      topN: 8,
      choice: choiceOf(other.id, { reason: 'Elijo este por el daño mágico.', confidence: 0.9 }),
    });
    expect(a.next?.item.id).toBe(other.id);
    expect(a.source).toBe('llm');
    expect(a.reason).toBe('Elijo este por el daño mágico.');
    expect(a.confidence).toBe(0.9);
    expect(a.plan?.targetId).toBe(other.id);
    const r = toItemRecommendation(a, 1800)!;
    expect(r).toMatchObject({ source: 'llm', nextItemId: other.id, stage: 'situational' });
    expect(r.pathIds[0]).toBe(other.id);
  });

  it('una elección fuera de la lista se IGNORA: queda la heurística, nunca un id inventado', () => {
    const a = buildAdvice({ ...base, snapshot: snap(), topN: 8, choice: choiceOf(999_999) });
    const plain = buildAdvice({ ...base, snapshot: snap(), topN: 8 });
    expect(a.source).toBe('heuristic');
    expect(a.next?.item.id).toBe(plain.next?.item.id);
    expect(a.reason).toBe(plain.reason);
  });

  it('un ítem ya comprado o de otro campeón tampoco es elegible aunque el LLM lo nombre', () => {
    const a = buildAdvice({ ...base, snapshot: snap(), choice: choiceOf(3031) }); // Infinito, que ya tiene
    expect(a.source).toBe('heuristic');
    expect(buildAdvice({ ...base, snapshot: snap(), choice: choiceOf(9001) }).source).toBe(
      'heuristic',
    );
  });

  it('la ruta respeta el orden del LLM, sin repetidos ni ítems con pasiva en conflicto, y se completa con el motor', () => {
    const h = buildAdvice({ ...base, snapshot: snap(), topN: 40 });
    const opts = h.build!.options.map((o) => o.item.id);
    const [a1, a2] = [opts[1]!, opts[0]!];
    const a3 = h.candidates.map((c) => c.item.id).find((id) => !opts.includes(id))!;
    const a = buildAdvice({
      ...base,
      snapshot: snap(),
      topN: 40,
      choice: choiceOf(a1, { pathIds: [a2, a3, a2] }),
    });
    expect(a.path.slice(0, 2).map((i) => i.id)).toEqual([a1, a2]);
    expect(new Set(a.path.map((i) => i.id)).size).toBe(a.path.length);
    expect(a.path.length).toBeGreaterThan(2);
  });

  it('choiceErrors describe cada problema (id fuera de lista, ruta con ids fuera de lista o repetidos)', () => {
    expect(choiceErrors(choiceOf(1, { pathIds: [2] }), [1, 2, 3])).toEqual([]);
    expect(choiceErrors(choiceOf(9), [1, 2, 3])[0]).toMatch(/nextItemId 9 no está/);
    expect(choiceErrors(choiceOf(1, { pathIds: [2, 7] }), [1, 2, 3])).toEqual([
      expect.stringMatching(/pathIds contiene 7/),
    ]);
    expect(choiceErrors(choiceOf(1, { pathIds: [2, 2] }), [1, 2, 3])).toEqual([
      expect.stringMatching(/repetidos/),
    ]);
  });
});
