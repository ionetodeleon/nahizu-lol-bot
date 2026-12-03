import type { Platform } from '@lolcoach/shared';
import { RiotApiError } from '../riot/client';
import type { RiotApi } from '../riot/endpoints';
import type { StateStore } from '../state';
import { networkReason, proxyLlmFetch, type AccessStore } from './store';

export interface ProbeStep {
  id: 'proxy' | 'session' | 'riot' | 'llm';
  name: string;
  ok: boolean;
  detail: string;
  /** Qué hacer si falló. */
  action?: string;
  ms: number;
}

type Log = { info(o: object, m?: string): void; warn(o: object, m?: string): void };

/** Qué hacer según lo que falló (para los tooltips y Diagnóstico). */
export function riotAction(status: number): string {
  if (status === 401 || status === 403)
    return 'Pegá un código nuevo (Configuración → Acceso) o reiniciá la app.';
  if (status === 429) return 'Esperá unos segundos: el servidor de acceso está al límite de Riot.';
  if (status === 0) return 'Revisá tu internet, el firewall o el antivirus.';
  if (status >= 500) return 'Probá de nuevo en unos minutos. Si sigue, avisale al dueño.';
  return 'Tocá «Probar conexión» en Configuración → Diagnóstico.';
}

/**
 * Estado real de las conexiones en modo proxy. Antes la IA quedaba «Desactivado» (no hay key en la PC) y Riot «Conectando…» si la primera
 * verificación fallaba sin ser un 401. Ahora: se verifica al arrancar, cuando cambia la sesión, y se reintenta sola (cada minuto mientras haya algo caído).
 */
export class ProxyMonitor {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private running = false;
  lastRun: { at: number; steps: ProbeStep[] } | null = null;
  lastRiotError: { at: number; message: string } | null = null;

  constructor(
    private readonly o: {
      access: AccessStore;
      state: StateStore;
      riot: () => RiotApi | undefined;
      platform: () => Platform;
      llmModel: string;
      log: Log;
    },
  ) {}

  start(): void {
    this.o.access.onChange(() => void this.check());
    this.schedule(1500);
  }
  stop(): void {
    if (this.timer) clearTimeout(this.timer);
  }

