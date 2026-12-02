/**
 * Conocimiento curado que Data Dragon NO trae (curación, escudos, control, daño verdadero) y listas de ítems "anti-X".
 *
 * Son aproximaciones hechas a mano y se pueden ajustar: pesos por campeón (clave = `id` de Data Dragon, p. ej. `DrMundo`).
 * Los ids de ítems fueron verificados contra el item.json del parche 16.23.1. Cuando exista la meta (fase 5), las estadísticas
 * reales de winrate pesan más que estas listas.
 */

/** Curación propia/aliada relevante (0.5 = algo, 1 = media, 2 = muy alta). */
export const HEALING_CHAMPIONS: Readonly<Record<string, number>> = {
  Soraka: 2,
  Aatrox: 1.5,
  Warwick: 1.5,
  Briar: 1.5,
  Taric: 1.5,
  Yuumi: 1.5,
  Vladimir: 1,
  DrMundo: 1,
  Swain: 1,
  Alistar: 1,
  Volibear: 1,
  Nami: 0.5,
  Sona: 0.5,
  Seraphine: 0.5,
  Senna: 0.5,
  Sylas: 0.5,
  Olaf: 0.5,
  Illaoi: 0.5,
  Nidalee: 0.5,
  Fiddlesticks: 0.5,
  Trundle: 0.5,
  Zac: 0.5,
  Ivern: 0.5,
  Kayn: 0.5,
  Samira: 0.5,
};

export const SHIELD_CHAMPIONS: Readonly<Record<string, number>> = {
  Lulu: 1.5,
  Janna: 1.5,
  Karma: 1,
  Orianna: 1,
  Seraphine: 1,
  Braum: 1,
  Shen: 1,
  Yuumi: 1,
  Ivern: 1,
  Rakan: 1,
  Lux: 1,
  Morgana: 1,
  Diana: 1,
  Mordekaiser: 1,
  Udyr: 1,
  Galio: 1,
  Ryze: 1,
  Sett: 1,
  Sona: 0.5,
  Taric: 0.5,
  Malphite: 0.5,
  Nautilus: 0.5,
  Sivir: 0.5,
  Gwen: 0.5,
  Vi: 0.5,
  Viktor: 0.5,
};

/** Control "duro" (aturdir, derribar, inmovilizar, supresión, miedo, encantar…). 2 = control muy fiable. */
export const HARD_CC_CHAMPIONS: Readonly<Record<string, number>> = {
  Leona: 2,
  Alistar: 2,
  Nautilus: 2,
  Malphite: 2,
  Amumu: 2,
  Sejuani: 2,
  Zac: 2,
  Skarner: 2,
  Rell: 2,
  Ornn: 1.5,
  Sion: 1.5,
  Lissandra: 1.5,
  Morgana: 1.5,
  Neeko: 1.5,
  Fiddlesticks: 1.5,
  Thresh: 1.5,
  Blitzcrank: 1.5,
  Rakan: 1.5,
  Braum: 1.5,
  Janna: 1.5,
  Vi: 1.5,
  JarvanIV: 1.5,
  Gragas: 1.5,
  Lillia: 1.5,
  Zyra: 1.5,
  Malzahar: 1.5,
  Maokai: 1.5,
  Poppy: 1.5,
  Galio: 1.5,
  Karma: 1.5,
  Warwick: 1,
  Ashe: 1,
  Lux: 1,
  Syndra: 1,
  Annie: 1,
  Veigar: 1,
  Cassiopeia: 1,
  Xerath: 1,
  Taric: 1,
  Kled: 1,
  Camille: 1,
  Yasuo: 1,
  Yone: 1,
  Nunu: 1,
  Diana: 1,
  Orianna: 1,
  Seraphine: 1,
  Elise: 1,
};

/** Fracción de su daño que es verdadero (solo los casos claros). */
export const TRUE_DAMAGE_CHAMPIONS: Readonly<Record<string, number>> = {
  Vayne: 0.2,
  Fiora: 0.25,
  Darius: 0.15,
  Chogath: 0.15,
};

/** Cuánto pesa cada clase en el daño del equipo (los tanques y soportes aportan menos). */
export const CLASS_POWER: Readonly<Record<string, number>> = {
  Marksman: 1.2,
  Mage: 1.1,
  Assassin: 1.1,
  Fighter: 1.0,
  Tank: 0.6,
  Support: 0.5,
};

/** Ítems legendarios con una utilidad concreta contra un rasgo del equipo rival. */
export const ANTI = {
  /** Heridas graves: Morellonomicón, Recordatorio Mortal, Espada Sierra Quimpunk, Cota de Espinas. */
  heal: new Set([3165, 3033, 6609, 3075]),
  /** Rompe escudos: Colmillo de Serpiente. */
  shield: new Set([6695]),
  /** Supervivencia contra burst: Ángel Guardián, Zhonya, Filo de la Noche, Velo de la Banshee, Fauces de Malmortius. */
  burst: new Set([3026, 3157, 3814, 3102, 3156]),
  /** Limpian control: Cimitarra Mercurial, Bendición de Mikael. */
  cc: new Set([3139, 3222]),
  /** Reduce el daño de los críticos: Presagio de Randuin. */
  crit: new Set([3143]),
} as const;

/** Legendarios que no se recomiendan como "próximo ítem" (solo rinden bien en situaciones muy específicas). */
export const EXCLUDED_CANDIDATES: ReadonlySet<number> = new Set([
  3041, // Robaalmas de Mejai: solo con ventaja de snowball
]);
