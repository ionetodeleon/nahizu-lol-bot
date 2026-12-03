# Estado de Nahizu Sensei

_Una sola página. Se actualiza cada vez que se termina algo. Última actualización: 2026-12-03 (v0.9.0 en preparación)._

## Versión y datos
- **Última versión publicada:** **v0.9.0** (Parte 1 del Backlog v4 + meta en «Acerca de»; `latest.json` en 0.9.0). Anterior: v0.8.1. Notas en `docs/releases/`.
- **Meta (release `meta`, parche 16.23, corrida de prueba de 12 min del 2026-12-03 04:09 UTC):** Estándar 43.977 partidas · Alto elo 16.717 · **ARAM 618 (100 campeones con muestra, publicado)** · **Caos, URF y Arena: 0** (sin muestra, no se publican). Detalle en `meta-status.json` del release `meta` del repo de releases.
- **Modos Caos/URF/Arena:** con semillas prestadas de ARAM (6 y 9 jugadores) siguen en 0 ids, sin errores. Las colas (2400, 900/1900, 1700/1710) coinciden con las de la app, así que lo más probable es que no estén activas en LAS ahora o que no haya partidas recientes. Es un diagnóstico, no un fallo del colector: la tabla de `lastRun.modes` lo deja a la vista. **ARAM sí anda de punta a punta (recolección y publicación).** Se vuelve a probar en la próxima corrida y cuando Riot rote los modos.
- **Cron de la meta (`23 */6 * * *`):** todavía **no se vio ninguna corrida `schedule`** (solo `workflow_dispatch`). Hace falta la variable de repo `META_CRON_ENABLED=1`; no pude leerla desde acá. Hasta confirmarlo, el colector de tu PC sigue siendo necesario.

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
- Caos/URF/Arena: reintentar en otra corrida/rotación; si siguen en 0, evaluar sembrar con partidas propias de esos modos (quien los juega).
- Decidir y armar un respaldo del cron (Vercel Cron → `workflow_dispatch`) si `schedule` no dispara.
- Las winrates de aumentos se siguen calculando en el servidor aunque no se muestren (decisión consciente, DECISIONS 203).
- Production Key: no hace falta con ≤ 10 personas; todo está listo para pedirla.

## En pausa
- **Backlog v4 Parte 2** (v4-4 modo streamer, v4-5 inglés/portugués, v4-6 rendimiento, v4-7 «¿por qué?»/«no me sirvió», v4-8 confianza/borrar datos, v4-9 atajos) y **Parte 3**. No empezadas; decisión del usuario.

## Lo que tenés que probar o hacer vos
- [ ] Desplegar el panel de admin en Vercel (variables y pasos en `docs/ADMIN.md`); nunca se probó contra Upstash/GitHub reales.
- [ ] Definir la variable de repo `META_CRON_ENABLED=1` y confirmar que aparece una corrida `schedule`; recién ahí apagar el colector de tu PC.
- [ ] Con el juego abierto: modo de ventana del onboarding (ventana / pantalla completa / sin bordes) y que los avisos no se pisen en una pelea real.
- [ ] Con el juego abierto: aumentos de Arena/Caos en la Live API (no confirmado), coordenadas de jungla, Arena «ganar = top 4» (supuesto).
- [ ] Instalar v0.9.0 desde la v0.8.1 y confirmar la actualización automática y el ícono.
- [ ] Las capturas del simulador son representativas, no del juego real.

## Documentos
[PLAN](PLAN.md) · [DECISIONS](DECISIONS.md) · [PROMPTS-v4](PROMPTS-v4.md) · [ADMIN](ADMIN.md) · [PROXY](PROXY.md) · [DUO](DUO.md) · [UX-AUDIT](UX-AUDIT.md) · [RIOT-PRODUCTION-KEY](RIOT-PRODUCTION-KEY.md) · [releases](releases/)
