import {
  MATCHUP_SYSTEM_PROMPT,
  MatchupBullets,
  MatchupSheet,
  bulletsErrors,
  hardBullets,
  peaksOf,
  sheetFrom,
  type ChampSelectState,
  type Champion,
  type MatchupFacts,
  type MetaProfile,
} from '@lolcoach/shared';
import type { Db } from '../db';
import type { LlmClient } from '../llm/client';
import type { MetaStore } from '../meta/store';
import type { StateStore } from '../state';
import type { ChampionSpells } from './spells';

export interface MatchupServiceOptions {
  state: StateStore;
  db: Db;
  store: MetaStore;
  spells: Pick<ChampionSpells, 'get'>;
  champions: () => ReadonlyArray<Champion>;
  currentPatch: () => string;
  profile: () => MetaProfile;
  /** Sin IA (null) solo se muestran los datos duros. */
  llm: () => Pick<LlmClient, 'chatJson'> | null;
  minSample: number;
  log: { warn(o: object, m?: string): void };
}

const ROLE: Record<string, string> = {
  top: 'TOP',
  jungle: 'JUNGLE',
  middle: 'MIDDLE',
  bottom: 'BOTTOM',
  utility: 'UTILITY',
};

/**
 * Ficha del matchup: cuando se conoce el rival de línea en champ select, 3–4 puntos con datos reales (habilidad clave y su enfriamiento,
 * cuándo tradear, niveles de pico, winrate del emparejamiento con su muestra). La IA solo redacta a partir de esos datos y se la
 * controla (sin números inventados); sin IA se muestran los datos duros. Se guarda por campeón + rival + parche.
 */
export class MatchupService {
  private lastKey = '';
  private seq = 0;

  constructor(private readonly o: MatchupServiceOptions) {}

  onChampSelect(cs: ChampSelectState | null): void {
    const rivalId = cs?.laneOpponentChampionId ?? cs?.laneOpponents?.[0]?.championId ?? null;
    if (!cs || !cs.myChampionId || !rivalId) {
      if (this.lastKey) this.o.state.setMatchup(null);
      this.lastKey = '';
      return;
    }
    const key = `${cs.myChampionId}|${rivalId}|${cs.myPosition}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    const mine = ++this.seq;
    void this.compute(cs.myChampionId, rivalId, cs.myPosition)
      .then((sheet) => {
        if (mine === this.seq) this.o.state.setMatchup(sheet);
      })
      .catch((err) => this.o.log.warn({ err: String(err) }, 'Matchup: no pude armar la ficha'));
  }

  private async compute(
    myId: number,
    rivalId: number,
    position: string,
  ): Promise<MatchupSheet | null> {
    const champs = new Map(this.o.champions().map((c) => [c.key, c]));
    const me = champs.get(myId);
    const rival = champs.get(rivalId);
    if (!me || !rival) return null;
    const patch = this.o.currentPatch();
    const cached = this.o.db
      .prepare('SELECT sheet_json FROM matchup_cache WHERE me = ? AND rival = ? AND patch = ?')
      .get(me.id, rival.id, patch) as { sheet_json: string } | undefined;
    if (cached) {
      const parsed = MatchupSheet.safeParse(JSON.parse(cached.sheet_json));
      if (parsed.success) return parsed.data;
    }
    const role = ROLE[position];
    const profile = this.o.profile();
    const usePatch =
      role &&
      this.o.store.rate({ patch, championId: myId, role, profile }, 'matchup', String(rivalId))
        ? patch
        : (this.o.store.latestPatchWithData(profile) ?? patch);
    const mu = role
      ? this.o.store.rate(
          { patch: usePatch, championId: myId, role, profile },
          'matchup',
          String(rivalId),
        )
      : null;
    const facts: MatchupFacts = {
      me: me.name,
      rival: rival.name,
      rivalSpells: (await this.o.spells.get(rival.id)) ?? [],
      matchup: mu && mu.games > 0 ? { winrate: mu.wins / mu.games, games: mu.games } : null,
      rivalPeaks: peaksOf(rival.name),
      myPeaks: peaksOf(me.name),
      minSample: this.o.minSample,
    };
    let bullets: Array<{ text: string; source: 'datos' | 'ia' }> = hardBullets(facts).map(
      (text) => ({ text, source: 'datos' as const }),
    );
    const llm = this.o.llm();
    if (llm && facts.rivalSpells.length > 0) {
      try {
        const { data } = await llm.chatJson({
          system: MATCHUP_SYSTEM_PROMPT,
          user: JSON.stringify({
            datos: {
              yo: facts.me,
              rival: facts.rival,
              habilidadesDelRival: facts.rivalSpells.map((s) => ({
                tecla: s.key,
                nombre: s.name,
                enfriamientoPorRango: s.cooldown,
                descripcion: s.description.slice(0, 220),
              })),
              emparejamiento: facts.matchup
                ? {
                    winrate: Math.round(facts.matchup.winrate * 100),
                    partidas: facts.matchup.games,
                  }
                : null,
              nivelesDePicoDelRival: facts.rivalPeaks.levels,
            },
          }),
          name: 'ficha_del_matchup',
          jsonSchema: {
            type: 'object',
            additionalProperties: false,
            required: ['bullets'],
            properties: { bullets: { type: 'array', items: { type: 'string' } } },
          },
          schema: MatchupBullets,
          validate: (d) => bulletsErrors(d.bullets, facts),
        });
        bullets = data.bullets.map((text) => ({ text, source: 'ia' as const }));
      } catch (err) {
        this.o.log.warn(
          { err: String(err) },
          'Matchup: la IA no respondió algo válido; dejo los datos duros',
        );
      }
    }
    const sheet = sheetFrom(facts, bullets);
    this.o.db
      .prepare(
        'INSERT OR REPLACE INTO matchup_cache (me, rival, patch, sheet_json, created_at) VALUES (?, ?, ?, ?, ?)',
      )
      .run(me.id, rival.id, patch, JSON.stringify(sheet), Date.now());
    return sheet;
  }
}
