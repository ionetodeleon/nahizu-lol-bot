'use client';

import { useState } from 'react';
import { useDdragon } from '@/lib/useDdragon';
import { useServerState } from '@/lib/useServerState';
import {
  ChampionAvatar,
  Chip,
  FilterBar,
  ItemIcon,
  RoleFilter,
  WinRateCell,
  DataTable,
  GameIcon,
  ImportBar,
  ItemChain,
  Panel,
  PillTabs,
  PlayerCard,
  PlayerRow,
  RuneTree,
  Select,
  SkillGrid,
  SkillPriority,
  SlotOptionsGrid,
  StatRow,
  WinrateRow,
  type Column,
} from '@/components/ui/kit';

/** Catálogo del sistema de diseño (datos de mentira): todos los componentes de `components/ui/kit` en un solo lugar. */
const TABS = [
  { id: 'ban', label: 'Bans' },
  { id: 'pick', label: 'Pick' },
  { id: 'loadout', label: 'Equipamiento' },
] as const;

interface Row {
  id: number;
  name: string;
  wr: number;
  pick: number;
  games: number;
}
const ROWS: Row[] = [
  { id: 1, name: 'Karthus', wr: 0.5372, pick: 0.006, games: 18672 },
  { id: 2, name: "Vel'Koz", wr: 0.5366, pick: 0.01, games: 29602 },
  { id: 3, name: 'Hwei', wr: 0.5316, pick: 0.009, games: 26791 },
  { id: 4, name: 'Lux', wr: 0.4798, pick: 0.008, games: 22113 },
];

