import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import type { Config } from '../config';

/**
 * Keys y datos del proveedor de IA guardados LOCALMENTE (`<carpeta de datos>/secrets.json`): nunca en el repo ni dentro del `.exe`.
 * Una variable de entorno (`RIOT_API_KEY`, `LLM_API_KEY`…) siempre gana sobre el archivo (así `pnpm dev` con `.env` sigue funcionando).
 * Los valores NO se devuelven por la API ni se loguean: la UI solo ve si están definidos y los últimos 4 caracteres.
 */
const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);

export const SecretsFile = z
  .object({
    riotApiKey: z.preprocess(emptyToUndefined, z.string().trim().min(8).max(200).optional()),
    llmApiKey: z.preprocess(emptyToUndefined, z.string().trim().min(8).max(300).optional()),
    llmBaseUrl: z.preprocess(emptyToUndefined, z.string().trim().url().max(300).optional()),
    llmModel: z.preprocess(emptyToUndefined, z.string().trim().min(1).max(120).optional()),
  })
  .strict();
export type SecretsFile = z.infer<typeof SecretsFile>;

/** Parche de la UI: `null` borra el valor; ausente no lo toca. */
export const SecretsPatch = z
  .object({
    riotApiKey: z.union([z.string(), z.null()]).optional(),
    llmApiKey: z.union([z.string(), z.null()]).optional(),
    llmBaseUrl: z.union([z.string(), z.null()]).optional(),
    llmModel: z.union([z.string(), z.null()]).optional(),
  })
  .strict();
export type SecretsPatch = z.infer<typeof SecretsPatch>;

export class SecretsValidationError extends Error {
  constructor(readonly issues: Array<{ path: string; message: string }>) {
    super(`Datos inválidos: ${issues.map((i) => `${i.path}: ${i.message}`).join('; ')}`);
  }
}

export type SecretName = keyof SecretsFile;
const ENV_NAME: Record<SecretName, string> = {
  riotApiKey: 'RIOT_API_KEY',
  llmApiKey: 'LLM_API_KEY',
  llmBaseUrl: 'LLM_BASE_URL',
  llmModel: 'LLM_MODEL',
};

export interface SecretStatus {
  set: boolean;
  /** De dónde sale: variable de entorno (gana), archivo local o ninguno. */
  source: 'env' | 'file' | null;
  /** Solo para las keys: los últimos 4 caracteres, para reconocerla sin mostrarla. */
  last4: string | null;
  /** Para URL y modelo (no son secretos): el valor. */
  value: string | null;
}

export class SecretsStore {
  private current: SecretsFile;

  constructor(
    private readonly file: string,
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly warn: (msg: string) => void = () => {},
  ) {
    this.current = this.load();
  }

  private load(): SecretsFile {
    let raw: string;
    try {
      raw = fs.readFileSync(this.file, 'utf8');
    } catch {
      return {};
    }
    try {
      const parsed = SecretsFile.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
      this.warn('secrets.json inválido: lo ignoro');
    } catch {
      this.warn('secrets.json ilegible: lo ignoro');
    }
    return {};
  }

  /** Valores del archivo (uso interno del server: nunca se serializan hacia la UI). */
  values(): SecretsFile {
    return this.current;
  }

  update(patch: unknown): SecretsFile {
    const p = SecretsPatch.safeParse(patch);
    if (!p.success)
      throw new SecretsValidationError(
        p.error.issues.map((i) => ({ path: i.path.join('.') || '(raíz)', message: i.message })),
      );
    const merged: Record<string, unknown> = { ...this.current };
    for (const [k, v] of Object.entries(p.data)) {
      if (v === undefined) continue;
      if (v === null || v.trim() === '') delete merged[k];
      else merged[k] = v;
    }
    const parsed = SecretsFile.safeParse(merged);
    if (!parsed.success)
      throw new SecretsValidationError(
        parsed.error.issues.map((i) => ({
          path: i.path.join('.') || '(raíz)',
          message: i.message,
        })),
      );
    this.current = parsed.data;
    this.persist();
    return this.current;
  }

  status(): Record<SecretName, SecretStatus> {
    const out = {} as Record<SecretName, SecretStatus>;
    for (const name of Object.keys(ENV_NAME) as SecretName[]) {
      const fromEnv = this.env[ENV_NAME[name]]?.trim() || undefined;
      const value = fromEnv ?? this.current[name];
      const isKey = name === 'riotApiKey' || name === 'llmApiKey';
      out[name] = {
        set: value !== undefined,
        source: fromEnv ? 'env' : value !== undefined ? 'file' : null,
        last4: isKey && value ? value.slice(-4) : null,
        value: !isKey && value ? value : null,
      };
    }
    return out;
  }

  private persist(): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, `${JSON.stringify(this.current, null, 2)}\n`, { mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }
}

/** Completa la configuración con lo guardado en el archivo (las variables de entorno explícitas siempre ganan). */
export function applySecrets(
  config: Config,
  secrets: SecretsFile,
  env: NodeJS.ProcessEnv = process.env,
): Config {
  const has = (name: string) => (env[name]?.trim() ?? '') !== '';
  return {
    ...config,
    riotApiKey: has('RIOT_API_KEY') ? config.riotApiKey : (secrets.riotApiKey ?? config.riotApiKey),
    llmApiKey: has('LLM_API_KEY') ? config.llmApiKey : (secrets.llmApiKey ?? config.llmApiKey),
    llmBaseUrl: has('LLM_BASE_URL') ? config.llmBaseUrl : (secrets.llmBaseUrl ?? config.llmBaseUrl),
    llmModel: has('LLM_MODEL') ? config.llmModel : (secrets.llmModel ?? config.llmModel),
  };
}
