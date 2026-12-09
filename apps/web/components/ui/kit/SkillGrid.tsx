export type SkillKey = 'Q' | 'W' | 'E' | 'R';
const ROWS: SkillKey[] = ['Q', 'W', 'E', 'R'];
const R_LEVELS = new Set([6, 11, 16]);

/** Letra de la habilidad en una casilla (la Live API no trae los íconos de habilidades). */
export function SkillBadge({ k, size = 'md' }: { k: SkillKey; size?: 'sm' | 'md' }) {
  return (
    <span
      className={`grid shrink-0 place-items-center rounded-md border border-line bg-panel2 font-bold text-ink ${
        size === 'sm' ? 'size-5 text-[11px]' : 'size-8 text-sm'
      }`}
      title={`Habilidad ${k}`}
    >
      {k}
    </span>
  );
}

/** Prioridad de habilidades: Q → E → W (la que se sube primero a la que se sube última). */
export function SkillPriority({ order }: { order: ReadonlyArray<SkillKey> }) {
  return (
    <ol
      className="flex items-center gap-1.5"
      data-testid="skill-priority"
      aria-label="Prioridad de habilidades"
    >
      {order.map((k, i) => (
        <li key={k} className="flex items-center gap-1.5">
          <SkillBadge k={k} />
          {i < order.length - 1 && (
            <span className="text-dim" aria-hidden>
              →
            </span>
          )}
        </li>
      ))}
    </ol>
  );
}

/**
 * Grilla de niveles 1–18 (filas Q/W/E/R). `levels[i]` = la habilidad que se sube en el nivel i+1 (si se conoce).
 * Siempre marca la definitiva (R) en 6, 11 y 16; `current` resalta el nivel actual y `hint` la habilidad a subir ahora.
 */
export function SkillGrid({
  levels,
  current,
  hint,
}: {
  levels?: ReadonlyArray<SkillKey | null>;
  current?: number;
  hint?: SkillKey | null;
}) {
  return (
    <div className="overflow-x-auto" data-testid="skill-grid">
      <table className="border-collapse text-[11px]" aria-label="Orden de habilidades por nivel">
        <thead>
          <tr>
            <th className="w-5" />
            {Array.from({ length: 18 }, (_, i) => (
              <th
                key={i}
                className={`num size-[18px] min-w-[18px] font-medium ${current === i + 1 ? 'text-accent' : 'text-dim'}`}
              >
                {i + 1}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((r) => (
            <tr key={r}>
              <th className={`pr-1 text-left font-bold ${hint === r ? 'text-accent' : 'text-ink'}`}>
                {r}
              </th>
              {Array.from({ length: 18 }, (_, i) => {
                const lvl = i + 1;
                const set = levels ? levels[i] === r : r === 'R' && R_LEVELS.has(lvl);
                return (
                  <td
                    key={i}
                    className={`size-[18px] min-w-[18px] border border-line/70 text-center ${
                      set ? 'bg-ally/25 font-bold text-ink' : current === lvl ? 'bg-accent/10' : ''
                    }`}
                  >
                    {set ? r : ''}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
