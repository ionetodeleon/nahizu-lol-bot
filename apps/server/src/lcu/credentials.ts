import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export interface LcuCredentials {
  port: number;
  password: string;
  protocol: string;
  source: 'lockfile' | 'process';
  pid?: number;
}

export class LcuCredentialsError extends Error {}

/** Formato del lockfile: `name:pid:port:password:protocol` */
export function parseLockfile(content: string): LcuCredentials {
  const parts = content.trim().split(':');
  if (parts.length !== 5) {
    throw new LcuCredentialsError(`lockfile inválido: se esperaban 5 campos y hay ${parts.length}`);
  }
  const [, pidStr, portStr, password, protocol] = parts as [string, string, string, string, string];
  const pid = Number.parseInt(pidStr, 10);
  const port = Number.parseInt(portStr, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new LcuCredentialsError(`lockfile inválido: puerto "${portStr}"`);
  }
  if (!password) throw new LcuCredentialsError('lockfile inválido: contraseña vacía');
  return {
    port,
    password,
    protocol: protocol || 'https',
    source: 'lockfile',
    ...(Number.isInteger(pid) ? { pid } : {}),
  };
}

export async function readLockfile(lockfilePath: string): Promise<LcuCredentials | undefined> {
  let content: string;
  try {
    content = await fs.readFile(lockfilePath, 'utf8');
  } catch {
    return undefined; // no existe → el cliente no está corriendo
  }
  try {
    return parseLockfile(content);
  } catch {
    return undefined; // a medio escribir: se reintenta
  }
}

/** Extrae puerto y token de la línea de comandos de `LeagueClientUx.exe`. */
export function parseProcessArgs(cmdline: string): LcuCredentials | undefined {
  const port = /--app-port=(\d+)/.exec(cmdline)?.[1];
  const token = /--remoting-auth-token=([A-Za-z0-9_-]+)/.exec(cmdline)?.[1];
  if (!port || !token) return undefined;
  return { port: Number.parseInt(port, 10), password: token, protocol: 'https', source: 'process' };
}

export type CommandRunner = (file: string, args: string[]) => Promise<string>;

const defaultRunner: CommandRunner = async (file, args) =>
  (await execFileAsync(file, args, { timeout: 8000, windowsHide: true })).stdout;

const PS_SCRIPT =
  'Get-CimInstance Win32_Process -Filter "name=\'LeagueClientUx.exe\'" | Select-Object -ExpandProperty CommandLine';

/** Fallback: lee los argumentos del proceso con PowerShell (solo Windows). */
export async function readProcessCredentials(
  run: CommandRunner = defaultRunner,
  platform: NodeJS.Platform = process.platform,
): Promise<LcuCredentials | undefined> {
  if (platform !== 'win32') return undefined;
  try {
    const out = await run('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      PS_SCRIPT,
    ]);
    return parseProcessArgs(out);
  } catch {
    return undefined;
  }
}

export interface ResolveOptions {
  lockfilePath: string;
  run?: CommandRunner;
  platform?: NodeJS.Platform;
}

/** Lockfile primero; si no está, argumentos del proceso. `undefined` = cliente no corriendo. */
export async function resolveCredentials(
  opts: ResolveOptions,
): Promise<LcuCredentials | undefined> {
  return (
    (await readLockfile(opts.lockfilePath)) ??
    (await readProcessCredentials(opts.run, opts.platform))
  );
}
