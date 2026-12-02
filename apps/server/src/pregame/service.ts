import {
  type ChampSelectState,
  type ClientCommand,
  type PreGameRecommendation,
  type Settings,
} from '@lolcoach/shared';
import { buildPreGame, type PreGameData, type PreGameDeps, type RuneCandidate } from './builder';
import { ClientImporter, type ClientApi } from './importer';
import type { RuneAdvisor } from './rune-advisor';
import type { StateStore } from '../state';

export interface PreGameServiceOptions {
  state: StateStore;
  deps: PreGameDeps;
  data: () => PreGameData | undefined;
  settings: { get(): Settings; update(patch: unknown): Settings };
  /** Cliente de LoL conectado (o `null`). */
  client: () => ClientApi | null;
  runeAdvisor?: RuneAdvisor | undefined;
  log: { info(o: object, m?: string): void; warn(o: object, m?: string): void };
  now?: () => number;
}

/**
 * Champ select → recomendación de runas/hechizos/item set, y su importación al cliente: manual ("Importar todo" o por partes) o automática
 * al bloquear campeón (solo si el usuario lo confirmó). Solo recomienda e importa: no automatiza ninguna acción del juego.
 */
export class PreGameService {
  private cs: ChampSelectState | null = null;
  private current: PreGameRecommendation | null = null;
  private candidates: RuneCandidate[] = [];
  private lastKey = '';
  private autoDoneFor: number | null = null;
  private busy = false;

  constructor(private readonly o: PreGameServiceOptions) {}

  get recommendation(): PreGameRecommendation | null {
    return this.current;
  }

  /** Se llama en cada actualización del champ select (`null` = salió). */
  onChampSelect(cs: ChampSelectState | null): void {
    this.cs = cs;
    if (!cs) {
      this.autoDoneFor = null;
      this.lastKey = '';
      if (this.current) this.publish(null);
      return;
    }
    this.recompute();
    void this.maybeAutoImport().catch((err) =>
      this.safeLog('warn', { err: String(err) }, 'Auto-importar: falló'),
    );
  }

  /** Cambió un setting que afecta el resultado (la tecla de Destello). */
  onSettings(): void {
    this.lastKey = '';
    this.recompute();
  }

  /** Recalcula (y publica) solo si cambió algo relevante: campeón, rol, enemigos visibles o la tecla de Destello. */
  refresh(): void {
    this.lastKey = '';
    this.recompute();
  }

  private recompute(): void {
    try {
      this.recomputeUnsafe();
    } catch (err) {
      this.safeLog('warn', { err: String(err) }, 'Champ select: no pude calcular la recomendación');
    }
  }

  private recomputeUnsafe(): void {
    const cs = this.cs;
    const data = this.o.data();
    if (!cs || !data || !cs.myChampionId) {
      if (this.current) this.publish(null);
      return;
    }
    const flashKey = this.o.settings.get().flashKey;
    const enemies = cs.theirTeam
      .map((p) => p.championId)
      .filter((id) => id > 0)
      .sort((a, b) => a - b);
    const key = JSON.stringify([
      cs.myChampionId,
      cs.myPosition,
      enemies,
      flashKey,
      cs.laneOpponents?.map((l) => l.championId),
    ]);
    const llm = this.o.runeAdvisor?.choiceFor(key);
    const full = `${key}|${llm?.index ?? ''}`;
    if (full === this.lastKey) return;
    this.lastKey = full;
    const built = buildPreGame({
      cs,
      flashKey,
      data,
      deps: this.o.deps,
      runeIndex: llm?.index,
      llmReason: llm?.reason,
    });
    if (!built) {
      if (this.current) this.publish(null);
      return;
    }
    this.candidates = built.candidates;
    this.publish(built.rec);
    // El LLM elige entre páginas completas de la meta; al responder se recalcula.
    if (built.candidates.length >= 2 && this.o.runeAdvisor) {
      const names = new Map(
        data.runes.flatMap((t) => t.slots.flat().map((r) => [r.id, r.name] as const)),
      );
      const champ = (id: number | null) =>
        id ? (data.champions.find((c) => c.key === id)?.name ?? null) : null;
      this.o.runeAdvisor.request(key, built.candidates, {
        champion: built.rec.championName,
        role: built.rec.position,
        opponent: champ(built.rec.opponentChampionId),
        enemies: enemies.map((id) => champ(id) ?? String(id)),
        names: (id) => names.get(id) ?? String(id),
      });
    }
  }

