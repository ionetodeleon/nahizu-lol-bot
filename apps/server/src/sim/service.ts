import type { DdragonLocaleData, Item } from '@lolcoach/shared';
import type { GamePipeline } from '../pipeline';
import type { StateStore } from '../state';
import {
  applyAction,
  applyFrame,
  championLookup,
  frameIndexAt,
  initialState,
  stateAt,
  toChampSelect,
  toSnapshot,
  type GState,
  type SimAction,
} from './engine';
import type { FakeLcu } from './fake-lcu';
import {
  listScenarios,
  loadSimScenario,
  parseScenario,
  type ScenarioInfo,
  type SimScenario,
} from './scenario';

export type SimPhase = 'Lobby' | 'ChampSelect' | 'InProgress' | 'EndOfGame';

export interface SimStatus {
  scenarios: ScenarioInfo[];
  scenario: { name: string; title: string; description?: string; bug?: string };
  json: string;
  phase: SimPhase;
  playing: boolean;
  speed: number;
  /** Partida: segundo actual, primer y último cuadro, y el índice del cuadro vigente. */
  game: {
    t: number;
    start: number;
    end: number;
    frame: number;
    frames: number;
    gold: number;
    note: string | null;
  } | null;
  /** Champ select: paso vigente y cuántos hay. */
  champSelect: { step: number; steps: number; t: number } | null;
  enemies: Array<{
    champion: string;
    items: number[];
    level: number;
    kills: number;
    deaths: number;
  }>;
  me: { champion: string; items: number[]; level: number };
  lcu: ReturnType<FakeLcu['snapshot']>;
}

export interface SimOptions {
  state: StateStore;
  pipeline: GamePipeline;
  data: () => DdragonLocaleData | undefined;
  dir: string;
  initial: string;
  lcu: FakeLcu;
  log: { info(o: object | string, m?: string): void; warn(o: object | string, m?: string): void };
  /** Milisegundos reales por tick (por defecto 500). */
  tickMs?: number;
}

/**
 * Simulador: reproduce un escenario (`fixtures/scenarios`) por el MISMO pipeline que el juego real, con controles de fase, tiempo y eventos.
 * Lo maneja la página `/dev` por `/api/dev/*`. No toca el cliente real.
 */
export class SimService {
  private sc!: SimScenario;
  private json = '';
  private phase: SimPhase = 'Lobby';
  private playing = false;
  private speed = 8;
  private cur!: GState;
  private csT = 0;
  private csStep = 0;
  private timer: NodeJS.Timeout | undefined;
  private lastFrameIdx = -1;

  constructor(private readonly o: SimOptions) {
    const all = listScenarios(o.dir);
    const first = all.find((s) => s.name === o.initial)?.name ?? all[0]?.name;
    if (first) this.load(first);
    else this.install(parseScenario(EMPTY));
  }

  private get tickMs(): number {
    return this.o.tickMs ?? 500;
  }

