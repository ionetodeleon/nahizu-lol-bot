'use client';

/** «Importar» + «Auto-importar» + «Incluir: Runas · Hechizos · Ítems». Solo recomienda: importar es una acción tuya, nunca automática en el juego. */
export function ImportBar({
  onImport,
  auto,
  onAuto,
  include,
  onInclude,
  status,
}: {
  onImport: () => void;
  auto: boolean;
  onAuto: (v: boolean) => void;
  include: { runes: boolean; spells: boolean; items: boolean };
  onInclude: (v: { runes: boolean; spells: boolean; items: boolean }) => void;
  status?: string | null;
}) {
  const box = (k: 'runes' | 'spells' | 'items', label: string) => (
    <label className="inline-flex items-center gap-1 text-xs text-dim">
      <input
        type="checkbox"
        checked={include[k]}
        onChange={(e) => onInclude({ ...include, [k]: e.target.checked })}
      />
      {label}
    </label>
  );
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2" data-testid="import-bar">
      <button
        type="button"
        onClick={onImport}
        className="rounded-md bg-ally px-4 py-1.5 text-sm font-semibold text-white"
        data-testid="import-now"
      >
        Importar
      </button>
      <label className="inline-flex items-center gap-2 text-xs text-dim">
        <input
          type="checkbox"
          role="switch"
          checked={auto}
          onChange={(e) => onAuto(e.target.checked)}
        />
        Auto-importar
      </label>
      <div className="flex items-center gap-3">
        <span className="text-xs text-dim">Incluir:</span>
        {box('runes', 'Runas')}
        {box('spells', 'Hechizos')}
        {box('items', 'Ítems')}
      </div>
      {status && <span className="text-xs text-ok">{status}</span>}
    </div>
  );
}
