'use client';

import { useState } from 'react';
import type {
  ClientCommand,
  ImportResult,
  PreGameRecommendation,
  Settings,
} from '@lolcoach/shared';
import { SERVER_URL } from '@/lib/config';
import type { DdragonMaps } from '@/lib/useDdragon';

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
    <img src={src} alt={alt} title={alt} className={`${size} rounded-lg border border-line`} />
  ) : (
    <div
      className={`${size} rounded-lg border border-dashed border-line`}
      aria-hidden
      title={alt}
    />
  );
}

/** Guarda un setting en el server; devuelve el motivo si no se pudo (antes un fallo —por ejemplo CORS— pasaba en silencio y la tecla no cambiaba). */
async function putSettings(patch: Partial<Settings>): Promise<string | null> {
  try {
    const res = await fetch(`${SERVER_URL}/api/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    return res.ok ? null : `El server rechazó el cambio (${res.status}).`;
  } catch {
    return 'No pude hablar con el server para guardar el cambio.';
  }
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
  const [saveError, setSaveError] = useState<string | null>(null);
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
      className="rounded-2xl border-2 border-accent/60 bg-panel p-6"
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
            onClick={() => send({ type: 'import', what: 'all' })}
            className="rounded-lg bg-accent px-4 py-2 font-semibold text-bg hover:opacity-90"
            data-testid="import-all"
          >
            Importar todo
          </button>
        </div>
      </div>

      {saveError && (
        <p className="mt-2 text-sm text-bad" data-testid="save-error" role="alert">
          ✕ {saveError}
        </p>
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
              onClick={() => send({ type: 'import', what: 'runes' })}
              className="rounded border border-line px-2 py-0.5 text-xs normal-case text-ink hover:border-accent"
            >
              Importar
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
          <p className="mt-2 text-sm text-dim">
            {rec.runeSource.kind === 'meta'
              ? `${pct(rec.runeSource.winrate ?? 0)} de victorias · ${rec.runeSource.games} partidas`
              : 'Sin datos de la meta'}
          </p>
        </div>

        <div>
          <h3 className="mb-2 flex items-center justify-between text-sm font-semibold uppercase tracking-wide text-dim">
            Hechizos
            <button
              type="button"
              onClick={() => send({ type: 'import', what: 'spells' })}
              className="rounded border border-line px-2 py-0.5 text-xs normal-case text-ink hover:border-accent"
            >
              Importar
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
            </p>
          )}
        </div>

        <div>
          <h3 className="mb-2 flex items-center justify-between text-sm font-semibold uppercase tracking-wide text-dim">
            Build (item set)
            <button
              type="button"
              onClick={() => send({ type: 'import', what: 'itemset' })}
              className="rounded border border-line px-2 py-0.5 text-xs normal-case text-ink hover:border-accent"
            >
              Importar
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
        {importResult && (
          <p
            className={`text-base ${importResult.ok ? 'text-ok' : 'text-bad'}`}
            data-testid="import-result"
            role="status"
          >
            {importResult.ok ? '✓ ' : '✕ '}
            {importResult.auto ? '(automático) ' : ''}
            {importResult.message}
          </p>
        )}
      </div>
    </section>
  );
}
