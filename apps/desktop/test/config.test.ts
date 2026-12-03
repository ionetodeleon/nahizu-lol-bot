import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const tauriDir = path.join(root, 'apps/desktop/src-tauri');
const json = (p: string) =>
  JSON.parse(fs.readFileSync(path.join(root, p), 'utf8')) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const conf = json('apps/desktop/src-tauri/tauri.conf.json');
// La ventana principal se crea desde Rust (para pasarle el puerto del server): el título vive en lib.rs.
const windowTitle = /\.title\("([^"]+)"\)/.exec(
  fs.readFileSync(path.join(tauriDir, 'src/lib.rs'), 'utf8'),
)?.[1];

describe('identidad del producto (tauri.conf.json)', () => {
  it('nombre, identificador y título de ventana', () => {
    expect(conf.productName).toBe('Nahizu Sensei');
    expect(conf.identifier).toBe('uy.nahizu.sensei');
    expect(conf.app.windows).toEqual([]);
    expect(windowTitle).toBe('Nahizu Sensei');
  });

  it('el nombre visible nunca lleva "LoL", "League" ni "Poro"', () => {
    const visible = [
      conf.productName,
      windowTitle,
      conf.bundle.shortDescription.split(' ')[0],
    ].join(' ');
    expect(visible).not.toMatch(/\b(lol|league|poro)\b/i);
    expect(`${conf.productName} ${conf.bundle.publisher}`).not.toMatch(/\b(lol|league|poro)\b/i);
  });

  it('solo instalador NSIS para el usuario actual, en español', () => {
    expect(conf.bundle.targets).toEqual(['nsis']);
    expect(conf.bundle.windows.nsis).toMatchObject({
      installMode: 'currentUser',
      languages: ['Spanish'],
    });
  });

  it('lleva el server como sidecar (Node) y como recurso (server.mjs); la web sale de la exportación estática', () => {
    expect(conf.bundle.externalBin).toEqual(['binaries/node']);
    expect(conf.bundle.resources).toEqual(['resources/server.mjs', 'resources/web/**/*']); // la web también va como archivos: el celular la abre desde la PC
    expect(conf.build.frontendDist).toBe('../../web/out');
  });

  it('todos los íconos declarados existen (incluido el .ico de Windows)', () => {
    for (const icon of conf.bundle.icon as string[])
      expect(fs.existsSync(path.join(tauriDir, icon)), icon).toBe(true);
    expect((conf.bundle.icon as string[]).some((i) => i.endsWith('.ico'))).toBe(true);
  });

  it('el updater NO está en la config base (sin clave pública la app arrancaría rota): va en un archivo aparte para los builds de release', () => {
    expect(conf.plugins?.updater).toBeUndefined();
    expect(conf.bundle.createUpdaterArtifacts).toBeUndefined();
    const up = json('apps/desktop/src-tauri/tauri.updater.conf.json');
    expect(up.bundle.createUpdaterArtifacts).toBe(true);
    expect(up.plugins.updater.endpoints).toEqual([
      'https://github.com/ionetodeleon/nahizu-lol-bot-releases/releases/latest/download/latest.json',
    ]);
    expect(typeof up.plugins.updater.pubkey).toBe('string');
  });
});

describe('versiones y scripts de release', () => {
  it('tauri.conf.json, Cargo.toml y package.json del desktop coinciden (si no, el updater se confunde)', () => {
    const cargo = /^version\s*=\s*"([^"]+)"/m.exec(
      fs.readFileSync(path.join(tauriDir, 'Cargo.toml'), 'utf8'),
    )?.[1];
    expect(cargo).toBe(conf.version);
    expect(json('apps/desktop/package.json').version).toBe(conf.version);
  });

  it('check-version acepta el tag correcto y rechaza uno distinto', () => {
    const run = (tag: string) =>
      execFileSync('node', [path.join(root, 'scripts/check-version.mjs'), tag], {
        stdio: 'pipe',
        encoding: 'utf8',
      });
    expect(run(`v${conf.version}`)).toContain('OK');
    expect(() => run('v99.0.0')).toThrow();
    expect(() => run('basura')).toThrow();
  });
});

describe('workflow de release', () => {
  const wf = fs.readFileSync(path.join(root, '.github/workflows/release.yml'), 'utf8');
  it('publica en el repo público de releases con RELEASES_TOKEN, no con el token de este repo', () => {
    expect(wf).toContain('RELEASES_REPO: nahizu-lol-bot-releases');
    expect(wf).toMatch(/GITHUB_TOKEN:\s*\$\{\{\s*secrets\.RELEASES_TOKEN\s*\}\}/);
    expect(wf).toContain('tauri-apps/tauri-action');
  });
  it('firma con TAURI_SIGNING_PRIVATE_KEY (secret) y no la lleva escrita', () => {
    expect(wf).toContain('secrets.TAURI_SIGNING_PRIVATE_KEY');
    expect(wf).not.toMatch(/untrusted comment|RWR[A-Za-z0-9+/=]{20,}/); // ninguna clave embebida
  });
  it('corre tipos y tests antes de publicar y verifica la versión del tag', () => {
    expect(wf).toMatch(/pnpm typecheck/);
    expect(wf).toMatch(/pnpm test/);
    expect(wf).toContain('scripts/check-version.mjs');
  });
});

describe('server empaquetado', () => {
  it('no hay secretos en el repo: ni secrets.json ni claves en los archivos de la app de escritorio', () => {
    const tracked = execFileSync('git', ['ls-files', 'apps/desktop'], {
      cwd: root,
      encoding: 'utf8',
    });
    expect(tracked).not.toMatch(/secrets\.json|\.key$|\.pem$/);
    for (const f of ['tauri.conf.json', 'tauri.updater.conf.json']) {
      const text = fs.readFileSync(path.join(tauriDir, f), 'utf8');
      expect(text).not.toMatch(/RGAPI-[0-9a-f-]{20,}|gsk_[A-Za-z0-9]{16,}/);
    }
  });
});
