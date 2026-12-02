import {
  appName,
  buildItemSet,
  mergeItemSets,
  type ImportResult,
  type PreGameRecommendation,
} from '@lolcoach/shared';

/** Lo que el importador necesita del cliente de LoL (la `LcuApi` real lo cumple; los tests usan uno falso). */
export interface ClientApi {
  perkPages(): Promise<unknown>;
  perkInventory(): Promise<unknown>;
  deletePerkPage(id: number): Promise<unknown>;
  createPerkPage(page: Record<string, unknown>): Promise<unknown>;
  setCurrentPerkPage(id: number): Promise<unknown>;
  setMySelection(sel: { spell1Id: number; spell2Id: number }): Promise<unknown>;
  /** Lo que quedó seleccionado en el cliente (para verificar los hechizos). Opcional: sin esto no se puede verificar. */
  mySelection?(): Promise<unknown>;
  itemSets(summonerId: number): Promise<unknown>;
  putItemSets(summonerId: number, body: unknown): Promise<unknown>;
}

type Part = 'runes' | 'spells' | 'itemset';
type PartResult = {
  what: Part;
  ok: boolean;
  message: string;
  spells?: { requested: { d: number; f: number }; actual: { d: number; f: number } | null };
};

interface PerkPage {
  id: number;
  name: string;
  isEditable: boolean;
  isActive: boolean;
  lastModified: number;
}
const asPages = (raw: unknown): PerkPage[] =>
  (Array.isArray(raw) ? raw : []).flatMap((p) => {
    const o = p as Partial<PerkPage>;
    return typeof o?.id === 'number'
      ? [
          {
            id: o.id,
            name: String(o.name ?? ''),
            isEditable: o.isEditable !== false,
            isActive: !!o.isActive,
            lastModified: Number(o.lastModified ?? 0),
          },
        ]
      : [];
  });

const why = (err: unknown) => (err instanceof Error ? err.message : String(err));

/**
 * Importa al cliente lo recomendado: runas (página `Nahizu Sensei – <Campeón>`), hechizos (D/F) e item set. Nunca toca las páginas ni los sets
 * del usuario salvo la propia página de la app (o la editable más vieja si ya no hay lugar para una nueva).
 */
export class ClientImporter {
  constructor(
    private readonly api: ClientApi,
    private readonly now: () => number = Date.now,
    private readonly wait: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
  ) {}

  async runes(rec: PreGameRecommendation): Promise<PartResult> {
    try {
      const name = appName(rec.championName);
      const pages = asPages(await this.api.perkPages());
      const inventory = (await this.api.perkInventory().catch(() => null)) as {
        ownedPageCount?: number;
      } | null;
      const capacity = inventory?.ownedPageCount ?? 0;
      const editable = pages.filter((p) => p.isEditable);
      // 1) la página de la app para este campeón se reemplaza
      for (const own of editable.filter((p) => p.name === name))
        await this.api.deletePerkPage(own.id);
      let remaining = editable.filter((p) => p.name !== name);
      // 2) si no hay lugar, se libera la editable más vieja (nunca una que no sea editable)
      if (capacity > 0 && remaining.length >= capacity) {
        const oldest = [...remaining].sort((a, b) => a.lastModified - b.lastModified)[0];
        if (oldest) {
          await this.api.deletePerkPage(oldest.id);
          remaining = remaining.filter((p) => p.id !== oldest.id);
        }
      }
      const r = rec.runes;
      const created = (await this.api.createPerkPage({
        name,
        primaryStyleId: r.primaryStyleId,
        subStyleId: r.subStyleId,
        selectedPerkIds: [...r.selectedPerkIds, ...r.statShardIds],
        current: true,
      })) as { id?: number } | null;
      if (typeof created?.id === 'number') await this.api.setCurrentPerkPage(created.id);
      return { what: 'runes', ok: true, message: `Runas importadas (${name})` };
    } catch (err) {
      return { what: 'runes', ok: false, message: `No pude importar las runas: ${why(err)}` };
    }
  }

