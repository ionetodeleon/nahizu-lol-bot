/** Resumen de la corrida en la pestaña «Summary» de GitHub Actions (`GITHUB_STEP_SUMMARY`); fuera de Actions no hace nada. */
import fs from 'node:fs';
import { PROFILE_NAME } from '@lolcoach/shared';
import type { ProfileReport } from './profile-report';

export function profileTable(
  patch: string,
  rep: ProfileReport[],
  publish?: Record<string, string>,
): string {
  const head = publish
    ? '| Perfil | Partidas | Campeones vistos | Con muestra | Publicación |\n|---|---:|---:|---:|---|'
    : '| Perfil | Partidas | Campeones vistos | Con muestra |\n|---|---:|---:|---:|';
  const rows = rep.map((r) => {
    const base = `| ${PROFILE_NAME[r.profile]} | ${r.matches} | ${r.championsSeen} | ${r.championsWithSample} (${r.groupsWithSample} comb.)`;
    return publish ? `${base} | ${publish[r.profile] ?? '—'} |` : `${base} |`;
  });
  return `### Meta · parche ${patch}\n\n${head}\n${rows.join('\n')}\n`;
}

export function writeStepSummary(
  markdown: string,
  file = process.env.GITHUB_STEP_SUMMARY,
): boolean {
  if (!file) return false;
  try {
    fs.appendFileSync(file, `${markdown}\n`);
    return true;
  } catch {
    return false;
  }
}
