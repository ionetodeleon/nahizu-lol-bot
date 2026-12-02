import { describe, expect, it } from 'vitest';
import { computeThreatProfile } from '../src';
import { CHAMPION_MAP, CHAMPS as C, INDEX, player, snapshot } from './helpers/catalog';

const ctx = { champions: CHAMPION_MAP, items: INDEX };
const me = () => player({ champ: C.Yone!, position: 'middle' });
const foe = (c: keyof typeof C, ids: number[] = [], o = {}) =>
  player({ champ: C[c]!, ids, position: '', ...o });

describe('computeThreatProfile', () => {
  it('composición con mucho AP → ap_heavy y el daño mágico domina', () => {
    const snap = snapshot(me(), [
      foe('Karma'),
      foe('Evelynn', [3089]),
      foe('Syndra', [3089]),
      foe('Veigar'),
      foe('Lux'),
    ]);
    const t = computeThreatProfile(snap, ctx);
    expect(t.damage.ap).toBeGreaterThan(0.6);
    expect(t.tags).toContain('ap_heavy');
    expect(t.tags).not.toContain('ad_heavy');
  });

  it('composición AD/tanque → ad_heavy, tanky y alta armadura', () => {
    const snap = snapshot(me(), [
      foe('Darius', [3071]),
      foe('Sejuani', [3075]),
      foe('Zed', [3036]),
      foe('Caitlyn', [3031]),
      foe('Alistar', [3143]),
    ]);
    const t = computeThreatProfile(snap, ctx);
    expect(t.tags).toEqual(expect.arrayContaining(['ad_heavy', 'tanky']));
    expect(t.damage.ad).toBeGreaterThan(0.6);
    expect(t.tanks).toEqual(expect.arrayContaining(['Sejuani', 'Alistar']));
    expect(t.armor).toBeGreaterThan(2.5);
  });

  it('lo comprado corrige lo que dice el campeón: un "mago" con ítems AD pasa a daño físico', () => {
    const base = computeThreatProfile(snapshot(me(), [foe('Lux')]), ctx);
    const adLux = computeThreatProfile(snapshot(me(), [foe('Lux', [3031, 3036, 6333])]), ctx);
    expect(adLux.damage.ad).toBeGreaterThan(base.damage.ad + 0.3);
  });

  it('un tanque aporta menos daño que un carry (peso por clase)', () => {
    const t = computeThreatProfile(
      snapshot(me(), [foe('Zed'), foe('Alistar'), foe('Alistar'), foe('Alistar'), foe('Alistar')]),
      ctx,
    );
    // 1 asesino AD vs 4 tanques mixtos: el AD sigue pesando bastante
    expect(t.damage.ad).toBeGreaterThan(0.3);
  });

  it('detecta curación, control y asesinos con burst', () => {
    // Todos con un ítem completo: parejos entre sí (si no, el que no compró nada está "atrasado" y casi no pesa).
    const snap = snapshot(me(), [
      foe('Soraka', [3504]),
      foe('Warwick', [3074]),
      foe('Alistar', [3143]),
      foe('Sejuani', [3075]),
      foe('Zed', [3036]),
    ]);
    const t = computeThreatProfile(snap, ctx);
    expect(t.tags).toEqual(
      expect.arrayContaining(['heavy_healing', 'heavy_cc', 'burst_assassins']),
    );
    expect(t.burstThreats).toContain('Zed');
  });

  it('críticos: dos enemigos con ítems de crítico → crit_heavy', () => {
    const snap = snapshot(me(), [
      foe('Caitlyn', [3031]),
      foe('Jinx', [3036]),
      foe('Alistar'),
      foe('Sejuani'),
      foe('Lux'),
    ]);
    const t = computeThreatProfile(snap, ctx);
    expect(t.tags).toContain('crit_heavy');
    expect(t.critUsers).toEqual(expect.arrayContaining(['Caitlyn', 'Jinx']));
  });

  it('amenaza principal = el enemigo más fed; rival de línea = misma posición', () => {
    const fed = foe('Zed', [3036, 3071], { kills: 9, deaths: 0, position: 'middle' });
    const snap = snapshot(me(), [foe('Karma', [], { kills: 0, deaths: 3 }), fed]);
    const t = computeThreatProfile(snap, ctx);
    expect(t.mainThreat).toBe('Zed');
    expect(t.laneOpponent).toBe('Zed');
    expect(t.enemies.find((e) => e.championName === 'Zed')?.labels).toEqual(
      expect.arrayContaining(['main_threat', 'lane', 'assassin']),
    );
  });

  it('sin rival de línea conocido (posición vacía) → null, y sin enemigos → perfil vacío', () => {
    expect(computeThreatProfile(snapshot(me(), [foe('Karma')]), ctx).laneOpponent).toBeNull();
    const empty = computeThreatProfile(snapshot(me(), []), ctx);
    expect(empty.tags).toEqual([]);
    expect(empty.mainThreat).toBeNull();
  });

  it('campeón desconocido (Data Dragon sin cargar) no rompe: reparto 50/50', () => {
    const t = computeThreatProfile(
      snapshot(me(), [player({ championId: null, championName: '???' })]),
      { champions: new Map(), items: INDEX },
    );
    expect(t.damage.ad + t.damage.ap + t.damage.true).toBeCloseTo(1, 1);
  });

  it('el reparto suma 1 (incluye daño verdadero de campeones como Darius/Vayne)', () => {
    const t = computeThreatProfile(
      snapshot(me(), [foe('Darius'), foe('Caitlyn'), foe('Lux')]),
      ctx,
    );
    expect(t.damage.ad + t.damage.ap + t.damage.true).toBeCloseTo(1, 1);
    expect(t.damage.true).toBeGreaterThan(0);
  });
});
