# Estado de Nahizu Sensei

_Una sola página. Se actualiza cada vez que se termina algo. Última actualización: 2026-12-11 (v0.11.0 en preparación)._

## Versión y datos

- **En preparación:** **v0.11.0** (pulido estilo U.GG completo: filtros de rango y parche, región guardada (filtro deshabilitado hasta tener muestra), orden de subida real por nivel, perfil completo con ícono, pestañas, 10 jugadores y «Jugaste con», nombres sin números; decisiones 268–269, notas en `docs/releases/v0.11.0.md`). **Publicada:** **v0.10.7** (ventana MetaSRC/U.GG que carga y se cierra siempre, catálogo con reintentos, runas con el criterio del core, picks sin muestra aparte, decisión 267). **Publicada:** **v0.10.6** (botones MetaSRC / U.GG, decisión 266) y **v0.10.5** (un solo conjunto de teclas en Rust cargado al arrancar, gancho desde el inicio con log de versión/elevación/error, sondeo de respaldo, «Probar teclado», job de CI con la app empaquetada; temporizadores de objetivos del parche 26.24: Larvas 8:00, Heraldo 15:00, Barón 20:00, sin Atakhan; decisión 265).
- **Última versión publicada:** **v0.10.4** (teclas de voz libres: cualquier tecla, combinación o botón lateral del mouse capturados apretando, mantener para hablar con combinaciones, conflictos, log de cada pulsación con elevación y ventana en foco, indicador «Tecla detectada ✓»; más la opción «Iniciar como administrador»; decisiones 263–264, notas en `docs/releases/v0.10.4.md`). Antes: **v0.10.3** (botas base = la más comprada y sin depender del rival, asistente con guardia de verbos —eval con IA real 100 %, unknown 33/33—, poda solo del parche vigente; notas en `docs/releases/v0.10.3.md`). Antes: v0.10.2 (iniciales de apoyo/jungla, botas con muestra chica). Meta (10/12): base 941 → 896 MB tras compactar (caché comprimida 216 MB); Jinx 223 y Kai'Sa 501 partidas con botas; comparación de 6 vs MetaSRC 71 % → 79 %. Antes: v0.10.1, Antes: **v0.10.0** (rediseño completo + letras de tier, buscador de jugadores, Cara a cara, Configuración en pestañas; `latest.json` en 0.10.0, release de Windows en verde; notas en `docs/releases/v0.10.0.md`). Incluye lo de la v0.9.7, que nunca se publicó aparte. Anterior: v0.9.2.
- **Sin probar con el LoL real (a mano):** F9 con el juego en foco (con «Iniciar como administrador» si el juego corre elevado), el aviso de Windows (UAC) y que Vanguard no objete el gancho de teclado. El CI prueba teclas reales sintéticas contra el gancho, el motor de combinaciones y el instalador con accesos directos reales, no el juego.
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

## Rediseño (referencia U.GG) — publicado en v0.10.0

Hecho y subido: Partes 0 a 9. 0 tokens y kit · 1 shell · 2 champ select (pestañas, temporizador, mejores picks, lectura del lobby, Equipamiento) · 3 partida con panel BUILD/Cara a cara y aliados · 4 perfil · 5 campeones · 6 resumen de partida · 7 configuración agrupada y paleta común · 8 celular y sitio · 9 capturas de todas las pantallas en 5 tamaños (`docs/redesign-shots/despues`, sin imágenes rotas ni errores de consola; los íconos que el simulador no trae salen marcados «~»).
Publicado como v0.10.0 (CI en verde, `release.yml` verde, `latest.json` en 0.10.0). La v0.9.7 nunca salió aparte y va incluida.
Después del rediseño y antes de v0.10.0 se terminó con datos que ya existían (DECISIONS 249–257): letras de tier (S+ a C) con win rate, pick rate y ban rate · Recomendado vs High elo lado a lado · ítems 4.º–6.º con win rate y n (en Arena/aumentos solo % de uso) · arrastrar para corregir roles rivales · hechizos y runas por partida en el historial · buscador de jugadores por Riot ID (misma pantalla de perfil) · tarjetas de rival con rango/WR y «Cara a cara» campeón contra campeón con n y aviso de muestra chica · Configuración en seis pestañas · «Novedades» rehecha · arreglo del «No encontré la cuenta» (validación del proxy rechazaba etiquetas con tildes).
Sigue sin hacerse: «Aprender el campeón».
Pendiente de probar con el juego abierto o contra Riot real (no se puede desde el sandbox):

