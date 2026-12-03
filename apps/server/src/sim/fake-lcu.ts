import type { ClientApi } from '../pregame/importer';
import type { ProfileSource } from '../profile/service';
import { fakeMastery, fakeMatchDetail, fakeMatchHistory, fakeRankedStats } from './fake-profile';

export interface FakePerkPage {
  id: number;
  name: string;
  isEditable: boolean;
  isActive: boolean;
  lastModified: number;
  primaryStyleId?: number;
  subStyleId?: number;
  selectedPerkIds?: number[];
}

export interface FakeLcuState {
  perkPages: FakePerkPage[];
  /** Lo que quedó elegido en D y F. */
  spells: { d: number; f: number };
  itemSets: unknown;
  /** Modo de ventana que «informa» el cliente falso (el simulador lo cambia desde /dev). */
  windowMode: 'fullscreen' | 'windowed' | 'borderless' | null;
  calls: Array<{ at: number; method: string; summary: string }>;
}

/**
 * Cliente de LoL FALSO para el simulador: guarda lo que "Importar todo" le manda (páginas de runas, hechizos D/F, item set)
 * y lo muestra en `/dev`. Así se prueba la importación sin abrir el juego. Hechizos iniciales: Curación en D y Destello en F (a propósito, para que se vea el cambio).
 */
export class FakeLcu implements ClientApi, ProfileSource {
  readonly state: FakeLcuState;
  private nextId = 1000;

  constructor(private readonly now: () => number = Date.now) {
    this.state = FakeLcu.initial();
  }

  private static initial(): FakeLcuState {
    return {
      perkPages: [
        { id: 1, name: 'Mi página 1', isEditable: true, isActive: true, lastModified: 1 },
        { id: 2, name: 'Mi página 2', isEditable: true, isActive: false, lastModified: 2 },
      ],
      spells: { d: 7, f: 4 },
      itemSets: { accountId: 1, itemSets: [], timestamp: 0 },
      windowMode: 'windowed',
      calls: [],
    };
  }

  /** Copia de lo que tiene el cliente falso (para mostrarlo en `/dev`). */
  snapshot(): FakeLcuState {
    return JSON.parse(JSON.stringify(this.state)) as FakeLcuState;
  }

  async windowMode(): Promise<FakeLcuState['windowMode']> {
    return this.state.windowMode;
  }

  setWindowMode(m: FakeLcuState['windowMode']): void {
    this.state.windowMode = m;
  }

  reset(): void {
    Object.assign(this.state, FakeLcu.initial());
  }

  private log(method: string, summary: string): void {
    this.state.calls.push({ at: this.now(), method, summary });
    if (this.state.calls.length > 60) this.state.calls.shift();
  }

  async rankedStats(): Promise<unknown> {
    return fakeRankedStats();
  }
  async matchHistory(): Promise<unknown> {
    return fakeMatchHistory(this.now());
  }
  async matchDetail(gameId: number): Promise<unknown> {
    return fakeMatchDetail(gameId, this.now());
  }
  async championMastery(): Promise<unknown> {
    return fakeMastery();
  }

  async perkPages(): Promise<unknown> {
    return this.state.perkPages;
  }
  async perkInventory(): Promise<unknown> {
    return { ownedPageCount: 5 };
  }
  async deletePerkPage(id: number): Promise<unknown> {
    this.state.perkPages = this.state.perkPages.filter((p) => p.id !== id);
    this.log('deletePerkPage', `borró la página ${id}`);
    return null;
  }
  async createPerkPage(page: Record<string, unknown>): Promise<unknown> {
    const created: FakePerkPage = {
      id: this.nextId++,
      name: String(page.name ?? ''),
      isEditable: true,
      isActive: false,
      lastModified: this.now(),
      primaryStyleId: Number(page.primaryStyleId),
      subStyleId: Number(page.subStyleId),
      selectedPerkIds: (page.selectedPerkIds as number[] | undefined) ?? [],
    };
    this.state.perkPages.push(created);
    this.log('createPerkPage', `creó "${created.name}" (${created.selectedPerkIds?.length} runas)`);
    return { id: created.id };
  }
  async setCurrentPerkPage(id: number): Promise<unknown> {
    for (const p of this.state.perkPages) p.isActive = p.id === id;
    this.log('setCurrentPerkPage', `activó la página ${id}`);
    return null;
  }
  async setMySelection(sel: { spell1Id: number; spell2Id: number }): Promise<unknown> {
    this.state.spells = { d: sel.spell1Id, f: sel.spell2Id };
    this.log('setMySelection', `hechizos: D=${sel.spell1Id} F=${sel.spell2Id}`);
    return null;
  }
  async mySelection(): Promise<unknown> {
    return { spell1Id: this.state.spells.d, spell2Id: this.state.spells.f };
  }
  async itemSets(): Promise<unknown> {
    return this.state.itemSets;
  }
  async putItemSets(_summonerId: number, body: unknown): Promise<unknown> {
    this.state.itemSets = body;
    const n = (body as { itemSets?: unknown[] } | undefined)?.itemSets?.length ?? 0;
    this.log('putItemSets', `item sets guardados: ${n}`);
    return null;
  }
}
