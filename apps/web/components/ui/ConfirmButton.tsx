'use client';

import { useEffect, useState } from 'react';

/** Botón de acción destructiva: el primer click lo "arma" (cambia el texto y se desarma solo a los 4 s), el segundo confirma. */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  className,
  testId,
  disabled,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
  testId?: string;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(t);
  }, [armed]);
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        if (!armed) return setArmed(true);
        setArmed(false);
        onConfirm();
      }}
      onBlur={() => setArmed(false)}
      aria-live="polite"
      className={`${className ?? ''} ${armed ? 'border-bad bg-bad/15 text-bad' : ''}`}
      data-testid={testId}
    >
      {armed ? confirmLabel : label}
    </button>
  );
}