  private publish(rec: PreGameRecommendation | null): void {
    this.current = rec;
    this.o.state.setPreGame(rec);
  }

  /** Comandos de la UI. */
  command(cmd: ClientCommand): void {
    if (cmd.type === 'import')
      void this.run(cmd.what, false); // `run` nunca lanza
    else if (cmd.type === 'set_auto_import') this.setAutoImport(cmd.enabled, cmd.confirmed);
  }

  private setAutoImport(enabled: boolean, confirmed: boolean): void {
    if (enabled && !confirmed) {
      this.notify(false, 'Para activar la importación automática hay que confirmarlo.', true);
      return;
    }
    this.o.settings.update({ autoImport: enabled });
    this.o.log.info({ enabled }, 'Importación automática al bloquear campeón');
  }

  private async maybeAutoImport(): Promise<void> {
    const cs = this.cs;
    if (!cs || !cs.myChampionLocked || !cs.myChampionId) return;
    if (!this.o.settings.get().autoImport) return;
    if (this.autoDoneFor === cs.myChampionId) return;
    if (!this.current || this.current.championId !== cs.myChampionId) return;
    this.autoDoneFor = cs.myChampionId; // una sola vez por campeón bloqueado
    await this.run('all', true);
  }

  private async run(what: 'runes' | 'spells' | 'itemset' | 'all', auto: boolean): Promise<void> {
    // Nada de lo que pase acá puede salir como excepción: se corre con `void` desde comandos y eventos, y un rechazo mataría el proceso.
    try {
      const rec = this.current;
      if (!rec)
        return this.notify(
          false,
          'Todavía no tengo una recomendación para importar (elegí un campeón).',
          auto,
        );
      const api = this.o.client();
      if (!api)
        return this.notify(false, 'El cliente de LoL no está conectado: no puedo importar.', auto);
      if (this.busy) return;
      this.busy = true;
      try {
        const importer = new ClientImporter(api, this.o.now);
        const summonerId = this.o.state.summoner?.summonerId ?? null;
        const result =
          what === 'all'
            ? await importer.all(rec, summonerId, auto)
            : await importer.one(what, rec, summonerId, auto);
        this.o.state.setImportResult(result);
        // Se llama sobre `this.o.log` (los métodos de pino necesitan su `this`: desreferenciarlos tira "Cannot read properties of undefined").
        const spells = result.parts.find((p) => p.spells)?.spells;
        const info = {
          what,
          auto,
          message: result.message,
          ...(spells ? { spells, flashKey: rec.flashKey } : {}),
        };
        if (result.ok) this.o.log.info(info, 'Importación');
        else this.o.log.warn(info, 'Importación');
      } finally {
        this.busy = false;
      }
    } catch (err) {
      this.safeLog(
        'warn',
        { what, auto, err: String(err) },
        'Importación: falló de forma inesperada',
      );
      try {
        this.notify(
          false,
          'La importación falló de forma inesperada. Revisá el log del server.',
          auto,
        );
      } catch {
        /* sin aviso: ya quedó en el log */
      }
    }
  }

  /** Loguea sin lanzar nunca (un logger roto no puede tirar el server). */
  private safeLog(level: 'info' | 'warn', o: object, msg: string): void {
    try {
      this.o.log[level](o, msg);
    } catch {
      /* nada más que hacer */
    }
  }

  private notify(ok: boolean, message: string, auto: boolean): void {
    this.o.state.setImportResult({
      what: 'all',
      ok,
      message,
      auto,
      parts: [],
      at: (this.o.now ?? Date.now)(),
    });
  }
}
