'use client';

/** Pestañas tipo «Ban · Pick · Equipamiento»: la activa es una píldora grande. */
export function PillTabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
  testId,
}: {
  tabs: ReadonlyArray<{ id: T; label: string; dot?: boolean }>;
  value: T;
  onChange: (id: T) => void;
  label: string;
  testId?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex gap-1 rounded-lg bg-panel2 p-1"
      data-testid={testId}
    >
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          data-testid={testId ? `${testId}-${t.id}` : undefined}
          className={`relative flex-1 rounded-md px-4 py-1.5 text-sm font-semibold transition-colors ${
            value === t.id
              ? 'bg-raised text-ink shadow-[inset_0_0_0_1px_var(--color-line)]'
              : 'text-dim hover:text-ink'
          }`}
        >
          {t.label}
          {t.dot && (
            <span
              className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-accent"
              aria-hidden
            />
          )}
        </button>
      ))}
    </div>
  );
}
