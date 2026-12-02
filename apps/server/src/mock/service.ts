import { parseChampSelectSession } from '../lcu/champ-select';
import { parseAllGameData } from '../liveclient/parse';
import type { GamePipeline } from '../pipeline';
import type { StateStore } from '../state';
import type { Scenario } from './fixture';

export interface MockServiceOptions {
  state: StateStore;
  pipeline: GamePipeline;
  scenario: Scenario;
  /** 1 = tiempo real de las grabaciones; 2 = el doble de rápido. */
  speed: number;
  loop: boolean;
  log: { info(o: object | string, m?: string): void; warn(o: object | string, m?: string): void };
  /** Pausas fijas entre etapas (ms, sin escalar por speed → sí se escalan). */
  pauses?: { lobby: number; loading: number; endOfGame: number };
}

/**
 * Reproduce un escenario grabado como si fuera en vivo: lobby → champ select → cargando → partida → fin.
 * Usa el MISMO pipeline que el modo real (parser, diff, estado, WS).
 */
export class MockService {
  private stopped = true;
  private wake: (() => void) | undefined;
  private loopPromise: Promise<void> | undefined;

  constructor(private readonly opts: MockServiceOptions) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.loopPromise = this.run();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    this.wake?.();
    await this.loopPromise;
  }

  /** Resuelve cuando termina la reproducción (sin loop) o al detener. */
  done(): Promise<void> {
    return this.loopPromise ?? Promise.resolve();
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      if (this.stopped) return resolve();
      const t = setTimeout(resolve, Math.max(0, ms / this.opts.speed));
      this.wake = () => {
        clearTimeout(t);
        resolve();
      };
    });
  }

  private async run(): Promise<void> {
    do {
      await this.playOnce();
    } while (this.opts.loop && !this.stopped);
  }

  private async playOnce(): Promise<void> {
    const { state, pipeline, scenario, log } = this.opts;
    const pauses = this.opts.pauses ?? { lobby: 2500, loading: 3000, endOfGame: 5000 };
    log.info({ scenario: scenario.name, speed: this.opts.speed }, 'MOCK: arranca la reproducción');

    state.setConnection('lcu', 'connected');
    state.setConnection('liveApi', 'idle');
    state.setSummoner({
      summonerId: 1,
      puuid: 'mock',
      gameName: 'Mock',
      tagLine: 'LAS',
      summonerLevel: 100,
    });
    state.setPhase('Lobby');
    await this.sleep(pauses.lobby);

    if (scenario.champSelect && !this.stopped) {
      state.setPhase('ChampSelect');
      let last = 0;
      for (const frame of scenario.champSelect.frames) {
        await this.sleep(frame.atMs - last);
        last = frame.atMs;
        if (this.stopped) return;
        state.setChampSelect(parseChampSelectSession(frame.session) ?? null);
      }
      await this.sleep(1500);
      state.setChampSelect(null);
    }

    if (scenario.live && !this.stopped) {
      state.setPhase('GameStart');
      state.setConnection('liveApi', 'connecting');
      await this.sleep(pauses.loading);
      if (this.stopped) return;
      state.setPhase('InProgress');
      let last = 0;
      for (const frame of scenario.live.frames) {
        await this.sleep(frame.atMs - last);
        last = frame.atMs;
        if (this.stopped) return;
        const snapshot = parseAllGameData(frame.allgamedata, pipeline.championResolver());
        if (!snapshot) continue;
        state.setConnection('liveApi', 'connected');
        pipeline.push(snapshot);
      }
      pipeline.reset();
      state.setConnection('liveApi', 'idle');
      state.setPhase('EndOfGame');
      await this.sleep(pauses.endOfGame);
    }
    if (this.opts.loop && !this.stopped) state.setPhase('Lobby');
    log.info({ scenario: scenario.name }, 'MOCK: terminó la reproducción');
  }
}
