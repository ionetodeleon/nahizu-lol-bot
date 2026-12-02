/**
 * Genera el snapshot MÍNIMO y OFFLINE de Data Dragon (`pnpm fixtures:ddragon`) que usa el simulador (`pnpm dev:mock`).
 * Formato crudo idéntico al de la CDN de Riot (champion/item/runesReforged/summoner), así pasa por el mismo `normalize` que el modo real.
 *
 * Es una APROXIMACIÓN a mano: ids reales, nombres en español, precios y etiquetas parecidos; las recetas de algunos ítems son simplificadas.
 * Con internet la app baja los datos reales y esto no se usa.
 */
import fs from 'node:fs';
import path from 'node:path';
import { ITEMS as CATALOG } from '../../packages/shared/test/helpers/catalog';

const VERSION = '16.23.1';
const OUT = path.join(import.meta.dirname, VERSION);

interface Row {
  id: number;
  name: string;
  total: number;
  from?: number[];
  tags: string[];
  passives?: string[];
  purchasable?: boolean;
}

/** Ítems que el catálogo de pruebas no trae (los que usan las plantillas de arquetipos). */
const EXTRA: Row[] = [
  { id: 1054, name: 'Escudo de Doran', total: 450, tags: ['Health', 'Lane', 'HealthRegen'] },
  { id: 1055, name: 'Espada de Doran', total: 450, tags: ['Damage', 'Lane', 'Health'] },
  { id: 1056, name: 'Sortija de Doran', total: 400, tags: ['SpellDamage', 'Lane', 'Mana'] },
  { id: 1011, name: 'Cinturón de Gigante', total: 900, from: [1028], tags: ['Health'] },
  { id: 3070, name: 'Lágrima de la Diosa', total: 400, tags: ['Mana'] },
  { id: 3865, name: 'Mapamundi', total: 400, tags: ['Lane', 'GoldPer'] },
  { id: 2065, name: 'Canto de Batalla de Shurelya', total: 2200, from: [1052, 1028], tags: ['SpellDamage', 'CooldownReduction'], passives: ['Inspirar'] },
  { id: 3003, name: 'Bastón del Arcángel', total: 2900, from: [3070, 1026], tags: ['SpellDamage', 'Mana'], passives: ['Asombro'] },
  { id: 3032, name: 'Flechas Salvajes de Yun Tal', total: 3000, from: [1018, 1037], tags: ['CriticalStrike', 'AttackSpeed', 'Damage'], passives: ['Práctica de Lanzamiento'] },
  { id: 3046, name: 'Danza Fantasma', total: 2600, from: [1018, 1037], tags: ['CriticalStrike', 'AttackSpeed', 'Damage'], passives: ['Valsar'] },
  { id: 3072, name: 'Sed de Sangre', total: 3400, from: [1038, 1018], tags: ['Damage', 'LifeSteal'], passives: ['Escudo'] },
  { id: 3078, name: 'Fuerza de la Trinidad', total: 3333, from: [3077, 1037, 1028], tags: ['Damage', 'AttackSpeed', 'Health'], passives: ['Furia', 'Golpe de Trinidad'] },
  { id: 3083, name: 'Armadura de Warmog', total: 3100, from: [1011, 1028], tags: ['Health', 'HealthRegen'], passives: ['Corazón de Warmog'] },
  { id: 3084, name: 'Corazón de Acero', total: 3200, from: [1011, 1028], tags: ['Health'], passives: ['Colosal'] },
  { id: 3085, name: 'Huracán de Runaan', total: 2600, from: [1043, 1018], tags: ['CriticalStrike', 'AttackSpeed', 'OnHit'], passives: ['Vendaval'] },
  { id: 3087, name: 'Espada Eléctrica Estatikk', total: 2800, from: [1018, 1037], tags: ['AttackSpeed', 'CriticalStrike', 'Damage'], passives: ['Transmisión'] },
  { id: 3091, name: 'Fin del Ingenio', total: 3100, from: [1043, 1033], tags: ['AttackSpeed', 'SpellBlock', 'OnHit'], passives: ['Mil Cortes'] },
  { id: 3094, name: 'Cañón de Fuego Rápido', total: 2650, from: [1018, 1037], tags: ['CriticalStrike', 'AttackSpeed'], passives: ['Disparo Rápido'] },
  { id: 3095, name: 'Filotormenta', total: 2700, from: [1018, 1037], tags: ['CriticalStrike', 'Damage'], passives: ['Tormenta'] },
  { id: 3107, name: 'Redención', total: 2300, from: [1028, 1052], tags: ['Health', 'HealthRegen', 'CooldownReduction'], passives: ['Intervención'] },
  { id: 3109, name: 'Voto del Caballero', total: 2200, from: [1011, 1031], tags: ['Armor', 'Health'], passives: ['Pacto'] },
  { id: 3110, name: 'Corazón Gélido', total: 2500, from: [1031, 1033], tags: ['Armor', 'CooldownReduction'], passives: ['Gélido'] },
  { id: 3115, name: 'Colmillo de Nashor', total: 3000, from: [1026, 1043], tags: ['SpellDamage', 'AttackSpeed'], passives: ['Mordisco'] },
  { id: 3116, name: 'Cetro de Cristal de Rylai', total: 2600, from: [1058, 1011], tags: ['SpellDamage', 'Health', 'Slow'], passives: ['Escarcha'] },
  { id: 3118, name: 'Malignidad', total: 2700, from: [1052, 1026], tags: ['SpellDamage', 'CooldownReduction'], passives: ['Fervor'] },
  { id: 3124, name: 'Hoja Furia de Guinsoo', total: 3000, from: [1037, 1043], tags: ['Damage', 'AttackSpeed', 'OnHit'], passives: ['Furia de Guinsoo'] },
  { id: 3137, name: 'Flor Críptica', total: 2800, from: [1052, 1033], tags: ['SpellDamage', 'SpellBlock'], passives: ['Pétalos'] },
  { id: 3142, name: 'Espectro de Youmuu', total: 3000, from: [1037, 1036], tags: ['Damage', 'CooldownReduction'], passives: ['Sigilo'] },
  { id: 3161, name: 'Lanza de Shojin', total: 3100, from: [1037, 1036], tags: ['Damage', 'Health', 'CooldownReduction'], passives: ['Dragón Sagrado'] },
  { id: 3302, name: 'Terminus', total: 3000, from: [1043, 1018], tags: ['AttackSpeed', 'Damage', 'OnHit'], passives: ['Sombra', 'Luz'] },
  { id: 3742, name: 'Placa del Hombre Muerto', total: 2900, from: [1011, 1031], tags: ['Armor', 'Health'], passives: ['Impulso'] },
  { id: 4628, name: 'Foco del Horizonte', total: 2700, from: [1026, 1052], tags: ['SpellDamage'], passives: ['Hipercarga'] },
  { id: 4633, name: 'Creagrietas', total: 3100, from: [1026, 1011], tags: ['SpellDamage', 'Health'], passives: ['Fuego del vacío'] },
  { id: 4645, name: 'Llama Sombría', total: 3200, from: [1026, 1052], tags: ['SpellDamage'], passives: ['Llama Sombría'] },
  { id: 6610, name: 'Cielo Fracturado', total: 3100, from: [1037, 1028], tags: ['Damage', 'Health', 'CooldownReduction'], passives: ['Anticipación'] },
  { id: 6617, name: 'Renovador de Piedra Lunar', total: 2200, from: [1028, 1052], tags: ['Health', 'CooldownReduction'], passives: ['Estela'] },
  { id: 6620, name: 'Ecos de Helia', total: 2200, from: [1052, 1028], tags: ['SpellDamage', 'Health'], passives: ['Eco'] },
  { id: 6631, name: 'Rompe Zancadas', total: 3300, from: [3077, 1037], tags: ['Damage', 'AttackSpeed', 'Health'], passives: ['Rompe'] },
  { id: 6655, name: 'Eco de Luden', total: 3200, from: [1026, 1052], tags: ['SpellDamage', 'Mana'], passives: ['Eco', 'Maleficio'] },
  { id: 6664, name: 'Resplandor Vacío', total: 2700, from: [1011, 1033], tags: ['Health', 'SpellBlock'], passives: ['Aura'] },
  { id: 6672, name: 'Asesino de Krakens', total: 3000, from: [1043, 1018], tags: ['Damage', 'AttackSpeed', 'OnHit'], passives: ['Bienvenido a casa'] },
  { id: 6673, name: 'Arco de Escudo Inmortal', total: 3000, from: [1018, 1037], tags: ['Damage', 'CriticalStrike', 'LifeSteal'], passives: ['Escudo'] },
  { id: 6675, name: 'Navaja de Navori', total: 2600, from: [1018, 1037], tags: ['CriticalStrike', 'Damage', 'CooldownReduction'], passives: ['Transcendencia'] },
  { id: 6676, name: 'El Coleccionista', total: 3000, from: [1018, 1037], tags: ['CriticalStrike', 'Damage'], passives: ['Muerte y Impuestos'] },
  { id: 6692, name: 'Eclipse', total: 2900, from: [1036, 1037], tags: ['Damage', 'CooldownReduction'], passives: ['Eclipse'] },
  { id: 6694, name: 'Rencor de Seryldra', total: 3200, from: [1037, 1036], tags: ['Damage', 'ArmorPenetration'], passives: ['Rencor'] },
  { id: 6696, name: 'Arco Axioma', total: 3000, from: [1037, 1036], tags: ['Damage', 'CooldownReduction'], passives: ['Flujo'] },
  { id: 6697, name: 'Hubris', total: 3000, from: [1037, 1036], tags: ['Damage'], passives: ['Eminencia'] },
];

