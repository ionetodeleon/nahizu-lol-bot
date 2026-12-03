'use client';

import { useEffect, useState } from 'react';
import { metaLine, type MetaSummaryInfo } from '@lolcoach/shared';
import { SERVER_URL } from '@/lib/config';
import { appVersion, checkForUpdate, isTauri, type AvailableUpdate } from '@/lib/tauri';
import { CONTACT_EMAIL, DISCORD_USER, SITE_URL } from '@/lib/links';
import { Dialog } from './Dialog';

/** Aviso legal de Riot (obligatorio para herramientas de terceros). */
export const RIOT_LEGAL =
  'Nahizu Sensei no está respaldado por Riot Games y no refleja las opiniones de Riot Games ni de nadie que esté oficialmente involucrado en la producción o la administración de League of Legends. League of Legends y Riot Games son marcas comerciales o marcas registradas de Riot Games, Inc.';

export function AboutDialog({ onClose, onReport }: { onClose: () => void; onReport?: () => void }) {
  const [version, setVersion] = useState<string | null>(null);
  const [update, setUpdate] = useState<AvailableUpdate | null | 'none'>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [meta, setMeta] = useState<MetaSummaryInfo | null | undefined>(undefined);
  useEffect(() => void appVersion().then(setVersion), []);
  useEffect(() => {
    fetch(`${SERVER_URL}/api/meta/summary`)
      .then((r) => r.json() as Promise<{ summary: MetaSummaryInfo | null }>)
      .then((r) => setMeta(r.summary))
      .catch(() => setMeta(null));
  }, []);

  const search = async () => {
    setBusy(true);
    setUpdate((await checkForUpdate()) ?? 'none');
    setBusy(false);
  };

  return (
    <Dialog title="Acerca de Nahizu Sensei" onClose={onClose} testId="about-dialog">
      <div className="flex flex-col gap-4 text-sm leading-relaxed">
        <img src="/logo-horizontal.svg" alt="Nahizu Sensei" className="h-14 w-auto self-start" />
        <p>
          Asistente local de runas, hechizos e ítems en tiempo real. Recomienda según los datos del
          parche y la composición de la partida; <strong>no automatiza nada del juego</strong>: solo
          muestra lo que ya ves y, si lo pedís, importa runas, hechizos e item set al cliente.
        </p>
        <p className="num text-dim" data-testid="version">
          Versión {version ?? 'de desarrollo'}
        </p>
        {meta !== undefined && (
          <p className="num text-dim" data-testid="meta-line">
            {metaLine(meta)}
          </p>
        )}
        {isTauri() && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => void search()}
              className="rounded-lg border border-line px-4 py-2 hover:border-accent disabled:opacity-50"
            >
              {busy ? 'Buscando…' : 'Buscar actualizaciones'}
            </button>
            {update === 'none' && <span className="text-ok">Ya tenés la última versión.</span>}
            {update && update !== 'none' && (
              <button
                type="button"
                onClick={() => void update.install(setProgress)}
                className="rounded-lg bg-accent px-4 py-2 font-semibold text-bg"
              >
                {progress === null ? `Instalar ${update.version}` : `Descargando… ${progress}%`}
              </button>
            )}
          </div>
        )}
        <p className="rounded-lg border border-line bg-raised p-4 text-dim" data-testid="legal">
          {RIOT_LEGAL}
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-1" data-testid="about-links">
          <a
            href={`${SITE_URL}/privacidad`}
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline"
          >
            Política de privacidad
          </a>
          <a
            href={`${SITE_URL}/terminos`}
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline"
          >
            Términos de uso
          </a>
          <a
            href={SITE_URL}
            target="_blank"
            rel="noreferrer"
            className="text-accent hover:underline"
          >
            Sitio web
          </a>
        </p>
        {onReport && (
          <button
            type="button"
            onClick={onReport}
            className="self-start rounded-lg border border-line px-4 py-2 hover:border-accent"
            data-testid="open-report"
          >
            Reportar un problema
          </button>
        )}
        <p className="text-xs text-dim">
          Contacto: Discord {DISCORD_USER} · {CONTACT_EMAIL}
        </p>
        <p className="text-xs text-dim">
          Datos: Data Dragon y API de Riot Games. Hecho con cariño para jugar mejor, no para
          reemplazar tu criterio.
        </p>
      </div>
    </Dialog>
  );
}
