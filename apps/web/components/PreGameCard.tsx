'use client';

import { useExpiring } from '@/lib/noticeTiming';

import { useEffect, useRef, useState } from 'react';
import type {
  ClientCommand,
  ImportResult,
  PreGameRecommendation,
  Settings,
} from '@lolcoach/shared';
import { useToast } from '@/components/ui/Toast';
import { putSettings } from '@/lib/putSettings';
import type { DdragonMaps } from '@/lib/useDdragon';
import { MetaProfileSwitch } from './hud/MetaProfileSwitch';
import { count } from '@lolcoach/shared';
import { pct } from '@/lib/format';
import { Panel } from '@/components/ui/kit/Panel';
import { LateItems } from './LateItems';
import { ProfileCompare } from './ProfileCompare';
import { PillTabs } from '@/components/ui/kit/Tabs';
import { RuneTree } from '@/components/ui/kit/RuneTree';
import {
  AbilityStrip,
  SkillPathGrid,
  SkillPriorityIcons,
  SpellPair,
} from '@/components/ui/kit/BuildParts';
import { useAbilities } from '@/lib/useAbilities';
import { ItemChain } from '@/components/ui/kit/ItemChain';

export function PreGameCard({
  rec,
  maps,
  settings,
  importResult,
  send,
}: {
  rec: PreGameRecommendation | null;
  maps: DdragonMaps;
  settings: Settings | null;
  importResult: ImportResult | null;
  send: (cmd: ClientCommand) => void;
}) {
  const { value: saveError, set: setSaveError, hover: saveHover } = useExpiring<string>();
  const {
    value: shownImport,
    set: setShownImport,
    hover: importHover,
  } = useExpiring<NonNullable<typeof importResult>>();
  const { toast } = useToast();
  const abilities = useAbilities(rec?.championId);
  const [view, setView] = useState<'mine' | 'compare'>('mine');
  // Feedback inmediato: "Importando…" desde el click hasta que llega el resultado (o 10 s), y un aviso con el resultado.
  const [busy, setBusy] = useState<string | null>(null);
  const lastResult = useRef(importResult);
  useEffect(() => {
    if (importResult && importResult !== lastResult.current) {
      lastResult.current = importResult;
      setShownImport(importResult);
      setBusy(null);
      if (!importResult.auto) toast(importResult.ok ? 'ok' : 'error', importResult.message);
    }
  }, [importResult, toast, setShownImport]);
  useEffect(() => {
    if (!busy) return;
    const t = setTimeout(() => {
      setBusy(null);
      toast('error', 'El cliente de LoL no respondió. Revisá que siga abierto y probá de nuevo.');
    }, 10_000);
    return () => clearTimeout(t);
  }, [busy, toast]);
  const doImport = (what: 'all' | 'runes' | 'spells' | 'itemset') => {
    setBusy(what);
    send({ type: 'import', what });
  };
  const label = (what: string, text: string) =>
    busy === what ? (
      <>
        <span className="spinner" aria-hidden="true" /> Importando…
      </>
    ) : (
      text
    );
  if (!rec)
    return (
      <p className="text-lg text-dim" data-testid="pregame-empty">
        Elegí un campeón y te muestro las runas, los hechizos y la build recomendados.
      </p>
    );
  const treeOf = (id: number) => maps.trees.get(id);
  const [d, f] = [rec.spells.spell1Id, rec.spells.spell2Id];
  const spell = (id: number) => maps.spells.get(id);
  const flashKey = settings?.flashKey ?? rec.flashKey;
  const autoImport = settings?.autoImport ?? false;
  const spellsApplied = importResult?.parts
    .filter((p) => p.what === 'spells' && p.spells)
    .map((p) => ({ ok: p.ok, actual: p.spells!.actual }))
    .at(-1);

  return (
    <section
      className="rounded-xl border border-accent/50 bg-panel/90 p-4"
      aria-label="Recomendación de champ select"
      data-testid="pregame"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm font-semibold uppercase tracking-wide text-accent">
          Runas, hechizos y build · {rec.championName}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2 text-dim">
            Destello en
            <select
              value={flashKey}
              onChange={async (e) =>
                setSaveError(await putSettings({ flashKey: e.target.value as 'D' | 'F' }))
              }
              className="rounded-lg border border-line bg-bg px-2 py-1 text-ink"
              data-testid="flash-key"
            >
              <option value="D">D</option>
              <option value="F">F</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => doImport('all')}
            disabled={busy !== null}
            className="rounded-lg bg-accent px-4 py-2 font-semibold text-bg hover:opacity-90"
            data-testid="import-all"
          >
            {label('all', 'Importar todo')}
          </button>
        </div>
      </div>

      {saveError && (
        <p className="mt-2 text-sm text-bad" data-testid="save-error" role="alert" {...saveHover}>
          ✕ {saveError}
        </p>
      )}
      {rec.meta && (
        <div className="mt-2">
          <MetaProfileSwitch meta={rec.meta} maps={maps} />
        </div>
      )}
      <p className="mt-2 text-base text-dim" data-testid="pregame-reason">
        {rec.reason}
      </p>
      {rec.runeSource.repaired && (
        <p className="mt-1 text-sm text-accent" data-testid="rune-repaired">
          ⚠ Usé una página por defecto para tu clase
          {rec.runeSource.problems[0] ? ` (${rec.runeSource.problems[0]})` : ''}.
        </p>
      )}
      {rec.personal.map((b) => (
        <p key={`${b.kind}-${b.key}`} className="mt-1 text-sm text-ok" data-testid="personal-badge">
          <span className="mr-1.5 rounded-full border border-ok/50 bg-ok/10 px-2 py-0.5 text-xs font-semibold">
            Para vos
          </span>
          {b.text}
        </p>
      ))}
      {rec.notes.map((n) => (
        <p key={n} className="mt-1 text-sm text-accent" data-testid="pregame-note">
          ⚠ {n}
        </p>
      ))}

      <div className="mt-3">
        <PillTabs<'mine' | 'compare'>
          label="Recomendación o comparación de perfiles"
          testId="pregame-view"
          value={view}
          onChange={setView}
          tabs={[
            { id: 'mine', label: 'Mi recomendación' },
            { id: 'compare', label: 'Recomendado vs High elo' },
          ]}
        />
      </div>
      {view === 'compare' && (
        <div className="mt-3">
          <ProfileCompare championId={rec.championId} role={rec.position} maps={maps} />
        </div>
      )}
      <div className={view === 'mine' ? '' : 'hidden'}>
        <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <Panel
            title="Runas"
            aside={
              <span className="flex items-center gap-3">
                {rec.runeSource.kind === 'meta' && (
                  <span className="num">
                    {pct(rec.runeSource.winrate ?? 0)} WR (
                    {count(rec.runeSource.games, 'partida', 'partidas')})
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => doImport('runes')}
                  disabled={busy !== null}
                  className="rounded border border-line px-2 py-0.5 text-xs text-ink hover:border-accent"
                >
                  {label('runes', 'Importar')}
                </button>
              </span>
            }
            testId="rune-panel"
          >
            <RuneTree
              primary={treeOf(rec.runes.primaryStyleId)}
              secondary={treeOf(rec.runes.subStyleId)}
              selected={rec.runes.selectedPerkIds}
              shards={rec.runes.statShardIds}
            />
            {rec.runeSource.kind !== 'meta' && (
              <p className="text-xs text-dim">Sin datos de la meta</p>
            )}
          </Panel>

          <div className="flex min-w-0 flex-col gap-4">
            <Panel title="Habilidades" testId="skill-panel">
              {rec.skillOrder.length > 0 ? (
                <>
                  <AbilityStrip abilities={abilities} />
                  <h4 className="text-xs font-semibold uppercase tracking-wide text-dim">
                    Prioridad
                  </h4>
                  <SkillPriorityIcons order={rec.skillOrder} abilities={abilities} />
                  <SkillPathGrid
                    priority={rec.skillOrder.filter((k): k is 'Q' | 'W' | 'E' => k !== 'R')}
                    abilities={abilities}
                  />
                  <p className="sr-only" data-testid="skill-order">
                    Habilidades: {rec.skillOrder.join(' > ')}
                    {rec.skillStart.length > 0 &&
                      ` · primeros niveles: ${rec.skillStart.join(' ')}`}
                  </p>
                </>
              ) : (
                <p className="text-sm text-dim">Sin datos de orden de habilidades.</p>
              )}
            </Panel>

            <Panel
              title="Hechizos"
              aside={
                <button
                  type="button"
                  onClick={() => doImport('spells')}
                  disabled={busy !== null}
                  className="rounded border border-line px-2 py-0.5 text-xs text-ink hover:border-accent"
                >
                  {label('spells', 'Importar')}
                </button>
              }
            >
              <SpellPair ids={[d, f]} spells={maps.spells} />
              {spellsApplied && (
                <p
                  className={`text-sm ${spellsApplied.ok ? 'text-ok' : 'text-bad'}`}
                  data-testid="spells-in-client"
                >
                  {spellsApplied.actual
                    ? `En el cliente: D ${spell(spellsApplied.actual.d)?.name ?? spellsApplied.actual.d} · F ${spell(spellsApplied.actual.f)?.name ?? spellsApplied.actual.f}`
                    : 'Importados (no pude leer qué quedó en el cliente)'}
                  {!spellsApplied.ok ? ' — no coincide con lo pedido' : ''}
                </p>
              )}
            </Panel>
          </div>
        </div>

        <Panel
          className="mt-4"
          title="Build (item set)"
          aside={
            <button
              type="button"
              onClick={() => doImport('itemset')}
              disabled={busy !== null}
              className="rounded border border-line px-2 py-0.5 text-xs text-ink hover:border-accent"
            >
              {label('itemset', 'Importar')}
            </button>
          }
          testId="itemset-panel"
        >
          <ul className="grid gap-x-8 gap-y-3 md:grid-cols-2">
            {rec.itemSet.blocks.map((b) => (
              <li key={b.name} className="flex flex-col gap-1">
                <span className="text-xs font-semibold uppercase tracking-wide text-dim">
                  {b.name}
                </span>
                <ItemChain
                  items={b.itemIds.map((id) => ({ id }))}
                  itemMap={maps.items}
                  size="md"
                  arrows={/core|camino|build/i.test(b.name)}
                />
              </li>
            ))}
          </ul>
        </Panel>
        <div className="mt-4">
          <LateItems
            championId={rec.championId}
            role={rec.position}
            profile={rec.meta?.profile ?? 'standard'}
            maps={maps}
          />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <label className="flex items-center gap-3 text-base">
          <input
            type="checkbox"
            checked={autoImport}
            data-testid="auto-import"
            onChange={(e) => {
              if (!e.target.checked)
                return send({ type: 'set_auto_import', enabled: false, confirmed: false });
              const ok = window.confirm(
                'Al bloquear tu campeón voy a importar solo las runas, los hechizos y el item set al cliente (reemplazo la página "Nahizu Sensei – <campeón>"; tus otras páginas no se tocan). ¿Activar?',
              );
              if (ok) send({ type: 'set_auto_import', enabled: true, confirmed: true });
            }}
          />
          Importar solo al bloquear campeón
        </label>
        {shownImport && (
          <p
            {...importHover}
            className={`text-base ${shownImport.ok ? 'text-ok' : 'text-bad'}`}
            data-testid="import-result"
            role="status"
          >
            {shownImport.ok ? '✓ ' : '✕ '}
            {shownImport.auto ? '(automático) ' : ''}
            {shownImport.message}
          </p>
        )}
      </div>
    </section>
  );
}
