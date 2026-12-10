'use client';

import { PLATFORMS, type Settings } from '@lolcoach/shared';
import { useCallback, useEffect, useState } from 'react';
import { SERVER_URL } from '@/lib/config';
import type { AccessStatus } from '@/lib/useAccess';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { useToast } from '@/components/ui/Toast';
import { Dialog } from './Dialog';
import { LanSection } from './LanSection';
import { DuoSection } from './DuoSection';
import { ElevationSection } from './ElevationSection';
import { HotkeysSection } from './HotkeysSection';
import { VoiceSection } from './VoiceSection';
import { NoticesSection } from './NoticesSection';
import { HudSection } from './HudSection';
import { DiagnosticsSection } from './DiagnosticsSection';

type Status = Record<
  'riotApiKey' | 'llmApiKey' | 'llmBaseUrl' | 'llmModel',
  { set: boolean; source: 'env' | 'file' | null; last4: string | null; value: string | null }
>;

const FIELDS: Array<{
  name: keyof Status;
  label: string;
  help: string;
  secret: boolean;
  placeholder: string;
}> = [
  {
    name: 'riotApiKey',
    label: 'Key de Riot (opcional)',
    help: 'Para el scouting de rivales y la meta. Se pide gratis en developer.riotgames.com (las de desarrollo vencen cada 24 h).',
    secret: true,
    placeholder: 'RGAPI-…',
  },
  {
    name: 'llmApiKey',
    label: 'Key de la IA (opcional)',
    help: 'Con IA, las elecciones dentro de la build se razonan; sin ella funciona igual con el motor. Gratis en console.groq.com → API Keys.',
    secret: true,
    placeholder: 'gsk_…',
  },
  {
    name: 'llmBaseUrl',
    label: 'URL del proveedor de IA',
    help: 'Cualquier API compatible con OpenAI. Por defecto Groq.',
    secret: false,
    placeholder: 'https://api.groq.com/openai/v1',
  },
  {
    name: 'llmModel',
    label: 'Modelo',
    help: 'Por defecto openai/gpt-oss-120b.',
    secret: false,
    placeholder: 'openai/gpt-oss-120b',
  },
];

interface MetaStatus {
  status: string;
  imported: string[];
  upToDate: string[];
  message: string;
  at: number;
}

async function api<T>(
  path: string,
  init?: RequestInit,
): Promise<{ ok: boolean; status: number; data: T | null }> {
  try {
    const res = await fetch(`${SERVER_URL}${path}`, {
      ...init,
      // `Content-Type: application/json` solo si hay cuerpo: un POST sin cuerpo con ese encabezado lo rechazan los servers ("Body cannot be empty…").
      headers: {
        ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init?.headers ?? {}),
      },
    });
    return {
      ok: res.ok,
      status: res.status,
      data: (await res.json().catch(() => null)) as T | null,
    };
  } catch {
    return { ok: false, status: 0, data: null };
  }
}

/** Configuración: keys guardadas SOLO en este equipo (carpeta de datos de la app), nunca en el repo ni dentro del instalador. */
type TabId = 'general' | 'hud' | 'privacy' | 'voice' | 'connection' | 'diagnostic';
const TABS: ReadonlyArray<{ id: TabId; label: string }> = [
  { id: 'general', label: 'General' },
  { id: 'hud', label: 'HUD en partida' },
  { id: 'privacy', label: 'Privacidad y bienestar' },
  { id: 'voice', label: 'Voz y atajos' },
  { id: 'connection', label: 'Conexión y datos' },
  { id: 'diagnostic', label: 'Diagnóstico' },
];

/** Panel de una pestaña: todos quedan montados (los campos no pierden lo escrito) y solo se ve el activo. */
function Pane({ id, active, children }: { id: TabId; active: TabId; children: React.ReactNode }) {
  return (
    <div
      role="tabpanel"
      id={`settings-pane-${id}`}
      aria-labelledby={`settings-tab-${id}`}
      hidden={active !== id}
      className="flex flex-col gap-5"
      data-testid={`settings-pane-${id}`}
    >
      {children}
    </div>
  );
}

