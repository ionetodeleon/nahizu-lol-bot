# Prompts del Backlog v2 — Nahizu Sensei

Un prompt por feature, para pegar de a uno en Claude Code **después de terminar las fases 1–9**. Todos asumen el repo `nahizu-lol-bot` tal como queda al final de la fase 9.

Orden sugerido: 3 → 5 → 1 → 2 → 4 → 6 → 7 → 9 → 8 → 10.

---

## Prompt 1 — Build personal con mis partidas

```
Feature del Backlog v2: build personal con mis partidas.

Antes de tocar código leé docs/PLAN.md, docs/DECISIONS.md y el módulo de Meta data, y reutilizá su cliente de Riot, la cola de rate limiting, el schema SQLite y el ranking por límite inferior de Wilson.

Objetivo: además del meta de alto elo, mostrar cómo me va a MÍ con cada runa e ítem por campeón, y usarlo para personalizar las recomendaciones.

- Recolector `pnpm me:collect` (y automático en segundo plano al terminar cada partida): mis partidas ranked solo/duo y flex vía match-v5 usando mi PUUID (de la LCU), incremental, sin duplicados, hasta N partidas configurable (default 200).
- Agregación por campeón + rol (todos los parches, con más peso a los recientes): winrate y partidas por runa clave, página completa, hechizos, primer legendario, botas y build de 3 ítems.
- En champ select y en partida: badge "Para vos" cuando una opción supera claramente a la del meta (diferencia mínima configurable, default 5 puntos, y muestra mínima 10 partidas). Ejemplo: "A vos con Yone te va 8% mejor con Ritmo Letal (23 partidas)".
- El motor combina meta + personal: el personal solo desempata o sugiere alternativas, nunca pisa al meta con muestras chicas. Documentá la fórmula en DECISIONS.md.
- Pantalla "Mis estadísticas" por campeón: tabla compacta de runas e ítems con WR, partidas y diferencia contra el meta.
- Tests: agregación, umbrales de muestra, combinación meta + personal.
- Typecheck, lint y tests en verde. Commit y push.
```

---

## Prompt 2 — Ventanas de poder

```
Feature del Backlog v2: ventanas de poder contra el rival de línea.

Leé docs/PLAN.md, docs/DECISIONS.md, el motor determinístico (ThreatProfile) y el módulo de Meta data antes de empezar.

Objetivo: decirme en partida si este es buen momento para pelear contra mi rival de línea, con datos y no con opiniones de la IA.

- Detectar el rival de línea (por posición asignada en la Live API o la LCU; si no hay, por rol inferido).
- Modelo de poder simple y explicable por jugador: nivel (con saltos en 6/11/16), cantidad y valor en oro de ítems completados, diferencia de oro estimada por ítems, y picos conocidos por campeón (tabla editable en JSON: por ejemplo "nivel 6", "primer ítem completo", "2 ítems").
- Con el Meta data: curva de winrate por diferencia de nivel e ítems en el matchup si hay muestra; si no, solo el modelo.
- Salida: estado "Tradeá" (verde) / "Parejo" (neutro) / "Jugá seguro" (rojo), con una línea de motivo ("Syndra completa Zhonya en ~300 de oro") y el próximo pico propio y del rival ("Tu pico: 3er ítem ≈ min 22").
- Tarjeta "Ventana de poder" en la UI en partida, con animación sutil al cambiar de estado. Sin spam: histéresis para no oscilar.
- Solo información visible en el juego (ítems, niveles, KDA). Nada de oro exacto del rival si no es deducible de sus ítems.
- Tests con fixtures del modo mock. Typecheck, lint y tests en verde. Commit y push.
```

---

## Prompt 3 — Optimizador de compra al volver a base

