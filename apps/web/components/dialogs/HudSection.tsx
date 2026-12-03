'use client';

import {
  HUD_MODES,
  HUD_STAGES,
  reorder,
  resolveHud,
  slotKey,
  widgetsFor,
  type HudCustom,
  type HudMode,
  type HudPresetName,
  type HudStage,
  type Settings,
} from '@lolcoach/shared';
import { useState } from 'react';

const PRESETS: Array<{ id: HudPresetName; label: string; help: string }> = [
  {
    id: 'simple',
    label: 'Simple',
    help: 'Lo esencial: próximo ítem, «Comprá ahora», habilidad a subir y timers de objetivos.',
  },
  { id: 'full', label: 'Completo', help: 'Todo a la vista (lo secundario va en pestañas).' },
  {
    id: 'custom',
    label: 'Personalizado',
    help: 'Elegí qué mostrar y en qué orden, por etapa y por modo.',
  },
];
const STAGE_LABEL: Record<HudStage, string> = { select: 'Selección', game: 'Partida', end: 'Fin' };
const MODE_LABEL: Record<HudMode, string> = { rift: 'Grieta', aram: 'ARAM', arena: 'Arena' };

/** Preset del HUD y editor de «Personalizado»: activar/desactivar y reordenar (arrastrando) dentro de cada zona. */
export function HudSection({
  settings,
  putSetting,
}: {
  settings: Settings | null;
  putSetting: (patch: Partial<Settings>) => Promise<void>;
}) {
  const preset = settings?.hudPreset ?? 'simple';
  const custom: HudCustom = settings?.hudCustom ?? {};
  const [mode, setMode] = useState<HudMode>('rift');
  const [stage, setStage] = useState<HudStage>('game');
  const [drag, setDrag] = useState<string | null>(null);
  const key = slotKey(mode, stage);
  const slot = custom[key] ?? { hidden: [], order: [] };
  // En «Personalizado» el punto de partida es lo que ya se veía con el preset anterior.
  const base = resolveHud(preset, custom, mode, stage);
  const all = widgetsFor(mode, stage);

  const save = (next: { hidden: string[]; order: string[] }) =>
    putSetting({ hudPreset: 'custom', hudCustom: { ...custom, [key]: next } as HudCustom });
  const hiddenNow = all.filter((w) => !base.has(w.id)).map((w) => w.id as string);
  const toggle = (id: string) => {
    const hidden = new Set(preset === 'custom' ? slot.hidden : hiddenNow);
    if (hidden.has(id)) hidden.delete(id);
    else hidden.add(id);
    void save({ hidden: [...hidden], order: slot.order });
  };

  return (
    <fieldset
      className="flex flex-col gap-3 rounded-lg border border-line bg-raised p-3 text-sm"
      data-testid="hud-settings"
    >
      <legend className="px-1 font-semibold">HUD de la partida</legend>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Preset del HUD">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={preset === p.id}
            data-testid={`hud-preset-${p.id}`}
            title={p.help}
            onClick={() => void putSetting({ hudPreset: p.id })}
            className={`rounded-lg border px-3 py-1.5 ${preset === p.id ? 'border-accent text-accent' : 'border-line text-dim hover:text-ink'}`}
          >
            {p.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-dim">{PRESETS.find((p) => p.id === preset)?.help}</p>

      {preset === 'custom' && (
        <div className="flex flex-col gap-3" data-testid="hud-editor">
          <div className="flex flex-wrap gap-2">
            {HUD_STAGES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStage(s)}
                aria-pressed={stage === s}
                className={`rounded-md border px-2 py-1 text-xs ${stage === s ? 'border-accent text-accent' : 'border-line text-dim'}`}
              >
                {STAGE_LABEL[s]}
              </button>
            ))}
            <span className="mx-1 text-dim">·</span>
            {HUD_MODES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                aria-pressed={mode === m}
                className={`rounded-md border px-2 py-1 text-xs ${mode === m ? 'border-accent text-accent' : 'border-line text-dim'}`}
              >
                {MODE_LABEL[m]}
              </button>
            ))}
          </div>
          {(['main', 'dock'] as const).map((zone) => {
            const ws = all
              .filter((w) => w.zone === zone)
              .sort((a, b) => base.rank(a.id) - base.rank(b.id));
            if (ws.length === 0) return null;
            return (
              <div key={zone}>
                <div className="mb-1 text-xs uppercase tracking-wide text-dim">
                  {zone === 'main' ? 'Siempre a la vista' : 'Pestañas de información'}
                  {ws.length > 1 && ' · arrastrá para ordenar'}
                </div>
                <ul className="flex flex-col gap-1">
                  {ws.map((w) => (
                    <li
                      key={w.id}
                      draggable
                      data-testid={`hud-w-${w.id}`}
                      onDragStart={() => setDrag(w.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        const o = drag ? reorder(slot.order, mode, stage, drag, w.id) : null;
                        if (o)
                          void save({
                            hidden: [...(preset === 'custom' ? slot.hidden : hiddenNow)],
                            order: o,
                          });
                        setDrag(null);
                      }}
                      className="flex cursor-grab items-center gap-2 rounded-md border border-line bg-panel px-2 py-1.5"
                    >
                      <span aria-hidden className="text-dim">
                        ⋮⋮
                      </span>
                      <label className="flex flex-1 items-center gap-2">
                        <input
                          type="checkbox"
                          checked={base.has(w.id)}
                          onChange={() => toggle(w.id)}
                        />
                        {w.label}
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
          <button
            type="button"
            data-testid="hud-reset"
            onClick={() => void putSetting({ hudPreset: 'simple', hudCustom: {} })}
            className="self-start rounded-lg border border-line px-3 py-1 text-xs hover:border-accent"
          >
            Restablecer
          </button>
        </div>
      )}
      <p className="text-xs text-dim">
        El próximo ítem, «Comprá ahora» y la habilidad a subir siempre se muestran. Lo elegido se
        guarda en tu PC y queda al actualizar la app.
      </p>
    </fieldset>
  );
}
