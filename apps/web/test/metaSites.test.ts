import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { championSlug, metaUrl } from '../lib/metaSites';

describe('direcciones de MetaSRC y U.GG', () => {
  // [id de Data Dragon, nombre en pantalla (es_MX), rol de la app] → dirección esperada en cada sitio
  const casos: [string, string, string, string, string][] = [
    [
      'Kaisa',
      "Kai'Sa",
      'bottom',
      'https://www.metasrc.com/lol/build/kaisa/adc',
      'https://u.gg/lol/champions/kaisa/build/adc',
    ],
    [
      'LeeSin',
      'Lee Sin',
      'jungle',
      'https://www.metasrc.com/lol/build/leesin/jungle',
      'https://u.gg/lol/champions/leesin/build/jungle',
    ],
    [
      'Nunu',
      'Nunu y Willump',
      'jungle',
      'https://www.metasrc.com/lol/build/nunu/jungle',
      'https://u.gg/lol/champions/nunu/build/jungle',
    ],
    [
      'Renata',
      'Renata Glasc',
      'utility',
      'https://www.metasrc.com/lol/build/renata/support',
      'https://u.gg/lol/champions/renata/build/supp',
    ],
    [
      'MonkeyKing',
      'Wukong',
      'top',
      'https://www.metasrc.com/lol/build/wukong/top',
      'https://u.gg/lol/champions/wukong/build/top',
    ],
  ];
  for (const [id, name, pos, meta, ugg] of casos) {
    it(`${name}: con el id de Data Dragon y con el nombre en pantalla da la misma dirección`, () => {
      expect(metaUrl('metasrc', { id, name }, pos)).toBe(meta);
      expect(metaUrl('ugg', { id, name }, pos)).toBe(ugg);
      expect(metaUrl('metasrc', { name }, pos)).toBe(meta);
      expect(metaUrl('ugg', { name }, pos)).toBe(ugg);
    });
  }

  it('otros nombres raros y los roles (central, superior, mayúsculas)', () => {
    expect(championSlug({ name: "Cho'Gath" })).toBe('chogath');
    expect(championSlug({ name: 'Dr. Mundo' })).toBe('drmundo');
    expect(championSlug({ name: "Rek'Sai" })).toBe('reksai');
    expect(championSlug({ name: 'Nunu & Willump' })).toBe('nunu');
    expect(championSlug({ name: 'Bel’Veth' })).toBe('belveth');
    expect(metaUrl('ugg', { name: 'Ahri' }, 'MIDDLE')).toBe(
      'https://u.gg/lol/champions/ahri/build/mid',
    );
    expect(metaUrl('metasrc', { name: 'Ahri' }, 'middle')).toBe(
      'https://www.metasrc.com/lol/build/ahri/mid',
    );
  });

  it('sin rol (o con uno desconocido) va a la página general del campeón', () => {
    expect(metaUrl('metasrc', { name: 'Ahri' })).toBe('https://www.metasrc.com/lol/build/ahri');
    expect(metaUrl('ugg', { name: 'Ahri' }, '')).toBe('https://u.gg/lol/champions/ahri/build');
    expect(metaUrl('ugg', { name: 'Ahri' }, 'raro')).toBe('https://u.gg/lol/champions/ahri/build');
  });
});

describe('la ventana de MetaSRC / U.GG no tiene capabilities', () => {
  const dir = join(__dirname, '../../desktop/src-tauri/capabilities');
  const caps = readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => ({
      f,
      c: JSON.parse(readFileSync(join(dir, f), 'utf8')) as Record<string, unknown>,
    }));
  const rust = readFileSync(join(__dirname, '../../desktop/src-tauri/src/metawin.rs'), 'utf8');
  const conf = readFileSync(join(__dirname, '../../desktop/src-tauri/tauri.conf.json'), 'utf8');

  it('ninguna capability nombra la ventana (ni con comodines), ni habilita dominios remotos', () => {
    const label = /LABEL: &str = "([^"]+)"/.exec(rust)![1]!;
    expect(label).toBe('meta-site');
    for (const { f, c } of caps) {
      const windows = (c.windows as string[] | undefined) ?? [];
      const webviews = (c.webviews as string[] | undefined) ?? [];
      expect(windows, `${f}: solo la ventana principal`).toEqual(['main']);
      expect(
        webviews.filter((w) => w !== 'main'),
        f,
      ).toEqual([]);
      expect(c.remote, `${f}: sin acceso remoto al IPC`).toBeUndefined();
      expect(JSON.stringify(c)).not.toContain(label);
      expect(JSON.stringify(c)).not.toContain('*');
    }
  });

  it('la configuración no abre el IPC a dominios remotos y la ventana no inyecta ni lee nada de la página', () => {
    expect(conf).not.toMatch(/dangerousRemoteDomainIpcAccess|withGlobalTauri/);
    const code = rust
      .split('#[cfg(test)]')[0]!
      .split('\n')
      .filter((l) => !l.trim().startsWith('//'))
      .join('\n');
    expect(code).not.toMatch(/initialization_script|\.eval\(|evaluate_script/);
    expect(code).toMatch(/\.on_navigation\(/);
    expect(code).toMatch(/\.on_new_window\(/);
  });
});
