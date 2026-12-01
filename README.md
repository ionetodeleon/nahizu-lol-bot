# LoL Coach

Asistente de runas e ítems en tiempo real para League of Legends (LAS), pensado para un segundo monitor. UI en es_MX.

> En construcción por fases — ver [`docs/PLAN.md`](docs/PLAN.md) y [`docs/DECISIONS.md`](docs/DECISIONS.md).
> El README completo (requisitos, key de Riot, segundo monitor, limitaciones y reglas de Riot) llega en la fase 8.

## Desarrollo rápido

```bash
pnpm install
cp .env.example .env
pnpm dev          # server :4000 + web :3000
pnpm typecheck && pnpm lint && pnpm test
pnpm ddragon:sync # descarga/cachea Data Dragon (es_MX + en_US)
```

Uso diario: `pnpm build && pnpm start`.
