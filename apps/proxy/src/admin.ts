import type { ProxyConfig } from './config.js';
import { allInvites, isActive, type Invite } from './invites.js';
import type { KV } from './kv.js';
import { usageOf } from './quota.js';

export interface InviteRow {
  name: string;
  code: string;
  /** "activo", "sin usar", "revocado", "vencido". */
  status: string;
  firstUsedAt: number | null;
  lastUsedAt: number | null;
  installs: string;
  riotToday: number;
  llmToday: number;
  riotTotal: number;
  llmTotal: number;
}

export function statusOf(i: Invite, installs: number, now: number): string {
  if (i.revoked) return 'revocado';
  if (!isActive(i, now)) return 'vencido';
  return installs === 0 ? 'sin usar' : 'activo';
}

export async function listRows(kv: KV, cfg: ProxyConfig, now = Date.now()): Promise<InviteRow[]> {
  const rows: InviteRow[] = [];
  for (const i of await allInvites(kv)) {
    const u = await usageOf(kv, i.code, cfg, now);
    rows.push({
      name: i.name,
      code: i.code,
      status: statusOf(i, u.installs, now),
      firstUsedAt: u.firstUsedAt,
      lastUsedAt: u.lastUsedAt,
      installs: `${u.installs}/${i.maxUses}`,
      riotToday: u.riotToday,
      llmToday: u.llmToday,
      riotTotal: u.riotTotal,
      llmTotal: u.llmTotal,
    });
  }
  return rows;
}

const date = (ms: number | null) =>
  ms ? new Date(ms).toISOString().slice(0, 16).replace('T', ' ') : '—';

/** Tabla de texto para la terminal. */
export function formatRows(rows: InviteRow[]): string {
  if (rows.length === 0)
    return 'No hay códigos todavía. Creá uno con: pnpm proxy:invite crear "Juan"';
  const head = [
    'Nombre',
    'Código',
    'Estado',
    'Primer uso',
    'Último uso',
    'Instal.',
    'Hoy (Riot/IA)',
    'Total (Riot/IA)',
  ];
  const body = rows.map((r) => [
    r.name,
    r.code,
    r.status,
    date(r.firstUsedAt),
    date(r.lastUsedAt),
    r.installs,
    `${r.riotToday}/${r.llmToday}`,
    `${r.riotTotal}/${r.llmTotal}`,
  ]);
  const w = head.map((h, i) => Math.max(h.length, ...body.map((b) => b[i]!.length)));
  const line = (c: string[]) => c.map((x, i) => x.padEnd(w[i]!)).join('  ');
  return [line(head), line(w.map((n) => '─'.repeat(n))), ...body.map(line)].join('\n');
}

/** "30d", "12h" o "2026-12-31" → milisegundos desde epoch. */
export function parseExpiry(v: string, now = Date.now()): number | null {
  const rel = /^(\d+)([dh])$/.exec(v);
  if (rel) return now + Number(rel[1]) * (rel[2] === 'd' ? 86_400_000 : 3_600_000);
  const abs = Date.parse(`${v}T23:59:59Z`);
  return Number.isFinite(abs) ? abs : null;
}
