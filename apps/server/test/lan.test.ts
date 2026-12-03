import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { buildApp } from '../src/app';
import { createLogger } from '../src/logger';
import { listLanAddresses } from '../src/lan/ip';
import { LanServer } from '../src/lan/server';
import { resolveStatic } from '../src/lan/static';
import { LanToken, tokenFromCookie } from '../src/lan/token';

const iface = (address: string, internal = false, family = 'IPv4') =>
  ({ address, family, internal, netmask: '', mac: '', cidr: null }) as os.NetworkInterfaceInfo;

describe('IP de la red local', () => {
  it('elige la red de casa y descarta adaptadores virtuales (WSL, Hyper-V, VPN, Docker), loopback, IPv6 y link-local', () => {
    const list = listLanAddresses({
      'vEthernet (WSL)': [iface('172.24.208.1')],
      'Wi-Fi': [iface('192.168.1.20'), iface('fe80::1', false, 'IPv6')],
      Ethernet: [iface('10.0.0.5')],
      'Loopback Pseudo-Interface 1': [iface('127.0.0.1', true)],
      'VirtualBox Host-Only': [iface('192.168.56.1')],
      docker0: [iface('172.17.0.1')],
      'Ethernet 2': [iface('169.254.3.4')],
      Tailscale: [iface('100.64.0.1')],
      eth1: [iface('8.8.8.8')], // IP pública: no es una red local
    });
    expect(list.map((a) => a.ip)).toEqual(['192.168.1.20', '10.0.0.5']);
  });
});

describe('token de acceso', () => {
  it('es aleatorio, se guarda, se puede rotar y se compara sin filtrar nada', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lan-'));
    const t = new LanToken(dir);
    expect(t.current.length).toBeGreaterThanOrEqual(24);
    expect(new LanToken(dir).current).toBe(t.current); // persistido
    expect(t.verify(t.current)).toBe(true);
    expect(t.verify('x')).toBe(false);
    expect(t.verify(null)).toBe(false);
    const old = t.current;
    t.rotate();
    expect(t.verify(old)).toBe(false);
    expect(tokenFromCookie(`a=1; nahizu_t=${encodeURIComponent('abc-_')}; b=2`)).toBe('abc-_');
    expect(tokenFromCookie(undefined)).toBeNull();
  });
});

describe('archivos de la web', () => {
  it('sirve los de la carpeta y nunca sale de ella', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'web-'));
    fs.writeFileSync(path.join(dir, 'index.html'), '<h1>hola</h1>');
    fs.mkdirSync(path.join(dir, '_next'));
    fs.writeFileSync(path.join(dir, '_next', 'a.js'), '1');
    fs.writeFileSync(path.join(path.dirname(dir), 'secreto.txt'), 'no');
    expect(resolveStatic(dir, '/')?.type).toMatch(/text\/html/);
    expect(resolveStatic(dir, '/_next/a.js')?.type).toMatch(/javascript/);
    expect(resolveStatic(dir, '/../secreto.txt')).toBeNull();
    expect(resolveStatic(dir, '/%2e%2e/secreto.txt')).toBeNull();
    expect(resolveStatic(dir, '/nada.js')).toBeNull();
    expect(resolveStatic(dir, '/_next')).toBeNull(); // una carpeta no es un archivo
  });
});

describe('listener de la red local', () => {
  let lan: LanServer | undefined;
  let app: Awaited<ReturnType<typeof buildApp>>['app'] | undefined;
  afterEach(async () => {
    await lan?.stop();
    await app?.close();
    lan = app = undefined;
  });

  const get = (port: number, p: string, headers: http.OutgoingHttpHeaders = {}, method = 'GET') =>
    new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>(
      (resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
          let body = '';
          res.on('data', (c) => (body += c));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
        });
        req.on('error', reject);
        req.end(method === 'POST' ? '{}' : undefined);
      },
    );

  async function setup() {
    const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lan-data-'));
    const webDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lan-web-'));
    fs.writeFileSync(path.join(webDir, 'index.html'), '<h1>web</h1>');
    const config = loadConfig({ MOCK: '1', DATA_DIR: dataDir, PORT: '0' });
    const log = createLogger({ logLevel: 'silent' });
    const built = await buildApp({
      config,
      log,
      ddragon: {
        status: () => ({ version: '1' }),
        get: () => undefined,
        refresh: async () => ({}),
      } as never,
    });
    app = built.app;
    await app.ready();
    const token = new LanToken(dataDir);
    // Puerto libre elegido por el sistema.
    const probe = http.createServer().listen(0, '127.0.0.1');
    await new Promise((r) => probe.once('listening', r));
    const port = (probe.address() as { port: number }).port;
    await new Promise((r) => probe.close(r));
    lan = new LanServer({
      app,
      token,
      webDir,
      port,
      addresses: () => [{ name: 'Wi-Fi', ip: '127.0.0.1', score: 10 }],
      log: { info() {}, warn() {} },
    });
    return { lan, token, port };
  }

  it('apagado por defecto: no escucha; al activarlo exige el token (cookie), sirve la web y la API, y bloquea lo peligroso', async () => {
    const { lan, token, port } = await setup();
    expect((await lan.sync(false, null)).running).toBe(false);
    await expect(get(port, '/')).rejects.toThrow(); // nada escuchando

    const st = await lan.sync(true, null);
    expect(st).toMatchObject({ enabled: true, running: true, ip: '127.0.0.1', port });

    // Sin token: 401 con instrucciones. Con token equivocado, también.
    expect((await get(port, '/')).status).toBe(401);
    expect((await get(port, '/?t=equivocado')).status).toBe(401);
    expect((await get(port, '/api/ddragon/status')).status).toBe(401);

    // QR: el token en la URL se cambia por una cookie.
    const first = await get(port, `/?t=${token.current}`);
    expect(first.status).toBe(302);
    const cookie = String(first.headers['set-cookie']);
    expect(cookie).toMatch(/nahizu_t=/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Strict/);
    const c = { cookie: cookie.split(';')[0]! };

    expect((await get(port, '/', c)).body).toContain('<h1>web</h1>');
    expect((await get(port, '/api/ddragon/status', c)).status).toBe(200);
    expect((await get(port, '/../etc/passwd', c)).status).toBe(404);
    // Las keys, el reinicio, el acceso compartido y el panel de red nunca salen por acá.
    for (const p of [
      '/api/secrets',
      '/api/restart',
      '/api/shutdown',
      '/api/diagnostics',
      '/api/access',
      '/api/access/redeem',
      '/api/lan',
    ]) {
      const r = await get(
        port,
        p,
        c,
        p === '/api/restart' || p === '/api/shutdown' ? 'POST' : 'GET',
      );
      expect(r.status, p).toBe(403);
    }
    // Un cambio desde el celular (misma web) se acepta aunque su Origin no sea el de loopback.
    const put = await get(
      port,
      '/api/settings',
      { ...c, origin: `http://192.168.1.20:${port}`, 'content-type': 'application/json' },
      'POST',
    );
    expect(put.status).not.toBe(403);

    // Rotar el token deja afuera a los celulares que ya habían entrado.
    token.rotate();
    expect((await get(port, '/', c)).status).toBe(401);

    await lan.sync(false, null);
    await expect(get(port, '/')).rejects.toThrow();
  });

  it('sin red local disponible lo dice en vez de abrir algo', async () => {
    const { lan } = await setup();
    (lan as unknown as { o: { addresses: () => unknown[] } }).o.addresses = () => [];
    const st = await lan.sync(true, null);
    expect(st.running).toBe(false);
    expect(st.error).toMatch(/red local/);
  });
});