/** Los ítems normalizados del catálogo de pruebas → crudos. */
const fromCatalog: Row[] = CATALOG.map((i) => ({
  id: i.id,
  name: i.name,
  total: i.goldTotal,
  from: i.from,
  tags: i.tags,
  passives: i.passives,
  purchasable: i.purchasable,
}));

const rows = new Map<number, Row>();
for (const r of [...fromCatalog, ...EXTRA]) rows.set(r.id, r);
// Las recetas dejan de apuntar a ítems que no existen.
for (const r of rows.values()) r.from = (r.from ?? []).filter((x) => rows.has(x));
const into = new Map<number, number[]>();
for (const r of rows.values()) for (const f of r.from ?? []) into.set(f, [...(into.get(f) ?? []), r.id]);

const rawItem = (r: Row) => {
  const parts = (r.from ?? []).reduce((a, f) => a + (rows.get(f)?.total ?? 0), 0);
  const base = Math.max(0, r.total - parts);
  const passives = (r.passives ?? []).map((p) => `<passive>${p}</passive> efecto simulado.`).join('<br>');
  return {
    name: r.name,
    description: `<mainText><stats></stats>${passives ? `<br><br>${passives}` : ''}</mainText>`,
    plaintext: '',
    ...((r.from ?? []).length > 0 ? { from: (r.from ?? []).map(String) } : {}),
    ...((into.get(r.id) ?? []).length > 0 ? { into: (into.get(r.id) ?? []).map(String) } : {}),
    gold: {
      base,
      purchasable: r.purchasable ?? true,
      total: r.total,
      sell: Math.floor(r.total * 0.7),
    },
    tags: r.tags,
    maps: { '11': true, '12': false },
    stats: {},
    image: { full: `${r.id}.png` },
  };
};

