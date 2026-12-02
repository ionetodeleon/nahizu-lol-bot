'use client';

import { useCallback, useEffect, useState } from 'react';

/** Estado con respaldo en localStorage (preferencias de la UI: panel plegado, sonido). Si el storage falla, vive solo en memoria. */
export function usePersistentState<T>(key: string, initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(`nahizu:${key}`);
      if (raw !== null) setValue(JSON.parse(raw) as T);
    } catch {
      /* sin storage: queda el valor inicial */
    }
  }, [key]);
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        window.localStorage.setItem(`nahizu:${key}`, JSON.stringify(v));
      } catch {
        /* no se pudo guardar */
      }
    },
    [key],
  );
  return [value, set];
}