- El temporizador de champ select usa `timer.adjustedTimeLeftInPhase` de la LCU: confirmar que cuenta bien en un draft real y en ARAM/Arena.
- **Scouting «No encontré la cuenta»:** la causa real contra Riot no está confirmada. Se corrigió la validación del proxy (etiquetas con tildes → 400) y la normalización de Riot ID; si en la partida real sigue fallando, el log dice si el 404 vino del proxy o de Riot.
- **Buscador de jugadores:** solo probado con datos falsos del simulador (`Hide on bush#KR1`); contra Riot real gasta ~13 pedidos por búsqueda (caché de 5 min).
- **Letras de tier:** el ban rate se junta desde esta versión (match-v5 `teams[].bans`); hasta que el colector acumule ≥30 partidas con bans, las letras usan solo win rate y pick rate (65/35). En el simulador casi no se ven (hay <10 campeones por rol).
- Los roles rivales corregidos a mano solo cambian lo que se muestra, no la recomendación del servidor.

## 2. Hecho pero NO probado contra lo real

- **Vercel:** `/api/cron/meta` (con `CRON_SECRET`), el cron diario de respaldo, el `ignoreCommand` de los tres proyectos y los `tsconfig` autocontenidos. Todo se simuló localmente (tests con fetch falso, copia aislada con `tsc`, repo temporal para el `git diff`); el único build real fue el que falló y ya se corrigió.
- **GitHub:** `workflow_dispatch` desde el proxy y desde el admin con token fine-grained; el login OAuth del admin; la tabla de `GITHUB_STEP_SUMMARY`; el descubrimiento de colas contra datos reales de Match-v5 (los `gameMode` `KIWI`/`CHERRY`/`URF` están asumidos; el de Jade y los de las colas nuevas se desconocen).
- **Upstash:** todo el panel de admin (métricas, feedback, auditoría, controles), el registro `cron:meta:last` y los endpoints `/api/metrics` y `/api/feedback` con Redis real (solo se probaron con Redis en memoria).
- **Cliente de LoL:** `queues:list` (lo corriste y sus conclusiones ya están aplicadas); **sin probar** el modo de ventana del onboarding (`/lol-game-settings/v1/game-settings` → `General.WindowMode` 0/1/2), los avisos con voz real en una pelea real, y las coordenadas de jungla.
- **App de escritorio:** actualización automática 0.8.1 → 0.9.0, ícono nuevo y el onboarding dentro de la ventana de Tauri (solo se probó en el navegador del simulador).
- **Riot en vivo:** aumentos de Arena/Caos por la Live API (no confirmado) y «ganar = top 4» en Arena (supuesto).

## 3. Bugs y deudas técnicas conocidas

- **Pulido estilo U.GG (decisiones 268–269):** sigue sin dato: filtro de **región** (se guarda desde la 0.11.0, los agregados publicados no se separan por región), «puesto» por rango real, y el orden de subida real depende de que las próximas corridas de la meta traigan timelines (hasta entonces se ve el derivado, rotulado). Las capturas de U.GG no se descargan: ver `docs/redesign-shots/ugg/comparacion/README.md`.
- **Auditoría de builds (v0.10.1):** piso por paso, 2 parches y botas por timeline. Comparación real con MetaSRC: 71 % antes y después (datos publicados por el colector viejo). Pendiente confirmar botas de Jinx/Kai'Sa en la corrida `48441175431`. Falta la comparación real con U.GG/MetaSRC (bloqueados por Cloudflare): ver `docs/AUDITORIA-BUILDS.md`. Las botas de tiradores se corrigen recién con partidas nuevas.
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