export default function UiCatalog() {
  const live = useServerState();
  const maps = useDdragon(live.ddragonVersion);
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('loadout');
  const [variant, setVariant] = useState('a');
  const [auto, setAuto] = useState(false);
  const [inc, setInc] = useState({ runes: true, spells: true, items: true });
  const champ = (name: string) => [...maps.champions.values()].find((c) => c.name === name);
  const cols: Column<Row>[] = [
    { key: 'name', label: 'Campeón', render: (r) => r.name, sort: (r) => r.name },
    {
      key: 'wr',
      label: 'Victorias',
      align: 'right',
      render: (r) => `${(r.wr * 100).toFixed(1)} %`,
      sort: (r) => r.wr,
    },
    {
      key: 'pick',
      label: 'Elección',
      align: 'right',
      render: (r) => `${(r.pick * 100).toFixed(1)} %`,
      sort: (r) => r.pick,
    },
    {
      key: 'games',
      label: 'Partidas',
      align: 'right',
      render: (r) => r.games.toLocaleString('es-AR'),
      sort: (r) => r.games,
    },
  ];
  const samira = champ('Samira');
  const tree = [...maps.trees.values()];
  return (
    <main className="mx-auto flex max-w-6xl flex-col gap-4 p-6" data-testid="ui-catalog">
      <h1 className="text-2xl font-bold">Sistema de diseño · Nahizu Sensei</h1>
      <div className="grid gap-4 md:grid-cols-2">
        <Panel title="Pestañas y selectores">
          <PillTabs tabs={TABS} value={tab} onChange={setTab} label="Secciones" testId="cat-tabs" />
          <div className="flex flex-wrap gap-2">
            <Select
              label="Variante"
              value={variant}
              onChange={setVariant}
              options={[
                { value: 'a', label: 'Recomendado' },
                { value: 'b', label: 'High elo' },
              ]}
            />
            <Chip tone="ally">Buena visión</Chip>
            <Chip tone="bad">Mal farmeo</Chip>
            <Chip tone="accent">Recomendado</Chip>
            <Chip>Primera vez</Chip>
          </div>
        </Panel>
        <Panel title="Avatar, win rate e ítems" aside="ChampionAvatar · WinRateCell · ItemIcon">
          <div className="flex flex-wrap items-center gap-3" data-testid="cat-avatars">
            <ChampionAvatar src={samira?.icon} name="Samira" size="sm" />
            <ChampionAvatar src={samira?.icon} name="Samira" size="md" />
            <ChampionAvatar src={samira?.icon} name="Samira" size="lg" />
            <WinRateCell value={0.56} />
            <WinRateCell value={0.5} />
            <WinRateCell value={0.45} />
            <WinRateCell value={null} />
            {[...maps.items.keys()].slice(0, 4).map((id) => (
              <ItemIcon key={id} id={id} items={maps.items} />
            ))}
          </div>
        </Panel>
        <Panel title="Barra de filtros" aside="FilterBar · RoleFilter">
          <FilterBar testId="cat-filterbar">
            <RoleFilter value="" onChange={() => {}} />
          </FilterBar>
        </Panel>
        <Panel title="Filas de estadística" aside="Ban % · Win %">
          <WinrateRow
            label="Twitch"
            winrate={0.472}
            games={9158}
            highlight
            icon={<GameIcon src={champ('Twitch')?.icon} name="Twitch" size="sm" />}
          />
          <WinrateRow
            label="Ziggs"
            winrate={0.495}
            games={2566}
            icon={<GameIcon src={champ('Ziggs')?.icon} name="Ziggs" size="sm" />}
          />
          <StatRow
            label="Caitlyn"
            ratio={0.19}
            value="19 %"
            tone="bad"
            games={315277}
            icon={<GameIcon src={champ('Caitlyn')?.icon} name="Caitlyn" size="sm" />}
          />
        </Panel>
        <Panel title="Equipos">
          <PlayerRow
            side="ally"
            me
            role="ADC"
            champion={<GameIcon src={samira?.icon} name="Samira" shape="round" />}
            name="Yo · Samira"
            status="Confirmado"
            right={<span className="num text-sm text-ally">49,8 %</span>}
          />
          <PlayerRow
            side="enemy"
            role="MID"
            champion={<GameIcon src={champ('Zed')?.icon} name="Zed" shape="round" />}
            name="Rival 1"
            status="Rol estimado: Mid"
          />
        </Panel>
        <Panel title="Tarjeta de jugador">
          <div className="grid grid-cols-2 gap-2">
            <PlayerCard
              side="ally"
              me
              champion={<GameIcon src={samira?.icon} name="Samira" size="lg" />}
              name="Yo"
              rank={{ label: 'Platino 4 · 83 PL', winrate: 0.5, games: 723 }}
              stats={{ winrate: 0.57, games: 40, kda: '4,1' }}
              role={{ label: 'ADC principal', share: 0.68 }}
              chips={[{ label: 'Buena visión', tone: 'ally' }]}
              onHeadToHead={() => {}}
            />
            <PlayerCard
              side="enemy"
              champion={<GameIcon src={champ('Zed')?.icon} name="Zed" size="lg" />}
              name="Rival 1"
              rank={{ label: 'Platino 4 · 14 PL', winrate: 0.52, games: 381 }}
              role={{ label: 'Mid principal', share: 0.52 }}
              chips={[{ label: 'Primera vez', tone: 'bad' }]}
              onHeadToHead={() => {}}
            />
          </div>
        </Panel>
        <Panel title="Core build">
          <ItemChain
            itemMap={maps.items}
            items={[
              { id: 3031, state: 'done', caption: '56 %' },
              {
                id: 3036,
                state: 'next',
                caption: '55 %',
                changed: 'La composición enemiga lo cambió',
              },
              { id: 3033, state: 'pending', caption: '54 %' },
            ]}
          />
          <SlotOptionsGrid
            itemMap={maps.items}
            slots={[
              {
                slot: 4,
                options: [
                  { itemId: 3026, winrate: 0.536, games: 240993, chosen: true },
                  { itemId: 3139, winrate: 0.534, games: 161948 },
                ],
              },
              {
                slot: 5,
                options: [
                  { itemId: 3072, winrate: 0.542, games: 151933 },
                  { itemId: 3094, winrate: 0.592, games: 24304 },
                ],
              },
              {
                slot: 6,
                options: [
                  { itemId: 3156, winrate: 0.547, games: 24559 },
                  { itemId: 3046, winrate: 0.583, games: 5191 },
                ],
              },
            ]}
          />
        </Panel>
        <Panel title="Habilidades">
          <SkillPriority order={['Q', 'E', 'W']} />
          <SkillGrid current={9} hint="E" />
        </Panel>
        <Panel title="Runas">
          <RuneTree
            primary={tree[0]}
            secondary={tree[1]}
            selected={
              tree[0]?.slots
                .flat()
                .slice(0, 4)
                .map((r) => r.id) ?? []
            }
            shards={[5005, 5008, 5011]}
          />
        </Panel>
        <Panel title="Tabla ordenable" className="md:col-span-2">
          <DataTable
            columns={cols}
            rows={ROWS}
            rowKey={(r) => r.id}
            defaultSort={{ key: 'wr', dir: 'desc' }}
            label="Mejores picks"
          />
        </Panel>
        <Panel title="Importar" className="md:col-span-2">
          <ImportBar
            onImport={() => {}}
            auto={auto}
            onAuto={setAuto}
            include={inc}
            onInclude={setInc}
          />
        </Panel>
      </div>
    </main>
  );
}
