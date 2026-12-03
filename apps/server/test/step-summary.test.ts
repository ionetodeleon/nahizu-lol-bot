import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { profileTable, writeStepSummary } from '../src/meta/step-summary';
import type { ProfileReport } from '../src/meta/profile-report';

const rep: ProfileReport[] = [
  {
    profile: 'standard',
    matches: 640,
    championsSeen: 60,
    groupsWithSample: 80,
    championsWithSample: 50,
    seeds: 0,
  },
];
describe('resumen de la corrida (GITHUB_STEP_SUMMARY)', () => {
  it('arma la tabla con y sin publicación', () => {
    const t = profileTable('15.9', rep, { standard: 'publicado' });
    expect(t).toContain('parche 15.9');
    expect(t).toContain('| 640 |');
    expect(t).toContain('publicado');
    expect(profileTable('15.9', rep)).not.toContain('Publicación');
  });
  it('escribe en el archivo y no hace nada sin él', () => {
    const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ss-')), 'sum.md');
    expect(writeStepSummary('hola', f)).toBe(true);
    expect(fs.readFileSync(f, 'utf8')).toContain('hola');
    expect(writeStepSummary('x', '')).toBe(false);
  });
});
