'use client';

import { useExpiring } from '@/lib/noticeTiming';

import { useEffect, useRef, useState } from 'react';
import { STAT_SHARDS } from '@lolcoach/shared';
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
import { GameImage } from '@/components/ui/GameImage';
import { count } from '@lolcoach/shared';

const pct = (n: number) => `${Math.round(n * 100)}%`;

function Icon({
  src,
  alt,
  size = 'size-10',
}: {
  src: string | undefined;
  alt: string;
  size?: string;
}) {
  return src ? (
    <GameImage
      src={src}
      alt={alt}
      title={alt}
      className={`${size} rounded-lg border border-line`}
    />
  ) : (
    <div
      className={`${size} rounded-lg border border-dashed border-line`}
      aria-hidden
      title={alt}
    />
  );
}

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
  const rune = (id: number) => maps.runes.get(id);
  const [d, f] = [rec.spells.spell1Id, rec.spells.spell2Id];
  const spell = (id: number) => maps.spells.get(id);
  const flashKey = settings?.flashKey ?? rec.flashKey;
  const autoImport = settings?.autoImport ?? false;
  const item = (id: number) => maps.items.get(id);
  const spellsApplied = importResult?.parts
    .filter((p) => p.what === 'spells' && p.spells)
    .map((p) => ({ ok: p.ok, actual: p.spells!.actual }))
    .at(-1);

  return (
    <section
      className="rounded-2xl border-2 border-accent/60 bg-panel p-4 sm:p-6"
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

      <div className="mt-5 grid gap-6 md:grid-cols-3">
        <div>
          <h3 className="mb-2 flex items-center justify-between text-sm font-semibold uppercase tracking-wide text-dim">
            Runas
            <button
              type="button"
              onClick={() => doImport('runes')}
              disabled={busy !== null}
              className="rounded border border-line px-2 py-0.5 text-xs normal-case text-ink hover:border-accent"
            >
              {label('runes', 'Importar')}
            </button>
          </h3>
          <div className="flex items-center gap-2">
            <Icon
              src={treeOf(rec.runes.primaryStyleId)?.icon}
              alt={treeOf(rec.runes.primaryStyleId)?.name ?? 'Árbol principal'}
            />
            {rec.runes.selectedPerkIds.slice(0, 4).map((id) => (
              <Icon
                key={id}
                src={rune(id)?.icon}
                alt={rune(id)?.name ?? `Runa ${id}`}
                size="size-9"
              />
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2">
            <Icon
              src={treeOf(rec.runes.subStyleId)?.icon}
              alt={treeOf(rec.runes.subStyleId)?.name ?? 'Árbol secundario'}
              size="size-8"
            />
            {rec.runes.selectedPerkIds.slice(4).map((id) => (
              <Icon
                key={id}
                src={rune(id)?.icon}
                alt={rune(id)?.name ?? `Runa ${id}`}
                size="size-8"
              />
            ))}
          </div>
          <div className="mt-2 flex items-center gap-2" data-testid="shards">
            {rec.runes.statShardIds.map((id, i) => (
              <GameImage
                key={`${id}-${i}`}
                src={STAT_SHARDS[id]?.icon}
                alt={STAT_SHARDS[id]?.name ?? `Fragmento ${id}`}
                className="size-6 rounded-full"
              />
            ))}
          </div>
          <p className="mt-2 text-sm text-dim">
            {rec.runeSource.kind === 'meta'
              ? `${pct(rec.runeSource.winrate ?? 0)} de victorias · ${count(rec.runeSource.games, 'partida', 'partidas')}`
              : 'Sin datos de la meta'}
          </p>
        </div>

        <div>
          <h3 className="mb-2 flex items-center justify-between text-sm font-semibold uppercase tracking-wide text-dim">
            Hechizos
            <button
              type="button"
              onClick={() => doImport('spells')}
              disabled={busy !== null}
              className="rounded border border-line px-2 py-0.5 text-xs normal-case text-ink hover:border-accent"
            >
              {label('spells', 'Importar')}
            </button>
          </h3>
          <div className="flex gap-4">
            {[
              ['D', d],
              ['F', f],
            ].map(([key, id]) => (
              <div key={String(key)} className="flex flex-col items-center gap-1">
                <Icon
                  src={spell(Number(id))?.icon}
                  alt={spell(Number(id))?.name ?? `Hechizo ${id}`}
                  size="size-12"
                />
                <span className="text-sm font-semibold text-dim">{key}</span>
              </div>
            ))}
          </div>
          {spellsApplied && (
            <p
              className={`mt-3 text-sm ${spellsApplied.ok ? 'text-ok' : 'text-bad'}`}
              data-testid="spells-in-client"
            >
              {spellsApplied.actual
                ? `En el cliente: D ${spell(spellsApplied.actual.d)?.name ?? spellsApplied.actual.d} · F ${spell(spellsApplied.actual.f)?.name ?? spellsApplied.actual.f}`
                : 'Importados (no pude leer qué quedó en el cliente)'}
              {!spellsApplied.ok ? ' — no coincide con lo pedido' : ''}
            </p>
          )}
          {rec.skillOrder.length > 0 && (
            <p className="mt-3 text-sm text-dim" data-testid="skill-order">
              Habilidades: {rec.skillOrder.join(' > ')}
              {rec.skillStart.length > 0 && ` · primeros niveles: ${rec.skillStart.join(' ')}`}
            </p>
          )}
        </div>

        <div>
          <h3 className="mb-2 flex items-center justify-between text-sm font-semibold uppercase tracking-wide text-dim">
            Build (item set)
            <button
              type="button"
              onClick={() => doImport('itemset')}
              disabled={busy !== null}
              className="rounded border border-line px-2 py-0.5 text-xs normal-case text-ink hover:border-accent"
            >
              {label('itemset', 'Importar')}
            </button>
          </h3>
          <ul className="space-y-1.5">
            {rec.itemSet.blocks.map((b) => (
              <li key={b.name} className="flex items-center gap-2">
                <span className="w-24 shrink-0 text-xs text-dim">{b.name}</span>
                <span className="flex flex-wrap gap-1">
                  {b.itemIds.map((id) => (
                    <Icon
                      key={id}
                      src={item(id)?.icon}
                      alt={item(id)?.name ?? `Ítem ${id}`}
                      size="size-7"
                    />
                  ))}
                </span>
              </li>
            ))}
          </ul>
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
