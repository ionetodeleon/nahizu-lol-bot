import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SETTINGS, Settings, SettingsPatch, type Platform } from '@lolcoach/shared';

type Listener = (settings: Settings) => void;

export class SettingsValidationError extends Error {
  constructor(readonly issues: Array<{ path: string; message: string }>) {
    super(`Settings inválidos: ${issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
  }
}

/** Settings persistentes en un archivo JSON (legible y editable a mano). Escritura atómica; un archivo roto vuelve a los defaults. */
export class SettingsStore {
  private current: Settings;
  private readonly listeners = new Set<Listener>();

  /** `defaultRegion`: plataforma inicial si todavía no se guardó ninguna (viene de `RIOT_PLATFORM`). */
  constructor(
    private readonly file: string,
    defaultRegion?: Platform,
    private readonly warn: (msg: string) => void = () => {},
  ) {
    this.current = this.load(defaultRegion);
  }

  private load(defaultRegion?: Platform): Settings {
    const defaults = defaultRegion
      ? { ...DEFAULT_SETTINGS, region: defaultRegion }
      : DEFAULT_SETTINGS;
    let raw: string;
    try {
      raw = fs.readFileSync(this.file, 'utf8');
    } catch {
      return defaults;
    }
    try {
      const saved = JSON.parse(raw) as Record<string, unknown>;
      // Quien ya usaba la app antes de v4 conserva su HUD completo y no ve la introducción; los usuarios nuevos arrancan en «simple».
      const legacy = {
        ...(saved.hudPreset === undefined ? { hudPreset: 'full' as const } : {}),
        ...(saved.onboarded === undefined ? { onboarded: true } : {}),
      };
      const parsed = Settings.safeParse({ ...defaults, ...legacy, ...saved });
      if (parsed.success) return parsed.data;
      this.warn(
        `settings.json inválido (${parsed.error.issues[0]?.message ?? '?'}): uso los valores por defecto`,
      );
    } catch {
      this.warn('settings.json ilegible: uso los valores por defecto');
    }
    return defaults;
  }

  get(): Settings {
    return this.current;
  }

  /** Aplica un cambio parcial validado y lo persiste. Rechaza claves desconocidas o valores inválidos. */
  update(patch: unknown): Settings {
    const parsed = SettingsPatch.safeParse(patch);
    if (!parsed.success)
      throw new SettingsValidationError(
        parsed.error.issues.map((i) => ({
          path: i.path.join('.') || '(raíz)',
          message: i.message,
        })),
      );
    const next = Settings.parse({ ...this.current, ...parsed.data });
    // Los hotkeys se reemplazan completos si vienen en el patch (no se mezclan).
    this.current = next;
    this.persist();
    for (const l of this.listeners) l(next);
    return next;
  }

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(this.current, null, 2)}\n`);
    fs.renameSync(tmp, this.file);
  }
}
