import type { DiffEvent, GameRecord, GameSample, LiveSnapshot } from '@lolcoach/shared';

const SAMPLE_EVERY_SEC = 30;

/**
 * Va anotando, durante la partida, lo único que hace falta para el análisis posterior: una muestra cada 30 s (CS, oro, nivel, KDA), las compras
 * propias con el oro que había, las muertes con el oro sin gastar y cada recomendación con su motivo. Todo sale de la Live API: nada oculto.
 */
export class GameRecorder {
  private rec: GameRecord | null = null;
  private prevGold = 0;
  private prevDeaths = 0;

  /** Una recomendación nueva (cambio, compra o inicio) con su motivo. */
  addRec(at: number, nextItem: number, reason: string): void {
    this.rec?.recs.push({ at, nextItem, reason });
  }

  push(snapshot: LiveSnapshot, events: readonly DiffEvent[]): void {
    const me = snapshot.players.find((p) => p.isActive);
    if (!me) return;
    this.rec ??= {
      gameKey: `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      championId: me.championId,
      championName: me.championName,
      role: me.position,
      win: null,
      durationSec: 0,
      multikill: 0,
      controlWard: false,
      samples: [],
      purchases: [],
      deaths: [],
      recs: [],
    };
    const r = this.rec;
    const t = snapshot.gameTime;
    if (me.deaths > this.prevDeaths) r.deaths.push({ t, gold: this.prevGold });
    this.prevDeaths = me.deaths;
    for (const e of events)
      if (e.type === 'own_item_bought')
        r.purchases.push({ t: e.at, itemId: e.itemId, gold: this.prevGold });
    // Rachas de asesinatos propias (evento `Multikill` de la Live API con `KillStreak`: 2 doble … 5 pentakill).
    const mine = me.name.split('#')[0]!.toLowerCase();
    for (const e of snapshot.events) {
      if (e.name !== 'Multikill') continue;
      const killer =
        typeof e.data.KillerName === 'string' ? e.data.KillerName.split('#')[0]!.toLowerCase() : '';
      const streak = Number(e.data.KillStreak);
      if (killer === mine && Number.isFinite(streak)) r.multikill = Math.max(r.multikill, streak);
    }
    if (me.items.some((i) => i.id === 2055)) r.controlWard = true;
    const result = snapshot.events.find((e) => e.name === 'GameEnd')?.data.Result;
    if (result === 'Win') r.win = true;
    else if (result === 'Lose') r.win = false;
    const last = r.samples.at(-1);
    if (!last || t - last.t >= SAMPLE_EVERY_SEC || t < last.t) {
      const s: GameSample = {
        t,
        cs: me.creepScore,
        gold: snapshot.activePlayer.currentGold,
        level: me.level,
        kills: me.kills,
        deaths: me.deaths,
        assists: me.assists,
      };
      if (last && t < last.t) r.samples = [];
      r.samples.push(s);
    }
    r.durationSec = t;
    this.prevGold = snapshot.activePlayer.currentGold;
  }

  /** La partida terminó: devuelve lo registrado (si fue una partida de verdad: 4+ muestras y 4+ minutos) y limpia. */
  finish(): GameRecord | null {
    const r = this.rec;
    this.rec = null;
    this.prevGold = 0;
    this.prevDeaths = 0;
    if (!r || r.samples.length < 4 || r.durationSec < 240) return null;
    return r;
  }
}
