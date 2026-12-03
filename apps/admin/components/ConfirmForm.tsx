'use client';

import type { ReactNode } from 'react';

/** Formulario con confirmación del navegador: las acciones destructivas mandan `confirmed=yes` solo si aceptás. */
export function ConfirmForm({
  action,
  message,
  children,
  className,
}: {
  action: (f: FormData) => void | Promise<void>;
  message: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <form
      action={action}
      className={className}
      onSubmit={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      <input type="hidden" name="confirmed" value="yes" />
      {children}
    </form>
  );
}