```
Feature del Backlog v2: optimizador de compra al volver a base.

Leé docs/PLAN.md, docs/DECISIONS.md y el motor determinístico (cálculo de componentes con oro) antes de empezar.

Objetivo: cuando vuelvo a base, decirme exactamente qué comprar con el oro que tengo para avanzar al ítem objetivo, y cuánto me sobra.

- Entrada: oro actual, inventario (incluye slots libres), ítem objetivo y resto de la build recomendada, árbol from/into de Data Dragon con descuentos por componentes que ya tengo.
- Optimización exacta (búsqueda acotada o DP sobre combinaciones de componentes, con 6 slots + trinket como límite): maximizar el progreso hacia el ítem objetivo; desempatar por las stats más útiles contra el ThreatProfile (por ejemplo, componente de RM primero contra AP pesado); después considerar Poción de vida / Guardián de control si sobra oro y hay slot.
- Respetar reglas de la tienda: ítems únicos, límite de slots, no recomendar vender salvo que falten slots (y ahí sugerir qué vender).
- Salida: "Comprá ahora: Capa de negatrón + Poción · sobran 15", con íconos. Se recalcula al detectar vuelta a base y cada vez que cambia el oro mientras estoy en base.
- Integrar en la tarjeta de "Próximo ítem" (bloque verde).
- Tests exhaustivos de casos borde: oro justo, sin slots, componente compartido entre dos ítems de la build, botas.
- Typecheck, lint y tests en verde. Commit y push.
```

---

## Prompt 4 — Ficha del matchup en champ select

```
Feature del Backlog v2: ficha del matchup en champ select.

Leé docs/PLAN.md, docs/DECISIONS.md, el módulo de Meta data y la capa LLM antes de empezar.

Objetivo: cuando ya se conoce el rival de línea en champ select, mostrar una ficha de 3–4 líneas útil para jugar la línea, basada en datos y no inventada.

- Datos duros: winrate del matchup y muestra (Meta data), habilidades del rival desde Data Dragon (nombre es_MX, cooldowns por rango, descripción), niveles de pico del rival (tabla editable de la feature de ventanas de poder si existe; si no, crearla).
- El LLM solo redacta y prioriza a partir de esos datos (le pasás las habilidades con sus cooldowns y los números del matchup); prohibido afirmar algo que no esté en el input. Validá con zod: máximo 4 bullets, cada uno de 120 caracteres como máximo.
- Contenido: habilidad clave del rival a esquivar y su cooldown al nivel 1, cuándo tradear (por ejemplo, "después de que tire la Q"), niveles en los que pega fuerte, y winrate del matchup con la muestra.
- Cache por campeón propio + rival + parche en SQLite para no llamar al LLM de nuevo.
- Mostrarla en la pantalla de champ select debajo de las runas, y también minimizada en partida durante los primeros 10 minutos.
- Sin key del LLM: mostrar solo los datos duros, sin redacción.
- Tests del armado del input y de la validación. Typecheck, lint y tests en verde. Commit y push.
```

---

## Prompt 5 — Celular como segundo monitor

```
Feature del Backlog v2: usar el celular como segundo monitor.

Leé docs/PLAN.md y docs/DECISIONS.md antes de empezar.

Objetivo: poder abrir la app desde el celular en la misma red Wi-Fi, para quien no tiene segundo monitor.

- Setting "Acceso desde la red local" (apagado por defecto). Al activarlo, server y web escuchan en la IP local (no solo 127.0.0.1) y se muestra un QR con la URL (por ejemplo http://192.168.1.20:3000) en la UI de escritorio.
- Seguridad: token aleatorio en la URL del QR (cookie después del primer acceso); sin token → 401. Las keys de Riot/LLM nunca salen del server. Las rutas que escriben en el cliente (importar runas, etc.) requieren el token.
- Detectar la IP correcta de la interfaz activa (ignorar adaptadores virtuales de VPN, WSL o Hyper-V) y permitir elegirla si hay varias.
- Avisar en el README que Windows Firewall va a pedir permiso la primera vez.
- UI responsive mobile-first para la vista en partida: próximo ítem arriba a todo ancho, el resto apilado; botones grandes; wake lock (Screen Wake Lock API) para que la pantalla no se apague, con fallback.
- La reconexión del WS tiene que bancarse que el celular se bloquee y vuelva.
- Probalo con el modo mock en viewport de celular (390×844). Typecheck, lint y tests en verde. Commit y push.
```

---

## Prompt 6 — Avisos por voz