const CHAMPS: Array<[string, number, string, string[], [number, number, number, number], string?]> = [
  ['Yone', 777, 'Yone', ['Fighter', 'Assassin'], [8, 4, 4, 8]],
  ['Samira', 360, 'Samira', ['Marksman'], [8, 5, 3, 5]],
  ['Jinx', 222, 'Jinx', ['Marksman'], [9, 2, 4, 6]],
  ['Caitlyn', 51, 'Caitlyn', ['Marksman'], [8, 2, 2, 6]],
  ['Sivir', 15, 'Sivir', ['Marksman'], [9, 3, 1, 4]],
  ['Syndra', 134, 'Syndra', ['Mage', 'Support'], [2, 3, 9, 8]],
  ['Viktor', 112, 'Viktor', ['Mage'], [2, 3, 10, 9]],
  ['Ahri', 103, 'Ahri', ['Mage', 'Assassin'], [3, 4, 8, 5]],
  ['Veigar', 45, 'Veigar', ['Mage', 'Support'], [2, 2, 10, 6]],
  ['Lux', 99, 'Lux', ['Mage', 'Support'], [2, 4, 9, 5]],
  ['Karma', 43, 'Karma', ['Mage', 'Support'], [1, 7, 9, 5]],
  ['Janna', 40, 'Janna', ['Support', 'Mage'], [3, 5, 7, 7]],
  ['Soraka', 16, 'Soraka', ['Support', 'Mage'], [2, 5, 7, 3]],
  ['Pyke', 555, 'Pyke', ['Support', 'Assassin'], [9, 3, 1, 7]],
  ['Leona', 89, 'Leona', ['Tank', 'Support'], [4, 8, 3, 4]],
  ['Nautilus', 111, 'Nautilus', ['Tank', 'Support'], [4, 6, 6, 6]],
  ['Thresh', 412, 'Thresh', ['Support', 'Fighter'], [5, 6, 6, 7]],
  ['Alistar', 12, 'Alistar', ['Tank', 'Support'], [6, 9, 5, 7]],
  ['Ornn', 516, 'Ornn', ['Tank', 'Fighter'], [5, 9, 3, 5]],
  ['Malphite', 54, 'Malphite', ['Tank', 'Fighter'], [5, 9, 7, 2]],
  ['Sejuani', 113, 'Sejuani', ['Tank', 'Fighter'], [5, 8, 6, 4]],
  ['Darius', 122, 'Darius', ['Fighter', 'Tank'], [9, 5, 1, 2]],
  ['Garen', 86, 'Garen', ['Fighter', 'Tank'], [7, 7, 1, 5]],
  ['Zed', 238, 'Zed', ['Assassin'], [9, 2, 1, 7]],
  ['Evelynn', 28, 'Evelynn', ['Assassin', 'Mage'], [4, 2, 7, 8]],
  ['Warwick', 19, 'Warwick', ['Fighter', 'Tank'], [8, 3, 2, 3]],
  ['LeeSin', 64, 'Lee Sin', ['Fighter', 'Assassin'], [8, 5, 3, 6]],
  ['Vi', 254, 'Vi', ['Fighter', 'Assassin'], [8, 5, 3, 4]],
  ['Fiora', 114, 'Fiora', ['Fighter', 'Assassin'], [10, 4, 2, 3]],
  ['Vayne', 67, 'Vayne', ['Marksman', 'Assassin'], [10, 1, 1, 8]],
];

