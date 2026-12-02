'use client';

import { useEffect, useState } from 'react';
import { SERVER_URL } from './config';

/** ¿El server tiene IA para pasar la voz a texto (Whisper)? Si no, la tecla para hablar usa el reconocimiento del navegador. */
export function useSttAvailable(): boolean {
  const [ok, setOk] = useState(false);
  useEffect(() => {
    fetch(`${SERVER_URL}/api/voice`)
      .then((r) => r.json())
      .then((j: { stt?: boolean }) => setOk(!!j.stt))
      .catch(() => setOk(false));
  }, []);
  return ok;
}