```
Feature del Backlog v2: avisos por voz opcionales.

Leé docs/PLAN.md y docs/DECISIONS.md antes de empezar.

Objetivo: que la app me hable cuando pasa algo importante, para no tener que mirar el segundo monitor.

- Web Speech API (speechSynthesis) en el navegador, voz en español (preferí es-419/es-MX/es-US; dejá elegir la voz). Gratis, sin servicios externos.
- Eventos que hablan (cada uno se puede activar o desactivar en settings): cambio de próximo ítem ("Syndra compró Zhonya, cambiá a Fauces de Malmortius"), "ya te alcanza para X" al volver a base, cambio de ventana de poder si existe la feature.
- Anti-spam: cola de mensajes con prioridad, sin repetir el mismo aviso en 60 s, máximo un aviso cada 8 s, y descartar los viejos si se acumulan.
- Volumen y velocidad configurables, y botón de prueba.
- Apagado por defecto. Si el navegador bloquea el audio sin interacción, pedir un click para activarlo.
- Los textos hablados usan los nombres es_MX de Data Dragon, cortos y sin símbolos.
- Tests de la cola y del anti-spam. Typecheck, lint y tests en verde. Commit y push.
```

---

## Prompt 7 — Análisis post-partida

```
Feature del Backlog v2: análisis post-partida en 3 puntos.

Leé docs/PLAN.md, docs/DECISIONS.md, el módulo de Meta data y la capa LLM antes de empezar.

Objetivo: al terminar la partida, una pantalla corta con qué hice bien y qué mejorar.

- Al pasar a EndOfGame, juntar: mi timeline de compras (del diff de la Live API) contra las recomendaciones que se mostraron en ese momento; partida completa vía match-v5 + timeline (CS/min, oro, daño, visión, muertes con su minuto); benchmarks de mi elo y campeón desde el Meta data (si no hay de mi elo, del más cercano, aclarándolo).
- Métricas: CS/min a los 10 y al final contra el benchmark, diferencia de oro a los 15 contra el rival de línea, ítems que se desviaron de la recomendación y si eso coincidió con un mal momento, muertes antes del minuto 15.
- El LLM redacta exactamente 3 puntos accionables en español, solo a partir de esas métricas (prohibido inventar), validados con zod.
- **Modo aprendizaje ("Por qué"):** para cada ítem que compré, y para cada uno recomendado que no compré, una explicación corta y didáctica de por qué convenía en ese momento, armada con los motivos registrados del motor (ThreatProfile, scoring, meta) en el minuto de la compra. Ejemplo: "Min 14 · Fauces de Malmortius: el 62% del daño rival era mágico y Syndra te podía matar de golpe; Fauces te da RM y un escudo contra burst". La idea es que aprenda el criterio, no solo la build.
- **Qué hiciste bien / qué hiciste mal:** separar en dos listas cortas (2–3 cada una) con hechos medibles: compras a tiempo o tardías (oro acumulado sin gastar mucho tiempo), ítem correcto contra la composición o no, CS contra el benchmark, muertes con mucho oro encima, recompensas, picos de poder aprovechados o desperdiciados (si existe la feature de ventanas de poder). Cada punto cita el minuto.
- **Progreso entre partidas:** guardar los errores detectados por tipo y mostrar si mejoran ("Muertes con +1500 de oro sin gastar: 3 → 1 en las últimas 5 partidas"). En el lobby, recordar el error más repetido como foco de la próxima partida ("Foco: gastá el oro antes de pelear").
- Guardar cada análisis en SQLite e historial navegable ("Mis partidas").
- UI: resultado, 3 puntos, mini gráfico de CS y oro contra el benchmark, y "tu build contra la recomendada" con íconos.
- Sin key del LLM: mostrar solo las métricas.
- Tests con un match-v5 de ejemplo. Typecheck, lint y tests en verde. Commit y push.
```

---

## Prompt 8 — Anti-tilt

```
Feature del Backlog v2: anti-tilt.

Leé docs/PLAN.md y docs/DECISIONS.md antes de empezar.

Objetivo: avisarme cuando conviene cortar de jugar ranked.

- Fuente: mis partidas del día desde match-v5 (y la sesión actual de la LCU), con el resultado de cada una.
- Reglas configurables: 3 derrotas seguidas (default), o 4 derrotas de las últimas 5, o más de 3 h jugando seguido.
- Aviso en el lobby y en champ select, nunca en partida: tarjeta tranquila con el resumen del día ("Hoy: 2V 4D, −45 LP") y una sugerencia breve ("Ya van 3 seguidas. ¿Cortás 20 minutos?"). Sin tono moralista.
- Botón "Ignorar por hoy" y switch en settings para desactivarlo.
- Contador de LP del día si está disponible en la LCU (`/lol-ranked/v1/current-ranked-stats`).
- Tests de las reglas. Typecheck, lint y tests en verde. Commit y push.
```