  /**
   * Hechizos: `spell1Id` = tecla D y `spell2Id` = tecla F. Después del PATCH se LEE lo que quedó en el cliente y se compara con lo pedido:
   * si el cliente no lo aplicó (o lo pisó), se reintenta una vez y, si sigue distinto, el aviso dice qué quedó en D y en F.
   */
  async spells(rec: PreGameRecommendation): Promise<PartResult> {
    const want = { spell1Id: rec.spells.spell1Id, spell2Id: rec.spells.spell2Id };
    const requested = { d: want.spell1Id, f: want.spell2Id };
    const read = async (): Promise<{ d: number; f: number } | null> => {
      try {
        const sel = (await this.api.mySelection?.()) as {
          spell1Id?: number;
          spell2Id?: number;
        } | null;
        return typeof sel?.spell1Id === 'number' && typeof sel.spell2Id === 'number'
          ? { d: sel.spell1Id, f: sel.spell2Id }
          : null;
      } catch {
        return null;
      }
    };
    try {
      await this.api.setMySelection(want);
      let actual = await read();
      if (actual && (actual.d !== requested.d || actual.f !== requested.f)) {
        await this.wait(400);
        await this.api.setMySelection(want); // algo lo pisó (o el cliente todavía no lo aplicaba): un reintento
        actual = await read();
      }
      if (actual && (actual.d !== requested.d || actual.f !== requested.f))
        return {
          what: 'spells',
          ok: false,
          message: `El cliente no aplicó los hechizos: pedí ${requested.d} en D y ${requested.f} en F pero quedaron ${actual.d} en D y ${actual.f} en F`,
          spells: { requested, actual },
        };
      return {
        what: 'spells',
        ok: true,
        message: 'Hechizos importados',
        spells: { requested, actual },
      };
    } catch (err) {
      return {
        what: 'spells',
        ok: false,
        message: `No pude importar los hechizos (solo se pueden cambiar durante la selección): ${why(err)}`,
        spells: { requested, actual: null },
      };
    }
  }

  async itemSet(rec: PreGameRecommendation, summonerId: number | null): Promise<PartResult> {
    if (summonerId === null)
      return {
        what: 'itemset',
        ok: false,
        message: 'No sé tu invocador todavía: no pude importar el item set',
      };
    try {
      const current = await this.api.itemSets(summonerId);
      const set = buildItemSet(
        rec.championId,
        rec.championName,
        rec.itemSet.blocks.map((b) => ({ name: b.name, itemIds: b.itemIds })),
      );
      await this.api.putItemSets(summonerId, mergeItemSets(current, set));
      return { what: 'itemset', ok: true, message: 'Item set importado' };
    } catch (err) {
      return { what: 'itemset', ok: false, message: `No pude importar el item set: ${why(err)}` };
    }
  }

  /** "Importar todo": cada parte es independiente (si una falla, las otras igual se hacen) y el resultado dice cuál salió bien. */
  async all(
    rec: PreGameRecommendation,
    summonerId: number | null,
    auto: boolean,
  ): Promise<ImportResult> {
    const parts = [
      await this.runes(rec),
      await this.spells(rec),
      await this.itemSet(rec, summonerId),
    ];
    return this.result('all', parts, rec.championName, auto);
  }

  async one(
    what: Part,
    rec: PreGameRecommendation,
    summonerId: number | null,
    auto = false,
  ): Promise<ImportResult> {
    const part =
      what === 'runes'
        ? await this.runes(rec)
        : what === 'spells'
          ? await this.spells(rec)
          : await this.itemSet(rec, summonerId);
    return this.result(what, [part], rec.championName, auto);
  }

  private result(
    what: ImportResult['what'],
    parts: PartResult[],
    champion: string,
    auto: boolean,
  ): ImportResult {
    const ok = parts.every((p) => p.ok);
    const done = parts.filter((p) => p.ok).map((p) => LABEL[p.what]);
    const failed = parts.filter((p) => !p.ok);
    const message = ok
      ? `Importé ${join(done)} de ${champion}`
      : done.length > 0
        ? `Importé ${join(done)} de ${champion}, pero ${failed.map((f) => f.message.charAt(0).toLowerCase() + f.message.slice(1)).join('; ')}`
        : failed.map((f) => f.message).join('; ');
    return { what, ok, message, auto, parts, at: this.now() };
  }
}

const LABEL: Record<Part, string> = { runes: 'runas', spells: 'hechizos', itemset: 'item set' };
const join = (xs: string[]) =>
  xs.length <= 1
    ? (xs[0] ?? '')
    : `${xs.slice(0, -1).join(', ')} e ${xs.at(-1)}`.replace(/ e (hechizos)/, ' y $1');