  private schedule(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.check().finally(() => {
        const c = this.o.state.connections;
        const healthy =
          c.riotApi === 'connected' && (c.llm === 'connected' || c.llm === 'configured');
        this.schedule(healthy ? 10 * 60_000 : 60_000);
      });
    }, ms);
    this.timer.unref?.();
  }

  /** Verifica servidor de acceso, sesión, Riot e IA y actualiza los puntitos con el motivo de cada uno. */
  async check(opts: { probeLlm?: boolean } = {}): Promise<ProbeStep[]> {
    if (this.running) return this.lastRun?.steps ?? [];
    this.running = true;
    try {
      const steps = await this.run(opts.probeLlm === true);
      this.lastRun = { at: Date.now(), steps };
      return steps;
    } finally {
      this.running = false;
    }
  }

  private setBoth(state: 'disconnected', reason: string, action: string): void {
    this.o.state.setConnection('riotApi', state, { reason, action });
    this.o.state.setConnection('llm', state, { reason, action });
  }

  private async run(probeLlm: boolean): Promise<ProbeStep[]> {
    const { access, state } = this.o;
    const steps: ProbeStep[] = [];
    const time = async <T>(f: () => Promise<T>): Promise<[T, number]> => {
      const t0 = Date.now();
      const r = await f();
      return [r, Date.now() - t0];
    };

    // 1 · Servidor de acceso (proxy).
    const [h, hms] = await time(() => access.health());
    if (!h.ok) {
      steps.push({
        id: 'proxy',
        name: 'Servidor de acceso',
        ok: false,
        detail: h.message,
        action: riotAction(0),
        ms: hms,
      });
      this.setBoth('disconnected', h.message, riotAction(0));
      this.o.log.warn({ proxy: access.proxyUrl, motivo: h.message }, 'Conexión: no llego al proxy');
      return steps;
    }
    const hb = h.body;
    steps.push({
      id: 'proxy',
      name: 'Servidor de acceso',
      ok: hb.ok !== false,
      detail:
        hb.ok === false
          ? `El proxy avisa problemas: ${(hb.problems ?? []).join(', ') || 'sin detalle'}.`
          : `Responde (versión ${hb.version ?? '?'}).`,
      ms: hms,
    });

    // 2 · Sesión (tu código).
    if (!access.token()) {
      const reason = 'Falta tu código de invitación.';
      steps.push({
        id: 'session',
        name: 'Tu código',
        ok: false,
        detail: reason,
        action: 'Pegalo en la pantalla de bienvenida.',
        ms: 0,
      });
      this.setBoth('disconnected', reason, 'Pegá tu código en la pantalla de bienvenida.');
      return steps;
    }
    const [me, mms] = await time(() => access.me());
    if (!me.ok) {
      const action =
        me.status === 401
          ? 'Pedí un código nuevo y pegalo en la pantalla de bienvenida.'
          : me.status === 426
            ? 'Actualizá la app a la última versión.'
            : riotAction(me.status ?? 0);
      steps.push({
        id: 'session',
        name: 'Tu código',
        ok: false,
        detail: me.message,
        action,
        ms: mms,
      });
      this.setBoth('disconnected', me.message, action);
      return steps;
    }
    if (!me.active) {
      const reason = 'Tu código está inactivo o venció.';
      steps.push({
        id: 'session',
        name: 'Tu código',
        ok: false,
        detail: reason,
        action: 'Pedile uno nuevo al dueño.',
        ms: mms,
      });
      this.setBoth('disconnected', reason, 'Pedile uno nuevo al dueño.');
      return steps;
    }
    steps.push({
      id: 'session',
      name: 'Tu código',
      ok: true,
      detail: `Activo (${me.name}).`,
      ms: mms,
    });

    // 3 · Riot a través del proxy.
    if (hb.configured?.riotKey === false) {
      const reason = 'El servidor de acceso no tiene cargada la key de Riot.';
      steps.push({
        id: 'riot',
        name: 'API de Riot',
        ok: false,
        detail: reason,
        action: 'Avisale al dueño.',
        ms: 0,
      });
      state.setConnection('riotApi', 'disconnected', { reason, action: 'Avisale al dueño.' });
    } else {
      const api = this.o.riot();
      const [r, rms] = await time(async () => {
        try {
          await api?.platformStatus(this.o.platform());
          return null;
        } catch (err) {
          return err;
        }
      });
      if (!r) {
        steps.push({
          id: 'riot',
          name: 'API de Riot',
          ok: true,
          detail: 'Responde a través del proxy.',
          ms: rms,
        });
        state.setConnection('riotApi', 'connected', null);
      } else {
        const status = r instanceof RiotApiError ? r.status : 0;
        const detail = r instanceof Error ? r.message : String(r);
        this.lastRiotError = { at: Date.now(), message: detail };
        steps.push({
          id: 'riot',
          name: 'API de Riot',
          ok: false,
          detail,
          action: riotAction(status),
          ms: rms,
        });
        state.setConnection('riotApi', 'disconnected', {
          reason: detail,
          action: riotAction(status),
        });
      }
    }

    // 4 · IA a través del proxy. «Listo» = sesión y key cargadas; la prueba real (un pedido mínimo) la hace «Probar conexión».
    if (hb.configured?.llmKey === false) {
      const reason = 'El servidor de acceso no tiene cargada la key de la IA.';
      steps.push({
        id: 'llm',
        name: 'IA',
        ok: false,
        detail: reason,
        action: 'Avisale al dueño.',
        ms: 0,
      });
      state.setConnection('llm', 'disconnected', { reason, action: 'Avisale al dueño.' });
    } else if (probeLlm) {
      const [p, pms] = await time(() => this.probeLlm());
      steps.push({
        id: 'llm',
        name: 'IA',
        ok: p.ok,
        detail: p.detail,
        ...(p.ok ? {} : { action: p.action }),
        ms: pms,
      });
      if (p.ok)
        state.setConnection('llm', 'connected', {
          reason: `Responde (hoy usaste ${me.llmToday} de ${me.llmLimit} consultas).`,
        });
      else state.setConnection('llm', 'disconnected', { reason: p.detail, action: p.action });
    } else {
      steps.push({
        id: 'llm',
        name: 'IA',
        ok: true,
        detail: `Lista (hoy usaste ${me.llmToday} de ${me.llmLimit} consultas).`,
        ms: 0,
      });
      // No se pisa un «Conectado» real (una consulta que ya salió bien).
      if (state.connections.llm !== 'connected')
        state.setConnection('llm', 'configured', {
          reason: `Lista: se usa durante la partida (hoy usaste ${me.llmToday} de ${me.llmLimit} consultas).`,
        });
    }
    this.o.log.info(
      { pasos: steps.map((s) => `${s.id}:${s.ok ? 'ok' : 'falla'}`).join(' ') },
      'Conexión: verificación',
    );
    return steps;
  }

  /** Un pedido mínimo a la IA por el proxy (gasta 1 consulta): detecta modelo no permitido, tope diario o key caída. */
  private async probeLlm(): Promise<{ ok: boolean; detail: string; action: string }> {
    const { access } = this.o;
    try {
      const res = await proxyLlmFetch(access)(`${access.proxyUrl}/api/llm/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          model: this.o.llmModel,
          messages: [{ role: 'user', content: 'Respondé solo: ok' }],
          max_tokens: 16,
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return { ok: true, detail: 'Responde a través del proxy.', action: '' };
      const b = (await res.json().catch(() => null)) as {
        message?: string;
        error?: { message?: string };
      } | null;
      const msg = b?.message ?? b?.error?.message ?? '';
      if (res.status === 429)
        return {
          ok: false,
          detail: msg || 'Llegaste al tope diario de IA.',
          action: 'La app sigue con el motor; se renueva mañana.',
        };
      if (res.status === 401)
        return { ok: false, detail: 'Tu código ya no vale.', action: 'Pedí un código nuevo.' };
      return {
        ok: false,
        detail: `El proxy contestó ${res.status}${msg ? `: ${msg}` : ''}.`,
        action:
          res.status >= 500
            ? 'Probá en unos minutos o avisale al dueño.'
            : 'Actualizá la app; si sigue, avisale al dueño.',
      };
    } catch (err) {
      return { ok: false, detail: networkReason(err), action: riotAction(0) };
    }
  }
}