const rawChampions = {
  type: 'champion',
  version: VERSION,
  data: Object.fromEntries(
    CHAMPS.map(([id, key, name, tags, [attack, defense, magic, difficulty]]) => [
      id,
      {
        id,
        key: String(key),
        name,
        title: 'simulado',
        tags,
        partype: 'Maná',
        info: { attack, defense, magic, difficulty },
        image: { full: `${id}.png` },
      },
    ]),
  ),
};

const tree = (
  id: number,
  key: string,
  name: string,
  slots: Array<Array<[number, string, string]>>,
) => ({
  id,
  key,
  icon: `perk-images/Styles/${key}.png`,
  name,
  slots: slots.map((s) => ({
    runes: s.map(([rid, rkey, rname]) => ({
      id: rid,
      key: rkey,
      icon: `perk-images/Styles/${key}/${rkey}/${rkey}.png`,
      name: rname,
      shortDesc: `${rname} (simulado).`,
    })),
  })),
});
const rawRunes = [
  tree(8000, 'Precision', 'Precisión', [
    [[8005, 'PressTheAttack', 'Pulsa el Ataque'], [8008, 'LethalTempo', 'Ritmo Letal'], [8021, 'FleetFootwork', 'Pies Ligeros'], [8010, 'Conqueror', 'Conquistador']],
    [[9101, 'Overheal', 'Sobrecuración'], [9111, 'Triumph', 'Triunfo'], [8009, 'PresenceOfMind', 'Presencia de Ánimo']],
    [[9104, 'LegendAlacrity', 'Leyenda: Presteza'], [9105, 'LegendTenacity', 'Leyenda: Tenacidad'], [9103, 'LegendBloodline', 'Leyenda: Linaje']],
    [[8014, 'CoupDeGrace', 'Golpe de Gracia'], [8017, 'CutDown', 'Derribo'], [8299, 'LastStand', 'Última Resistencia']],
  ]),
  tree(8100, 'Domination', 'Dominación', [
    [[8112, 'Electrocute', 'Electrocutar'], [8128, 'DarkHarvest', 'Cosecha Oscura'], [9923, 'HailOfBlades', 'Lluvia de Espadas']],
    [[8126, 'CheapShot', 'Golpe Bajo'], [8139, 'TasteOfBlood', 'Sabor a Sangre'], [8143, 'SuddenImpact', 'Impacto Repentino']],
    [[8136, 'ZombieWard', 'Guardián Zombi'], [8120, 'GhostPoro', 'Poro Fantasma'], [8138, 'EyeballCollection', 'Colección de Globos Oculares']],
    [[8135, 'TreasureHunter', 'Cazador de Tesoros'], [8134, 'IngeniousHunter', 'Cazador Ingenioso'], [8105, 'RelentlessHunter', 'Cazador Implacable'], [8106, 'UltimateHunter', 'Cazador Supremo']],
  ]),
  tree(8200, 'Sorcery', 'Brujería', [
    [[8214, 'SummonAery', 'Invocar a Aery'], [8229, 'ArcaneComet', 'Cometa Arcano'], [8230, 'PhaseRush', 'Ráfaga de Fase']],
    [[8224, 'NullifyingOrb', 'Orbe Anulador'], [8226, 'ManaflowBand', 'Banda de Flujo de Maná'], [8275, 'NimbusCloak', 'Capa Nimbo']],
    [[8210, 'Transcendence', 'Trascendencia'], [8234, 'Celerity', 'Celeridad'], [8233, 'AbsoluteFocus', 'Concentración Absoluta']],
    [[8237, 'Scorch', 'Quemadura'], [8232, 'Waterwalking', 'Caminata Acuática'], [8236, 'GatheringStorm', 'Tormenta Creciente']],
  ]),
  tree(8400, 'Resolve', 'Valor', [
    [[8437, 'GraspOfTheUndying', 'Agarre de los No Muertos'], [8439, 'VeteranAftershock', 'Réplica'], [8465, 'Guardian', 'Guardián']],
    [[8446, 'Demolish', 'Demoler'], [8463, 'FontOfLife', 'Fuente de Vida'], [8401, 'ShieldBash', 'Golpe de Escudo']],
    [[8429, 'Conditioning', 'Acondicionamiento'], [8444, 'SecondWind', 'Segundo Aliento'], [8473, 'BoneArmor', 'Placa de Huesos']],
    [[8451, 'Overgrowth', 'Crecimiento Excesivo'], [8453, 'Revitalize', 'Revitalizar'], [8242, 'Unflinching', 'Inquebrantable']],
  ]),
  tree(8300, 'Inspiration', 'Inspiración', [
    [[8351, 'GlacialAugment', 'Aumento Glacial'], [8360, 'UnsealedSpellbook', 'Libro de Hechizos Abierto'], [8369, 'FirstStrike', 'Primer Golpe']],
    [[8306, 'HextechFlashtraption', 'Destello Hextech'], [8304, 'MagicalFootwear', 'Calzado Mágico'], [8321, 'CashBack', 'Reembolso']],
    [[8313, 'PerfectTiming', 'Tónico Triple'], [8352, 'TimeWarpTonic', 'Tónico de Distorsión'], [8345, 'BiscuitDelivery', 'Entrega de Galletas']],
    [[8347, 'CosmicInsight', 'Visión Cósmica'], [8410, 'ApproachVelocity', 'Velocidad de Aproximación'], [8316, 'JackOfAllTrades', 'Aprendiz de Todo']],
  ]),
];

