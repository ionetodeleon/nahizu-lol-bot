# Estado de Nahizu Sensei

_Una sola página. Se actualiza cada vez que se termina algo. Última actualización: 2026-12-04 (v0.9.3 lista para publicar)._

## Versión y datos
- **Última versión publicada:** **v0.9.2** (la v0.9.1 se saltó: nunca se publicó; la 0.9.2 trae todo lo suyo, ver `docs/releases/v0.9.2.md`) (Parte 1 del Backlog v4 + meta en «Acerca de»; `latest.json` en 0.9.2). Anterior: v0.8.1. Notas en `docs/releases/`.
- **Meta (release `meta`, parche 16.23, última corrida publicada: 2026-12-03 04:09 UTC, 12 min):** Estándar 43.977 partidas · High elo 16.717 · **ARAM 618 (100 campeones con muestra, publicado)** · **Caos, URF y Arena: 0** (sin muestra, no se publican). Esa corrida es **anterior** a los arreglos de modos. Corridas en curso/en cola al cerrar: `47048648295` (lanzada por vos sobre `4b2c8ee`, sin la cola 1740 ni la búsqueda de jugadores) y `47049477585` (sobre `5bcb8ae`, **la que sí confirma Caos y Arena**; espera su turno por la `concurrency`). Detalle en `meta-status.json` del release `meta` (`lastRun.modes`, `queuesSeen`, `extraQueues`, `lastSeen`).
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

## Rediseño (referencia U.GG, sin release hasta terminar la Parte 9)
Hecho y subido: Partes 0 a 9. 0 tokens y kit · 1 shell · 2 champ select (pestañas, temporizador, mejores picks, lectura del lobby, Equipamiento) · 3 partida con panel BUILD/Cara a cara y aliados · 4 perfil · 5 campeones · 6 resumen de partida · 7 configuración agrupada y paleta común · 8 celular y sitio · 9 capturas de todas las pantallas en 5 tamaños (`docs/redesign-shots/despues`, sin imágenes rotas ni errores de consola; los íconos que el simulador no trae salen marcados «~»).
Lista para publicar como v0.10.0 (notas en `docs/releases/v0.10.0.md`, falta `node scripts/set-version.mjs 0.10.0`, CI en verde y el workflow `release.yml`); **no se publicó**. v0.9.7 tampoco, y va incluida en 0.10.0.
No hecho del rediseño: pestañas de Configuración como paneles separados, «Novedades» rehecha, «Aprender el campeón», comparación lado a lado Recomendado/High elo, 4.º–6.º con WR en champ select, tarjetas por jugador con rango/WR, arrastrar roles.
Pendiente de probar con el juego abierto (no se puede desde el sandbox):
- El temporizador de champ select usa `timer.adjustedTimeLeftInPhase` de la LCU: confirmar que cuenta bien en un draft real y en ARAM/Arena.
- Datos que hoy no llegan y por eso no están en pantalla: rango/WR/partidas por jugador en las tarjetas de la partida, «Cara a cara» por jugador, reordenar roles arrastrando, hechizos y runas por partida en el historial, y abrir el perfil de otro jugador desde el buscador.