---

## Prompt 9 — Modo dúo

```
Feature del Backlog v2: modo dúo.

Leé docs/PLAN.md, docs/DECISIONS.md y la feature de acceso por red local (si existe) antes de empezar.

Objetivo: ver en mi app lo que la app de mi amigo le recomienda a él, cuando jugamos juntos.

- Cada instancia puede publicar su estado resumido (campeón, próximo ítem, ventana de poder, runas) a un peer.
- Emparejamiento simple: código de 6 caracteres que genera uno y pega el otro. Sin server propio: usar WebRTC data channel con señalización copiando y pegando el código (o un relay mínimo opcional que se pueda deployar después en Vercel; dejalo detrás de una interfaz y documentalo, pero arrancá con la opción sin server).
- Solo se comparte el resumen, nunca keys ni datos de la API de Riot crudos. Se puede cortar en cualquier momento.
- UI: panel "Dúo" con la tarjeta compacta del amigo (campeón, próximo ítem, estado) y aviso si entra en "Jugá seguro".
- Detectar automáticamente si el amigo está en mi misma partida (por PUUID) y mostrarlo solo en ese caso.
- Tests del protocolo de mensajes (zod). Typecheck, lint y tests en verde. Commit y push.
```

---

## Prompt 10 — Timers de hechizos enemigos por voz (el último)

```
Feature del Backlog v2: timers de hechizos enemigos por voz.

Leé docs/PLAN.md, docs/DECISIONS.md y la capa LLM antes de empezar.

Reglas de Riot (no negociables): nada de trackear cooldowns de forma automática, nada de leer pantalla ni memoria del juego, nunca mandar inputs al juego, y solo información visible. El tracking es 100% manual, por mi voz o por hotkeys.

Flujo:
- Push-to-talk con hotkey global configurable (en navegador: tecla con la ventana enfocada; documentá que la hotkey global real llega con la migración a Tauri, y dejá la interfaz lista).
- Speech-to-text: Whisper en Groq (`whisper-large-v3-turbo`, misma `LLM_BASE_URL`/`LLM_API_KEY`, `language: es`) con fallback a Web Speech API es-419. Solo mi micrófono: nada de capturar audio del sistema ni de Discord.
- Parser (primero reglas + fuzzy matching; LLM solo si las reglas no alcanzan):
  - Campeón: nombres de los 5 enemigos de la partida actual (es_MX y en_US, con fuzzy matching para errores de transcripción) + apodos por rol ("jungla", "sup", "mid", "top", "adc").
  - Hechizo: flash/f, tp/teleport, ignite/encender, heal/curar, barrera, extenuación/exhaust, limpiar/cleanse, castigo/smite, fantasma/ghost.
  - Afirmación ("jhin gastó flash") → registra directo. Pregunta ("¿jhin gastó flash?", detectada por entonación o palabras como "¿", "gastó?", "tiene?") → queda PENDIENTE con el timestamp de la pregunta. Hotkey de confirmar (usa el timestamp original) y hotkey de descartar; si no, se descarta sola a los 15 s.
- Timer: minuto de la Live API al momento de hablar + cooldown base del hechizo (Data Dragon), ajustado por haste visible (Botas jonias de la lucidez en los ítems del enemigo). Dejá documentado lo que no se puede ver (por ejemplo, ciertas runas).
- UI: lista compacta por enemigo con sus hechizos y cuenta regresiva; los pendientes en gris con "pendiente"; click para corregir o borrar; texto copiable para el chat ("jhin no f 14:32").
- Aviso visual y por voz opcional (reusar la cola de avisos por voz si existe) cuando el hechizo vuelve.
- Opcional, solo si ya está la migración a Tauri: overlay chico (ventana transparente siempre encima, juego en modo sin bordes, sin inyección) que muestre los timers.
- Tests: parser (transcripciones con errores reales, apodos, preguntas contra afirmaciones), cálculo de cooldown con y sin botas, expiración de pendientes.
- Typecheck, lint y tests en verde. Commit y push.
```
