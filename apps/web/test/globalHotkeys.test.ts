import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls: { cmd: string; args: Record<string, string> }[] = [];
vi.mock('../lib/tauri', () => ({ isTauri: () => true }));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args: Record<string, string>) => {
    calls.push({ cmd, args });
    if (cmd !== 'set_hotkeys') return null;
    return (['ptt', 'confirm', 'discard'] as const).map((k) => ({
      accel: args[k],
      action: k,
      ok: true,
      error: null,
      clash: null,
      hold: true,
    }));
  },
}));
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }));

// El «window» que usa la lib para avisar a la pantalla.
beforeEach(() => {
  calls.length = 0;
  (globalThis as unknown as { window: unknown }).window = {
    dispatchEvent: () => true,
    addEventListener: () => {},
  };
});

describe('un solo conjunto de teclas', () => {
  it('cambiar la tecla 5 veces seguidas manda 5 conjuntos COMPLETOS y la última queda registrada (sin dueños sueltos)', async () => {
    const { syncHotkeys, readRegistration } = await import('../lib/globalHotkeys');
    const sets = [
      { ptt: 'F11', confirm: 'F9', discard: 'F10' },
      { ptt: 'Ctrl+Space', confirm: 'F9', discard: 'F10' },
      { ptt: 'F11', confirm: 'F10', discard: 'F9' },
      { ptt: 'Mouse4', confirm: 'F10', discard: 'F8' },
      { ptt: 'F6', confirm: 'F7', discard: 'F8' },
    ];
    await Promise.all(sets.map((s) => syncHotkeys(s)));
    expect(calls.map((c) => c.cmd)).toEqual(Array(5).fill('set_hotkeys'));
    // Llegan en orden y cada una trae las TRES teclas: Rust reemplaza todo el conjunto anterior.
    expect(calls.map((c) => c.args)).toEqual(sets);
    // Lo que se muestra es solo el último conjunto: 3 teclas, ninguna vieja ni repetida.
    const reg = readRegistration();
    expect(reg.map((r) => r.accel)).toEqual(['F6', 'F7', 'F8']);
    expect(new Set(reg.map((r) => r.accel)).size).toBe(3);
    expect(calls.some((c) => c.cmd === 'register_hotkeys' || c.cmd === 'unregister_hotkeys')).toBe(
      false,
    );
  });

  it('si Rust falla, se muestra el error en las tres funciones en vez de quedar «ok»', async () => {
    vi.resetModules();
    vi.doMock('@tauri-apps/api/core', () => ({
      invoke: async () => {
        throw new Error('sin gancho');
      },
    }));
    const { syncHotkeys } = await import('../lib/globalHotkeys');
    const r = await syncHotkeys({ ptt: 'F9', confirm: 'F10', discard: 'F8' });
    expect(r.every((x) => !x.ok && x.error === 'sin gancho')).toBe(true);
  });
});
