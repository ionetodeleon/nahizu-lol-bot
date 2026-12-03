# Estado de Nahizu Sensei

_Una sola página. Se actualiza cada vez que se termina algo. Última actualización: 2026-12-03 (v0.9.0 en preparación)._

## Versión y datos
- **Última versión publicada:** **v0.9.0** (Parte 1 del Backlog v4 + meta en «Acerca de»; `latest.json` en 0.9.0). Anterior: v0.8.1. Notas en `docs/releases/`.
- **Meta (release `meta`, parche 16.23, corrida de prueba de 12 min del 2026-12-03 04:09 UTC):** Estándar 43.977 partidas · Alto elo 16.717 · **ARAM 618 (100 campeones con muestra, publicado)** · **Caos, URF y Arena: 0** (sin muestra, no se publican). Detalle en `meta-status.json` del release `meta` del repo de releases.
- **Modos (según `pnpm queues:list` real):** Arena → la cola activa es la **1740** (la meta buscaba 1700/1710): corregido. Caos → la 2400 está activa, pero las semillas no la juegan: ahora hay búsqueda de jugadores (`huntMode`). URF → solo 740/741 (Clash, no se recolecta): en espera hasta que vuelva. Swiftplay (480) = Grieta; **Jade (4320)** = modo nuevo sin datos (por confirmar su `gameMode`). Detalle en DECISIONS 219. Resultado de la corrida de prueba: ver abajo.
- **Cron de la meta:** el `schedule` de GitHub nunca corrió (aun con `META_CRON_ENABLED=1`). Reemplazado por `/api/cron/meta` en el proxy, que lanza `workflow_dispatch`: **cron-job.org cada 6 h** (principal) + Vercel Cron diario `23 3 * * *` (respaldo, porque Hobby no admite más; DECISIONS 216, `docs/PROXY.md`). **Falta cargar `CRON_SECRET` y `META_DISPATCH_TOKEN` en Vercel y crear el job en cron-job.org**. El colector de tu PC ya está cortado.

## Hecho
**Fases (`docs/PLAN.md`)**
- Fases 0–10: base, LCU/Live API, motor de recomendación, meta con datos reales, LLM, champ select e importación, scouting, rediseño de UI, empaquetado Tauri y releases.

**Backlog v2/v3 (`docs/PLAN.md`, `docs/DECISIONS.md`)**
- Perfil/lobby, post-partida, dúo, voz, jungla, tilt, asistente, objetivos, actualizaciones con versión mínima obligatoria.
- Proxy en Vercel + Upstash con códigos, cuotas y modo proxy en la app (`docs/PROXY.md`).
- Modos ARAM/Caos/URF/Arena y aumentos (sin winrate, política de Riot).
- Pulido UX (`docs/UX-AUDIT.md`), imágenes sin romper, HUD sin scroll en 3 tamaños.
- Sitio público, privacidad y términos, `riot.txt`, pedido de Production Key preparado (`docs/RIOT-PRODUCTION-KEY.md`).
- Panel de admin con métricas anónimas, feedback y controles (`docs/ADMIN.md`).

**Backlog v4 Parte 1 (`docs/PROMPTS-v4.md`)**
- v4-1 onboarding · v4-2 HUD con presets · v4-3 presupuesto de avisos.
- Línea de meta en «Acerca de» y resumen en `GITHUB_STEP_SUMMARY`.

## Falta (desarrollo)
- Caos/URF/Arena: el colector ya descubre colas nuevas y reintenta solo en cada corrida; falta confirmar con `pnpm queues:list` y con la próxima corrida.
- Decidir y armar un respaldo del cron (Vercel Cron → `workflow_dispatch`) si `schedule` no dispara.
- Las winrates de aumentos se siguen calculando en el servidor aunque no se muestren (decisión consciente, DECISIONS 203).
- Production Key: no hace falta con ≤ 10 personas; todo está listo para pedirla.

## Infraestructura y CI
- `pnpm typecheck` (lo que corre el CI) compila todos los paquetes y además cada proyecto de Vercel (proxy, sitio, admin) **aislado y con tsconfig autocontenido**, para que ningún deploy compile en modo no estricto sin que nos enteremos (DECISIONS 217-218; `scripts/check-vercel-isolated.mjs`).
- Un deploy del proxy (`f7e1865`) falló por eso; corregido en `877a70e`. Hay que confirmar que el redeploy de Vercel salga verde.

- **Deploys de Vercel (tope de 100/día en Hobby):** cada `vercel.json` (proxy, sitio, admin) tiene `ignoreCommand`: solo se construye `main` y solo si cambiaron las carpetas del proyecto (admin también mira `apps/proxy/src`). Un push que toca solo la app de escritorio, el servidor o los docs no gasta deploys (DECISIONS 220). Un deploy fallido no se reintenta solo si el siguiente commit no toca el proyecto: usar «Redeploy».

## En pausa
- **Backlog v4 Parte 2** (v4-4 modo streamer, v4-5 inglés/portugués, v4-6 rendimiento, v4-7 «¿por qué?»/«no me sirvió», v4-8 confianza/borrar datos, v4-9 atajos) y **Parte 3**. No empezadas; decisión del usuario.

## Lo que tenés que probar o hacer vos
- [ ] Desplegar el panel de admin en Vercel (variables y pasos en `docs/ADMIN.md`); nunca se probó contra Upstash/GitHub reales.
- [ ] Cargar en Vercel (proxy) `CRON_SECRET` y `META_DISPATCH_TOKEN`, redeployar y crear el job de cron-job.org cada 6 h con el header `Authorization: Bearer …` (pasos en `docs/PROXY.md`); confirmar que aparece una corrida de `meta.yml`.
- [ ] Con el cliente de LoL abierto: `pnpm queues:list` y pasarme la salida (para confirmar los ids y si Caos/URF/Arena están activos).
- [ ] Con el juego abierto: modo de ventana del onboarding (ventana / pantalla completa / sin bordes) y que los avisos no se pisen en una pelea real.
- [ ] Con el juego abierto: aumentos de Arena/Caos en la Live API (no confirmado), coordenadas de jungla, Arena «ganar = top 4» (supuesto).
- [ ] Instalar v0.9.0 desde la v0.8.1 y confirmar la actualización automática y el ícono.
- [ ] Las capturas del simulador son representativas, no del juego real.

## Documentos
[PLAN](PLAN.md) · [DECISIONS](DECISIONS.md) · [PROMPTS-v4](PROMPTS-v4.md) · [ADMIN](ADMIN.md) · [PROXY](PROXY.md) · [DUO](DUO.md) · [UX-AUDIT](UX-AUDIT.md) · [RIOT-PRODUCTION-KEY](RIOT-PRODUCTION-KEY.md) · [releases](releases/)
