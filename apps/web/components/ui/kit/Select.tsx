'use client';

/** Selector compacto (variante de runas, rol, hechizos, «vs» rival). */
export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange: (v: T) => void;
  testId?: string;
}) {
  return (
    <label className="inline-flex items-center gap-1.5 rounded-md border border-line bg-panel2 px-2 py-1 text-sm text-ink">
      <span className="sr-only">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        aria-label={label}
        data-testid={testId}
        className="bg-transparent pr-1 text-sm font-medium outline-none"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} className="bg-panel">
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
