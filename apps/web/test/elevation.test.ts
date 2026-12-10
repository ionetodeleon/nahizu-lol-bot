import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invoke = vi.fn();
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }));

beforeEach(() => {
  invoke.mockReset();
  (globalThis as { window?: unknown }).window = { __TAURI_INTERNALS__: {} };
});
afterEach(() => {
  delete (globalThis as { window?: unknown }).window;
});

describe('elevación (UAC) en la app de escritorio', () => {
  it('en el navegador no aplica: nada se consulta ni se relanza', async () => {
    delete (globalThis as { window?: unknown }).window;
    const { elevationStatus, relaunchElevated, setRunAsAdmin, NO_ELEVATION } =
      await import('../lib/elevation');
    expect(await elevationStatus()).toEqual(NO_ELEVATION);
    expect((await relaunchElevated()).ok).toBe(false);
    expect(await setRunAsAdmin(true)).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('lee el estado: juego elevado y app sin elevar pide relanzar', async () => {
    invoke.mockResolvedValue({
      supported: true,
      elevated: false,
      gameRunning: true,
      gameElevated: true,
      needsElevation: true,
      runAsAdmin: false,
    });
    const { elevationStatus } = await import('../lib/elevation');
    const s = await elevationStatus();
    expect(invoke).toHaveBeenCalledWith('elevation_status');
    expect(s.needsElevation).toBe(true);
    expect(s.supported).toBe(true);
  });

  it('si la consulta falla, no molesta con avisos', async () => {
    invoke.mockRejectedValue(new Error('x'));
    const { elevationStatus } = await import('../lib/elevation');
    expect((await elevationStatus()).needsElevation).toBe(false);
  });

  it('relanzar: ok si Windows acepta; mensaje claro si el usuario cancela', async () => {
    const { relaunchElevated } = await import('../lib/elevation');
    invoke.mockResolvedValueOnce(undefined);
    expect(await relaunchElevated()).toEqual({ ok: true });
    expect(invoke).toHaveBeenCalledWith('relaunch_elevated');
    invoke.mockRejectedValueOnce('cancelado');
    const r = await relaunchElevated();
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/Cancelaste/);
  });

  it('«Iniciar como administrador» llama al comando con el valor elegido', async () => {
    const { setRunAsAdmin } = await import('../lib/elevation');
    invoke.mockResolvedValue(2);
    expect(await setRunAsAdmin(true)).toBe(2);
    expect(invoke).toHaveBeenCalledWith('set_run_as_admin', { enabled: true });
  });
});
