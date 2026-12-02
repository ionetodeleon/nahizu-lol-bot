import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

/** Sesión de champ select grabada: cada frame es el JSON crudo de `/lol-champ-select/v1/session`. */
export const ChampSelectFixture = z.object({
  name: z.string(),
  description: z.string().optional(),
  frames: z.array(z.object({ atMs: z.number().min(0), session: z.unknown() })).min(1),
});
export type ChampSelectFixture = z.infer<typeof ChampSelectFixture>;

/** Partida grabada: cada frame es el JSON crudo de `/liveclientdata/allgamedata`. */
export const LiveGameFixture = z.object({
  name: z.string(),
  description: z.string().optional(),
  frames: z.array(z.object({ atMs: z.number().min(0), allgamedata: z.unknown() })).min(1),
});
export type LiveGameFixture = z.infer<typeof LiveGameFixture>;

export interface Scenario {
  name: string;
  champSelect?: ChampSelectFixture;
  live?: LiveGameFixture;
}

async function readJson<T>(file: string, schema: z.ZodType<T>): Promise<T | undefined> {
  let text: string;
  try {
    text = await fs.readFile(file, 'utf8');
  } catch {
    return undefined;
  }
  return schema.parse(JSON.parse(text));
}

/** Un escenario = `fixtures/champselect/<name>.json` + `fixtures/livegame/<name>.json` (cualquiera puede faltar). */
export async function loadScenario(fixturesDir: string, name: string): Promise<Scenario> {
  const champSelect = await readJson(
    path.join(fixturesDir, 'champselect', `${name}.json`),
    ChampSelectFixture,
  );
  const live = await readJson(path.join(fixturesDir, 'livegame', `${name}.json`), LiveGameFixture);
  if (!champSelect && !live) {
    const known = await listScenarios(fixturesDir);
    throw new Error(
      `Escenario mock "${name}" no encontrado en ${fixturesDir}. Disponibles: ${known.join(', ') || '(ninguno)'}`,
    );
  }
  return { name, ...(champSelect ? { champSelect } : {}), ...(live ? { live } : {}) };
}

export async function listScenarios(fixturesDir: string): Promise<string[]> {
  const names = new Set<string>();
  for (const sub of ['champselect', 'livegame']) {
    try {
      for (const f of await fs.readdir(path.join(fixturesDir, sub)))
        if (f.endsWith('.json')) names.add(f.slice(0, -5));
    } catch {
      /* carpeta inexistente */
    }
  }
  return [...names].sort();
}