const spell = (id: string, key: number, name: string, cd: number) => [
  id,
  { id, key: String(key), name, description: `${name} (simulado).`, cooldownBurn: String(cd), modes: ['CLASSIC'], image: { full: `${id}.png` } },
] as const;
const rawSpells = {
  type: 'summoner',
  version: VERSION,
  data: Object.fromEntries([
    spell('SummonerBoost', 1, 'Purificar', 210),
    spell('SummonerExhaust', 3, 'Extenuación', 210),
    spell('SummonerFlash', 4, 'Destello', 300),
    spell('SummonerHaste', 6, 'Fantasmal', 240),
    spell('SummonerHeal', 7, 'Curación', 240),
    spell('SummonerSmite', 11, 'Castigo', 15),
    spell('SummonerTeleport', 12, 'Teletransporte', 360),
    spell('SummonerDot', 14, 'Prender', 180),
    spell('SummonerBarrier', 21, 'Barrera', 180),
  ]),
};

const write = (locale: string, file: string, data: unknown) => {
  const dir = path.join(OUT, locale);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${file}.json`), JSON.stringify(data));
};
for (const locale of ['es_MX', 'en_US']) {
  write(locale, 'champion', rawChampions);
  write(locale, 'item', { type: 'item', version: VERSION, data: Object.fromEntries([...rows.values()].map((r) => [String(r.id), rawItem(r)])) });
  write(locale, 'runesReforged', rawRunes);
  write(locale, 'summoner', rawSpells);
}
fs.writeFileSync(path.join(import.meta.dirname, 'versions.json'), JSON.stringify([VERSION]));
process.stdout.write(`Snapshot de Data Dragon ${VERSION}: ${rows.size} ítems, ${CHAMPS.length} campeones.\n`);