  start(): void {
    const { state } = this.o;
    state.setConnection('lcu', 'connected');
    state.setConnection('liveApi', 'idle');
    state.setSummoner({
      summonerId: 1,
      puuid: 'sim',
      gameName: 'Simulador',
      tagLine: 'LAS',
      summonerLevel: 100,
      profileIconId: 29,
    });
    this.setPhase('Lobby');
    this.timer = setInterval(() => this.tick(), this.tickMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }

  // ── datos
  private find() {
    return championLookup(this.o.data()?.champions ?? []);
  }
  private items(): ReadonlyMap<number, Item> {
    return new Map((this.o.data()?.items ?? []).map((i) => [i.id, i]));
  }

  // ── escenarios
  private install(sc: SimScenario, json?: string): void {
    this.sc = sc;
    this.json = json ?? JSON.stringify(sc, null, 2);
    this.cur = initialState(sc);
    this.csStep = 0;
    this.csT = 0;
    this.lastFrameIdx = -1;
    this.playing = false;
    this.o.pipeline.reset();
    this.o.state.setChampSelect(null);
    this.phase = 'Lobby';
    this.o.state.setPhase('Lobby');
  }

  /** Carga un escenario del disco por nombre. */
  load(name: string): void {
    const sc = loadSimScenario(this.o.dir, name);
    this.install(sc);
    this.o.log.info({ scenario: name }, 'SIM: escenario cargado');
  }

  /** Carga el JSON del editor. Lanza con el motivo si no es válido (la UI lo muestra). */
  loadJson(text: string): void {
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch (err) {
      throw new Error(`JSON inválido: ${err instanceof Error ? err.message : String(err)}`, {
        cause: err,
      });
    }
    const sc = parseScenario(raw);
    this.install(sc, text);
  }

  // ── fases
  setPhase(phase: SimPhase): void {
    const { state, pipeline } = this.o;
    this.phase = phase;
    this.playing = false;
    if (phase !== 'InProgress') {
      pipeline.reset();
      state.setConnection('liveApi', 'idle');
    }
    if (phase === 'Lobby' || phase === 'EndOfGame') state.setChampSelect(null);
    state.setPhase(phase);
    if (phase === 'ChampSelect') {
      this.csT = 0;
      this.csStep = 0;
      this.pushChampSelect();
    }
    if (phase === 'InProgress') {
      state.setChampSelect(null);
      const start = this.sc.game?.frames[0]?.t ?? 0;
      this.seek(start);
      state.setConnection('liveApi', 'connected');
    }
  }

  private pushChampSelect(): void {
    const step = this.sc.champSelect?.steps[this.csStep];
    if (!step) return;
    this.o.state.setChampSelect(toChampSelect(this.sc, step, this.find()));
  }

  /** Va al paso n del champ select (para probar a mano). */
  setChampSelectStep(n: number): void {
    const steps = this.sc.champSelect?.steps ?? [];
    this.csStep = Math.max(0, Math.min(steps.length - 1, n));
    this.csT = steps[this.csStep]?.atSec ?? 0;
    if (this.phase !== 'ChampSelect') this.setPhase('ChampSelect');
    this.pushChampSelect();
  }

  // ── tiempo
  play(): void {
    this.playing = true;
  }
  pause(): void {
    this.playing = false;
  }
  setSpeed(x: number): void {
    this.speed = Math.max(0.5, Math.min(60, x));
  }

  /** Salta a un segundo de la partida: se recalcula todo desde los cuadros (se pierde lo tocado a mano) y el diff arranca limpio. */
  seek(t: number): void {
    const frames = this.sc.game?.frames ?? [];
    const end = frames.at(-1)?.t ?? 0;
    const at = Math.max(0, Math.min(end, t));
    this.cur = stateAt(this.sc, at);
    this.lastFrameIdx = frameIndexAt(this.sc, at);
    this.o.pipeline.reset();
    this.pushGame();
  }

  /** Avanza hasta el segundo `t` aplicando cada cuadro por el camino, SIN reiniciar (como una partida real). Hacia atrás recalcula. */
  advanceTo(t: number): void {
    const frames = this.sc.game?.frames ?? [];
    if (t <= this.cur.t) return this.seek(t);
    frames.forEach((f, i) => {
      if (i > this.lastFrameIdx && f.t <= t) {
        this.cur = applyFrame(this.cur, f);
        this.lastFrameIdx = i;
        this.pushGame();
      }
    });
    this.cur = { ...this.cur, t };
    this.pushGame();
  }

  /**
   * Cuadro anterior/siguiente (delta = −1 o +1). Avanzar aplica el cuadro SIN reiniciar el pipeline (como en una partida real: se ven los eventos y
   * la recomendación mantiene su historia); retroceder recalcula todo desde los cuadros.
   */
  stepFrame(delta: number): void {
    const frames = this.sc.game?.frames ?? [];
    if (frames.length === 0) return;
    const i = Math.max(0, Math.min(frames.length - 1, this.lastFrameIdx + delta));
    if (delta > 0 && i > this.lastFrameIdx && this.lastFrameIdx >= 0) {
      this.cur = applyFrame(this.cur, frames[i]!);
      this.lastFrameIdx = i;
      this.pushGame();
      return;
    }
    this.seek(frames[i]!.t);
  }

  private pushGame(): void {
    if (this.phase !== 'InProgress') return;
    const data = this.o.data();
    if (!data) return;
    this.o.pipeline.push(toSnapshot(this.sc, this.cur, this.find()));
  }

  private tick(): void {
    if (!this.playing) return;
    const dt = (this.tickMs / 1000) * this.speed;
    if (this.phase === 'ChampSelect') {
      this.csT += dt;
      const steps = this.sc.champSelect?.steps ?? [];
      let n = this.csStep;
      steps.forEach((s, i) => {
        if (s.atSec <= this.csT) n = i;
      });
      if (n !== this.csStep) {
        this.csStep = n;
        this.pushChampSelect();
      }
      return;
    }
    if (this.phase !== 'InProgress') return;
    const frames = this.sc.game?.frames ?? [];
    const end = frames.at(-1)?.t ?? 0;
    const t = Math.min(end, this.cur.t + dt);
    let next = { ...this.cur, t };
    frames.forEach((f, i) => {
      if (i > this.lastFrameIdx && f.t <= t) {
        next = applyFrame(next, f);
        this.lastFrameIdx = i;
      }
    });
    this.cur = { ...next, t };
    this.pushGame();
    if (t >= end) this.playing = false;
  }

  // ── eventos a mano
  act(action: SimAction): void {
    if (this.phase !== 'InProgress')
      throw new Error('Los eventos se aplican durante la partida (fase En juego).');
    this.cur = applyAction(this.cur, action, this.items());
    this.pushGame();
  }

  setWindowMode(m: 'fullscreen' | 'windowed' | 'borderless' | null): void {
    this.o.lcu.setWindowMode(m);
  }

  resetLcu(): void {
    this.o.lcu.reset();
  }

  // ── estado para la UI
  status(): SimStatus {
    const find = this.find();
    const frames = this.sc.game?.frames ?? [];
    const idx = this.lastFrameIdx;
    const cName = (q: string) => find(q)?.name ?? q;
    return {
      scenarios: listScenarios(this.o.dir),
      scenario: {
        name: this.sc.name,
        title: this.sc.title,
        ...(this.sc.description ? { description: this.sc.description } : {}),
        ...(this.sc.bug ? { bug: this.sc.bug } : {}),
      },
      json: this.json,
      phase: this.phase,
      playing: this.playing,
      speed: this.speed,
      game: this.sc.game
        ? {
            t: this.cur.t,
            start: frames[0]?.t ?? 0,
            end: frames.at(-1)?.t ?? 0,
            frame: idx,
            frames: frames.length,
            gold: this.cur.gold,
            note: frames[idx]?.note ?? null,
          }
        : null,
      champSelect: this.sc.champSelect
        ? { step: this.csStep, steps: this.sc.champSelect.steps.length, t: this.csT }
        : null,
      enemies: this.sc.enemies.map((u, i) => ({
        champion: cName(u.champion),
        items: this.cur.enemies[i]?.items ?? [],
        level: this.cur.enemies[i]?.level ?? 1,
        kills: this.cur.enemies[i]?.kills ?? 0,
        deaths: this.cur.enemies[i]?.deaths ?? 0,
      })),
      me: {
        champion: cName(this.sc.me.champion),
        items: this.cur.me.items,
        level: this.cur.me.level,
      },
      lcu: this.o.lcu.snapshot(),
    };
  }
}

const EMPTY = {
  name: 'vacio',
  title: 'Sin escenarios',
  me: { champion: 'Yone', position: 'middle' },
};