export function SettingsDialog({
  settings,
  access,
  onSignOut,
  onShowIntro,
  onClose,
}: {
  settings: Settings | null;
  access?: AccessStatus | null;
  onSignOut?: () => Promise<void>;
  onShowIntro?: () => void;
  onClose: () => void;
}) {
  const { toast } = useToast();
  const viaProxy = access?.mode === 'proxy';
  const [tab, setTab] = useState<TabId>('general');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<Status | null>(null);
  const [supervised, setSupervised] = useState(false);
  const [draft, setDraft] = useState<Partial<Record<keyof Status, string>>>({});
  const [msg, setMsg] = useState<{ tone: 'ok' | 'bad'; text: string } | null>(null);
  const [needsRestart, setNeedsRestart] = useState(false);
  const [meta, setMeta] = useState<MetaStatus | null>(null);
  const [metaBusy, setMetaBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api<{ status: Status; supervised: boolean }>('/api/secrets');
    if (r.data) {
      setStatus(r.data.status);
      setSupervised(r.data.supervised);
    } else
      setMsg({
        tone: 'bad',
        text: 'No pude hablar con la app local. Cerrala y volvé a abrirla; si sigue igual, reinstalá la última versión.',
      });
  }, []);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    void api<MetaStatus>('/api/meta/status').then((r) => setMeta(r.data));
  }, []);

  const syncMeta = async () => {
    setMetaBusy(true);
    const r = await api<MetaStatus>('/api/meta/sync', { method: 'POST' });
    setMeta(r.data);
    setMetaBusy(false);
    if (!r.data)
      toast('error', 'No pude buscar la meta. Revisá tu conexión a internet y probá de nuevo.');
    else if (r.data.status === 'error' || !r.ok) toast('error', r.data.message);
    else toast('ok', r.data.message || 'Meta al día.');
  };

  const save = async (patch: Record<string, string | null>) => {
    setSaving(true);
    const r = await api<{
      error?: string;
      issues?: Array<{ path: string; message: string }>;
      status?: Status;
    }>('/api/secrets', {
      method: 'PUT',
      body: JSON.stringify(patch),
    });
    setSaving(false);
    if (r.ok) {
      toast('ok', 'Guardado en este equipo.');
      setMsg({ tone: 'ok', text: 'Guardado en este equipo.' });
      setNeedsRestart(true);
      setDraft({});
      if (r.data?.status) setStatus(r.data.status);
    } else {
      const why = r.data?.issues?.[0]
        ? `${r.data.issues[0].path}: ${r.data.issues[0].message}`
        : r.status === 0
          ? 'no hay conexión con la app local'
          : 'la app local rechazó el valor';
      const text = `No se guardó: ${why}. Revisá lo que escribiste y probá de nuevo.`;
      toast('error', text);
      setMsg({ tone: 'bad', text });
    }
  };

  const onSave = () => {
    const patch: Record<string, string | null> = {};
    for (const f of FIELDS) {
      const v = draft[f.name]?.trim();
      if (v) patch[f.name] = v;
    }
    if (Object.keys(patch).length === 0) {
      toast('info', 'No cambiaste nada: escribí una key o un valor para guardar.');
      return setMsg({ tone: 'bad', text: 'No cambiaste nada.' });
    }
    void save(patch);
  };

  const restart = async () => {
    const r = await api<{ restarting: boolean }>('/api/restart', { method: 'POST' });
    setMsg(
      r.data?.restarting
        ? { tone: 'ok', text: 'Reiniciando… en unos segundos vuelvo solo.' }
        : { tone: 'ok', text: 'Cerrá y volvé a abrir la app para aplicar los cambios.' },
    );
  };

  const putSetting = async (patch: Partial<Settings>) => {
    const r = await api('/api/settings', { method: 'PUT', body: JSON.stringify(patch) });
    if (r.ok) toast('ok', 'Guardado.');
    else toast('error', 'No pude guardar el cambio. Probá de nuevo en unos segundos.');
    setMsg(
      r.ok
        ? { tone: 'ok', text: 'Guardado.' }
        : { tone: 'bad', text: 'No pude guardar el cambio.' },
    );
  };

  return (
    <Dialog title="Configuración" onClose={onClose} testId="settings-dialog">
      <div className="flex flex-col gap-5">
        <div
          role="tablist"
          aria-label="Secciones de la configuración"
          className="flex flex-wrap gap-1 rounded-lg bg-panel2 p-1"
          data-testid="settings-tabs"
        >
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`settings-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`settings-pane-${t.id}`}
              onClick={() => setTab(t.id)}
              data-testid={`settings-tab-${t.id}`}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-raised text-ink shadow-[inset_0_0_0_1px_var(--color-line)]'
                  : 'text-dim hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        <Pane id="general" active={tab}>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold">Región (para el scouting y la meta)</span>
            <select
              defaultValue={settings?.region ?? 'la2'}
              onChange={(e) => void putSetting({ region: e.target.value as Settings['region'] })}
              className="rounded-lg border border-line bg-bg px-3 py-2 text-ink"
              data-testid="region"
            >
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>
                  {p === 'la2' ? 'LAS (la2)' : p === 'la1' ? 'LAN (la1)' : p}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              defaultChecked={settings?.visionReminders ?? true}
              onChange={(e) => void putSetting({ visionReminders: e.target.checked })}
              className="mt-0.5"
              data-testid="vision-reminders"
            />
            <span>
              <span className="font-semibold">Recordatorios de visión</span>
              <span className="block text-xs text-dim">
                Te sugiere un Guardián de control al volver a base (si te alcanza el oro) y cambiar
                el amuleto al nivel 9, según tu posición.
              </span>
            </span>
          </label>
        </Pane>
        <Pane id="hud" active={tab}>
          <HudSection settings={settings} putSetting={putSetting} />

          <label className="flex items-start gap-3 rounded-lg border border-line bg-raised p-3 text-sm">
            <input
              type="checkbox"
              defaultChecked={settings?.powerWindows ?? false}
              onChange={(e) => void putSetting({ powerWindows: e.target.checked })}
              className="mt-0.5"
              data-testid="power-windows"
            />
            <span>
              <span className="font-semibold">Ventanas y picos de poder (experimental)</span>
              <span className="block text-xs text-dim">
                «Tradeá / Jugá seguro» contra tu rival de línea y los picos de poder de cada
                jugador. Apagado por defecto: las políticas de Riot para herramientas de terceros no
                permiten avisos de «power spike», así que activalo bajo tu propia responsabilidad.
              </span>
            </span>
          </label>
        </Pane>
        <Pane id="privacy" active={tab}>
          <label className="flex items-start gap-3 rounded-lg border border-line bg-raised p-3 text-sm">
            <input
              type="checkbox"
              defaultChecked={settings?.telemetry ?? true}
              onChange={(e) => void putSetting({ telemetry: e.target.checked })}
              className="mt-0.5"
              data-testid="telemetry"
            />
            <span>
              <span className="font-semibold">Métricas anónimas</span>
              <span className="block text-xs text-dim">
                Cuenta cuántas partidas se analizan y qué funciones se usan, para mejorar la app.
                Nunca incluye tu Riot ID ni datos personales. Podés apagarlo cuando quieras.
              </span>
            </span>
          </label>

          <fieldset
            className="flex flex-col gap-2 rounded-lg border border-line bg-raised p-3 text-sm"
            data-testid="tilt-settings"
          >
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                defaultChecked={settings?.antiTilt ?? true}
                onChange={(e) => void putSetting({ antiTilt: e.target.checked })}
                className="mt-0.5"
                data-testid="anti-tilt"
              />
              <span>
                <span className="font-semibold">Avisarme cuándo conviene cortar</span>
                <span className="block text-xs text-dim">
                  En el lobby y el champ select (nunca en partida): una tarjeta tranquila con el
                  resumen del día cuando perdés varias seguidas o jugás muchas horas.
                </span>
              </span>
            </label>
            <div className="flex flex-wrap gap-4 pl-7 text-xs text-dim">
              <label className="flex items-center gap-2">
                Derrotas seguidas
                <select
                  defaultValue={settings?.tiltLosses ?? 3}
                  onChange={(e) => void putSetting({ tiltLosses: Number(e.target.value) })}
                  className="rounded-lg border border-line bg-bg px-2 py-1 text-ink"
                >
                  {[2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2">
                Horas seguidas
                <select
                  defaultValue={settings?.tiltHours ?? 3}
                  onChange={(e) => void putSetting({ tiltHours: Number(e.target.value) })}
                  className="rounded-lg border border-line bg-bg px-2 py-1 text-ink"
                >
                  {[2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </fieldset>
        </Pane>
        <Pane id="voice" active={tab}>
          <VoiceSection />
          <NoticesSection />

          <ElevationSection />
          <HotkeysSection />

          <DuoSection />
        </Pane>
        <Pane id="connection" active={tab}>
          <LanSection enabled={settings?.lanAccess ?? false} ip={settings?.lanIp ?? null} />

          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              defaultChecked={settings?.personalBuild ?? true}
              onChange={(e) => void putSetting({ personalBuild: e.target.checked })}
              className="mt-0.5"
              data-testid="personal-build"
            />
            <span>
              <span className="font-semibold">Build personal («Para vos»)</span>
              <span className="block text-xs text-dim">
                Al terminar cada partida ranked bajo tus partidas (con la key de Riot o el acceso
                compartido) y te marco qué runas e ítems te funcionan mejor que al promedio. Solo se
                guardan en este equipo.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              defaultChecked={settings?.skillReminder ?? true}
              onChange={(e) => void putSetting({ skillReminder: e.target.checked })}
              className="mt-0.5"
              data-testid="skill-reminder"
            />
            <span>
              <span className="font-semibold">Recordarme qué habilidad subir</span>
              <span className="block text-xs text-dim">
                Cuando tenés un punto sin gastar, la tarjeta principal dice cuál según la meta.
              </span>
            </span>
          </label>

          <div
            className="flex flex-col gap-1.5 rounded-lg border border-line bg-raised p-3 text-sm"
            data-testid="meta-sync"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">
                Meta del parche (runas y builds con datos reales)
              </span>
              <button
                type="button"
                disabled={metaBusy}
                onClick={() => void syncMeta()}
                className="rounded-lg border border-line px-3 py-1 text-xs hover:border-accent disabled:opacity-50"
                data-testid="meta-sync-now"
              >
                {metaBusy ? (
                  <>
                    <span className="spinner" aria-hidden="true" /> Buscando…
                  </>
                ) : (
                  'Buscar ahora'
                )}
              </button>
            </div>
            <span className="text-xs text-dim" data-testid="meta-sync-msg">
              {meta?.message ??
                'Se descarga sola al abrir la app: no hace falta ninguna key de Riot.'}
            </span>
          </div>

          {viaProxy && (
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-raised/40 p-4"
              data-testid="access"
            >
              <div>
                <div className="font-semibold" data-testid="access-line">
                  Acceso: {access?.name ?? 'Invitado'} ·{' '}
                  {access?.signedIn ? 'activo' : 'sin sesión'}
                </div>
                <div className="text-xs text-dim">
                  Riot y la IA se usan a través del acceso compartido: no hace falta ninguna key.
                </div>
              </div>
              <ConfirmButton
                label="Cerrar sesión"
                confirmLabel="¿Seguro? Tocá de nuevo"
                onConfirm={() => void onSignOut?.().then(onClose)}
                className="rounded-lg border border-line px-4 py-2 font-semibold hover:border-bad hover:text-bad"
                testId="access-logout"
              />
            </div>
          )}
          {!viaProxy &&
            FIELDS.map((f) => {
              const st = status?.[f.name];
              return (
                <label key={f.name} className="flex flex-col gap-1.5 text-sm">
                  <span className="flex items-center justify-between">
                    <span className="font-semibold">{f.label}</span>
                    {st?.set && (
                      <span className="text-xs text-ok" data-testid={`state-${f.name}`}>
                        {st.source === 'env'
                          ? 'Definida por variable de entorno'
                          : f.secret
                            ? `Guardada (…${st.last4})`
                            : 'Personalizada'}
                      </span>
                    )}
                  </span>
                  <input
                    type={f.secret ? 'password' : 'text'}
                    autoComplete="off"
                    spellCheck={false}
                    value={draft[f.name] ?? ''}
                    onChange={(e) => setDraft({ ...draft, [f.name]: e.target.value })}
                    placeholder={
                      st?.set && f.secret ? '•••••••• (escribí para reemplazarla)' : f.placeholder
                    }
                    disabled={st?.source === 'env'}
                    className="rounded-lg border border-line bg-bg px-3 py-2 text-ink placeholder:text-dim disabled:opacity-50"
                    data-testid={`input-${f.name}`}
                  />
                  <span className="flex items-center justify-between text-xs text-dim">
                    <span>{f.help}</span>
                    {st?.source === 'file' && (
                      <ConfirmButton
                        label="Quitar"
                        confirmLabel="¿Quitar la key? Tocá de nuevo"
                        className="rounded-md px-2 text-bad hover:underline"
                        onConfirm={() => void save({ [f.name]: null })}
                      />
                    )}
                  </span>
                </label>
              );
            })}

          {!viaProxy && (
            <p className="text-xs text-dim">
              Las keys se guardan solo en este equipo (carpeta de datos de la app) y nunca salen de
              acá salvo hacia Riot o tu proveedor de IA.
            </p>
          )}
        </Pane>
        <Pane id="diagnostic" active={tab}>
          <DiagnosticsSection />
          {onShowIntro && (
            <button
              type="button"
              onClick={onShowIntro}
              className="self-start rounded-lg border border-line px-4 py-2 font-semibold hover:border-accent hover:text-accent"
              data-testid="show-intro"
            >
              Ver la introducción
            </button>
          )}
        </Pane>
        {msg && (
          <p
            className={`text-sm ${msg.tone === 'ok' ? 'text-ok' : 'text-bad'}`}
            role="status"
            data-testid="settings-msg"
          >
            {msg.text}
          </p>
        )}
        {!viaProxy && (
          <div className="flex flex-wrap items-center justify-end gap-3">
            {needsRestart && (
              <button
                type="button"
                onClick={() => void restart()}
                className="rounded-lg border border-accent/60 px-4 py-2 font-semibold text-accent hover:bg-accent/10"
                data-testid="restart"
              >
                {supervised ? 'Reiniciar ahora' : 'Aplicar (reiniciar)'}
              </button>
            )}
            <button
              type="button"
              onClick={onSave}
              disabled={saving}
              className="rounded-lg bg-accent px-5 py-2 font-semibold text-bg hover:opacity-90"
              data-testid="save-secrets"
            >
              {saving ? (
                <>
                  <span className="spinner" aria-hidden="true" /> Guardando…
                </>
              ) : (
                'Guardar'
              )}
            </button>
          </div>
        )}
      </div>
    </Dialog>
  );
}