## 1. A medias o sin terminar
- [ ] **Conteos de Caos y Arena sin confirmar:** la corrida `47049477585` todavía no corrió (ver arriba). Hasta que termine no puedo decir si Arena (cola 1740) y Caos (búsqueda de jugadores) ya juntan partidas.
- [x] **v0.9.3 publicada** (tour, proxy fijo + diagnóstico, puerto/cierre limpio, avisos 3 s, asistente nuevo, resumen fijo, PTT global desde Rust, íconos y números): publicada cuando `latest.json` diga 0.9.3.
- [x] **v0.9.4 publicada** (timers de hechizos con un click en el panel de enemigos): publicada cuando `latest.json` diga 0.9.4.
- [x] **v0.9.5 publicada** (tecla para hablar: motor siempre montado, alternar, grabación desde Rust, log por etapa): publicada cuando `latest.json` diga 0.9.5. Falta confirmarla en una PC con Windows y el LoL al frente.
- [x] **v0.9.6 publicada** (desvíos de ítems en ranuras 4–6, fuente/n del core, auditoría del core, scouting con motivo, «próximo pico»): publicada cuando `latest.json` diga 0.9.6. Falta confirmar el scouting con una partida real.
- [ ] **v0.9.7** (core por popularidad + win rate 50/50, HUD con la build en una fila, tour y capturas nuevos): publicada cuando `latest.json` diga 0.9.7.
- [x] **v0.9.2 publicada** (incluye todo lo de la 0.9.1, que se saltó). `latest.json` en 0.9.2.
- [ ] **Tabla de `GITHUB_STEP_SUMMARY` nunca vista en una corrida real** (solo probada en un test); la corrida `47048648295` ya incluye el código y debería mostrarla en su pestaña Summary.
- [ ] **Jade (4320):** no se confirmó su `gameMode` ni si es de la Grieta; hoy la app avisa «sin datos». Falta la fila de `queues:list` (columna de modo).
- [x] Panel de admin: último disparo del cron y colas vistas por modo (en Meta). Hecho en v0.9.1 (sale con el próximo deploy del admin).
- [x] `schedule` de `meta.yml` borrado (dispara el cron externo).
- [ ] Lista de tareas interna con entradas viejas (#10, #12–#14); no afectan al producto.

## Infraestructura y CI
- `pnpm typecheck` (lo que corre el CI) compila todos los paquetes y además cada proyecto de Vercel (proxy, sitio, admin) **aislado y con tsconfig autocontenido**, para que ningún deploy compile en modo no estricto sin que nos enteremos (DECISIONS 217-218; `scripts/check-vercel-isolated.mjs`).
- Un deploy del proxy (`f7e1865`) falló por eso; corregido en `877a70e` (ver «Lo que tenés que hacer»).
- **Deploys de Vercel (tope de 100/día en Hobby):** cada `vercel.json` (proxy, sitio, admin) tiene `ignoreCommand`: solo se construye `main` y solo si cambiaron las carpetas del proyecto (admin también mira `apps/proxy/src`). Un push que toca solo la app de escritorio, el servidor o los docs no gasta deploys (DECISIONS 220). Un deploy fallido no se reintenta solo si el siguiente commit no toca el proyecto: usar «Redeploy».

## En pausa
- **Backlog v4 Parte 2** (v4-4 modo streamer, v4-5 inglés/portugués, v4-6 rendimiento, v4-7 «¿por qué?»/«no me sirvió», v4-8 confianza/borrar datos, v4-9 atajos) y **Parte 3**. No empezadas; decisión del usuario.

## 2. Hecho pero NO probado contra lo real
- **Vercel:** `/api/cron/meta` (con `CRON_SECRET`), el cron diario de respaldo, el `ignoreCommand` de los tres proyectos y los `tsconfig` autocontenidos. Todo se simuló localmente (tests con fetch falso, copia aislada con `tsc`, repo temporal para el `git diff`); el único build real fue el que falló y ya se corrigió.
- **GitHub:** `workflow_dispatch` desde el proxy y desde el admin con token fine-grained; el login OAuth del admin; la tabla de `GITHUB_STEP_SUMMARY`; el descubrimiento de colas contra datos reales de Match-v5 (los `gameMode` `KIWI`/`CHERRY`/`URF` están asumidos; el de Jade y los de las colas nuevas se desconocen).
- **Upstash:** todo el panel de admin (métricas, feedback, auditoría, controles), el registro `cron:meta:last` y los endpoints `/api/metrics` y `/api/feedback` con Redis real (solo se probaron con Redis en memoria).
- **Cliente de LoL:** `queues:list` (lo corriste y sus conclusiones ya están aplicadas); **sin probar** el modo de ventana del onboarding (`/lol-game-settings/v1/game-settings` → `General.WindowMode` 0/1/2), los avisos con voz real en una pelea real, y las coordenadas de jungla.
- **App de escritorio:** actualización automática 0.8.1 → 0.9.0, ícono nuevo y el onboarding dentro de la ventana de Tauri (solo se probó en el navegador del simulador).
- **Riot en vivo:** aumentos de Arena/Caos por la Live API (no confirmado) y «ganar = top 4» en Arena (supuesto).

## 3. Bugs y deudas técnicas conocidas
- Las **winrates de aumentos** se calculan en el servidor aunque no se muestren (DECISIONS 203): si Riot lo objeta, hay que dejar de recolectarlas.
- **«N partidas» en Acerca de es aproximado**: se estima como filas `total` ÷ 10. En Arena (16 jugadores por partida) se sobreestima.
- **`huntMode`** gasta hasta ~80 pedidos por modo y por corrida aunque el modo esté inactivo (URF hoy); aceptable con 4 corridas por día, pero es desperdicio de cuota.
- **`ignoreCommand`:** un deploy fallido no se reintenta solo si el siguiente commit no toca el proyecto; el panel depende de `apps/proxy/src` (si usa `packages/shared`, hay que sumarlo al comando).
- Las **opciones de `tsconfig.base.json` están duplicadas** en proxy/sitio/admin (el CI verifica que no se desalineen).
- Las **capturas del simulador son representativas**, no del juego real, y se regeneran en cada `sim-verify` (ruido en los diffs).
- **Subir la versión** exige editar `Cargo.lock` a mano además de `pnpm release:version`.
- La **voz y los modos de aviso son por dispositivo** (`localStorage`), no se sincronizan.

## 4. Lo que tenés que hacer o probar vos
- [ ] **Cargar en Vercel (proxy)** `CRON_SECRET` y `META_DISPATCH_TOKEN` (fine-grained, solo Actions R/W sobre `nahizu-lol-bot`), redeployar y **crear el job de cron-job.org** cada 6 h con `Authorization: Bearer …` (pasos en `docs/PROXY.md`). Confirmar que aparece una corrida de `meta.yml`.
- [ ] **Confirmar que el redeploy del proxy salió verde** tras los arreglos de tipos, y revisar `/api/health`.
- [ ] **Con el juego abierto (v0.9.1):** (a) la tecla para hablar F9 con LoL en «Sin bordes» en primer plano: tono al empezar y terminar, y que el juego no reciba nada; probar también «Pantalla completa»; (b) F10/F8 para confirmar/descartar un hechizo; (c) build completa con 6 ítems: «Vendé X → comprá Y» o «Build completa ✓», y que no pida vender el amuleto; (d) botas con inventario lleno.
- [ ] **Mirar la pestaña Summary** de la corrida `47048648295` (tabla por perfil) y, cuando termine `47049477585`, pasarme o dejarme leer `meta-status.json` para ver Caos y Arena.
- [ ] **`pnpm queues:list` otra vez** si querés confirmar Jade (4320): pasame la fila con su modo.
- [ ] **Con el juego abierto:** onboarding con LoL en ventana / pantalla completa / sin bordes; una pelea real con la voz activada (un aviso a la vez, modo pelea); Arena y ARAM Caos para ver si la Live API da los aumentos; ruta de jungla.
- [ ] **Instalar v0.9.2 sobre la v0.8.1** y confirmar actualización automática e ícono.
- [ ] **Desplegar el panel de admin** en Vercel (variables y pasos en `docs/ADMIN.md`) y probar el login, un código de invitación y un reporte de problema reales.
- [ ] Cuando el cron externo ande: confirmar que corre cada 6 h (esto reemplaza al colector de tu PC, que ya está cortado).

## Documentos
[PLAN](PLAN.md) · [DECISIONS](DECISIONS.md) · [PROMPTS-v4](PROMPTS-v4.md) · [ADMIN](ADMIN.md) · [PROXY](PROXY.md) · [DUO](DUO.md) · [UX-AUDIT](UX-AUDIT.md) · [RIOT-PRODUCTION-KEY](RIOT-PRODUCTION-KEY.md) · [releases](releases/)
