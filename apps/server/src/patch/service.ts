import {
  PatchSummary,
  diffChampions,
  diffItems,
  diffRunes,
  personalize,
  winrateImpact,
  type PatchChange,
} from '@lolcoach/shared';
import type { DdragonStore } from '../ddragon/store';
import type { MetaStore } from '../meta/store';

export interface PatchServiceOptions {
  store: Pick<DdragonStore, 'read' | 'listVersions'>;
  meta: MetaStore;
  locale: () => string;
  /** Versión de Data Dragon que está en uso (`16.23.1`). */
  version: () => string | null;
  /** Campeones que más jugás (perfil + build personal). */
  myChampions: () => Promise<ReadonlySet<number>>;
  championName: (id: number) => string;
  log: { warn(o: object, m?: string): void };
}

type Raw = Record<string, unknown>;

/**
 * Resumen del parche: compara los archivos de Data Dragon del parche actual con los del anterior (que la app guarda: se conservan los 2 últimos)
 * y deja primero lo que te afecta (tus campeones, los ítems que más armás y las runas que más usás). Con meta de los dos parches suma el cambio
 * REAL de winrate. Todo sale del diff: no hay texto inventado.
 */
export class PatchService {
  private memo: { key: string; changes: Array<Omit<PatchChange, 'mine'>> } | null = null;

  constructor(private readonly o: PatchServiceOptions) {}

  async summary(): Promise<PatchSummary | null> {
    const to = this.o.version();
    if (!to) return null;
    const versions = await this.o.store.listVersions(); // más nueva primero
    const from = versions.find(
      (v) => v !== to && v.split('.').slice(0, 2).join('.') !== to.split('.').slice(0, 2).join('.'),
    );
    if (!from) return null;
    const locale = this.o.locale();
    const key = `${from}>${to}|${locale}`;
    if (this.memo?.key !== key) {
      const read = async (v: string, file: 'champion' | 'item' | 'runesReforged') =>
        (await this.o.store.read(v, locale, file)) as Raw | unknown[] | undefined;
      const [ca, cb, ia, ib, ra, rb] = await Promise.all([
        read(from, 'champion'),
        read(to, 'champion'),
        read(from, 'item'),
        read(to, 'item'),
        read(from, 'runesReforged'),
        read(to, 'runesReforged'),
      ]);
      const changes = [
        ...(ca && cb ? diffChampions(ca as Raw, cb as Raw) : []),
        ...(ia && ib ? diffItems(ia as Raw, ib as Raw) : []),
        ...(ra && rb ? diffRunes(ra, rb) : []),
      ];
      this.memo = { key, changes };
    }
    const myChampions = await this.o.myChampions();
    const usage = this.o.meta.personalUsage();
    const changes = personalize(this.memo.changes, {
      championIds: myChampions,
      itemIds: new Set(usage.items),
      runeIds: new Set(usage.runes),
    });
    // Impacto real: la meta de los dos parches más nuevos con datos (estándar).
    const patches = this.o.meta.patchesWithData('standard');
    const [newer, older] = patches;
    const impact =
      newer && older
        ? winrateImpact(
            this.o.meta.roleTotals(older, 'standard'),
            this.o.meta.roleTotals(newer, 'standard'),
            this.o.meta.opts.minSample,
            this.o.championName,
            myChampions,
          ).slice(0, 8)
        : [];
    return PatchSummary.parse({
      from: from.split('.').slice(0, 2).join('.'),
      to: to.split('.').slice(0, 2).join('.'),
      changes,
      mineCount: changes.filter((c) => c.mine).length,
      impact,
    });
  }
}
