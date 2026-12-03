# Nahizu Sensei — Backlog v4 (pulido de producto)

Pegar **por partes**: Parte 1 → probar → Parte 2 → probar → Parte 3.
Reglas para todos: leé `docs/PLAN.md` y `docs/DECISIONS.md` antes, reutilizá lo existente, solo información visible en el juego (reglas de Riot), nunca mandar inputs al juego, escenario en el simulador `/dev` + tests, typecheck/lint/tests en verde, commit y push, decisiones documentadas, y actualizá el plan de pruebas.

---

## Checklist: lo que ya está pedido y no hay que olvidar

- [ ] Modos (ARAM, ARAM Caos, URF, Arena) con 0 partidas: recolección, publicación y conteos por modo.
- [ ] Imágenes rotas (runas, fragmentos, aumentos, etc.) con componente de imagen con fallback y test de URLs.
- [ ] HUD en partida sin scroll a 1920×1080 (y modo compacto a 1366×768 / 1280×720), con test en CI.
- [ ] Capturas de la web sin rastros del simulador + `riot.txt` + `docs/RIOT-PRODUCTION-KEY.md` campo por campo (listo para cuando se abra al público).
- [ ] v0.8.0 publicada y probada (auto-update sin error de `node.exe`, ícono NS nuevo).
- [ ] Schedule del cron de la meta: confirmar la corrida por `schedule`; si no dispara, disparo externo (Vercel Cron en el proxy → `workflow_dispatch`).
- [ ] Resumen de cada corrida de la meta en `GITHUB_STEP_SUMMARY` y "Meta: parche X · N partidas · actualizada hace Y" en Acerca de.
- [ ] Panel de admin (`apps/admin`).

---

# Parte 1 — que la entiendan y la sigan usando

## v4-1 — Onboarding guiado

```
Backlog v4-1: onboarding de primera vez.

- Se muestra al primer arranque (después del código de invitación) y desde Configuración → "Ver la introducción".
- Paso 1, demo de 60 s: reproducción automática del simulador mostrando champ select (Importar todo), minuto 0, vuelta a base y fin de partida, con 1 línea de texto por pantalla. Saltable.
- Paso 2, checklist de setup con detección automática donde se pueda:
  - LoL en modo sin bordes (detectarlo si el cliente lo expone; si no, explicar cómo).
  - Dónde ver la app: segundo monitor, ventana al costado o celular (QR).
  - Tecla de Flash (D/F) y auto-importar.
  - Preset del HUD (Simple o Completo, ver v4-2).
  - Avisos por voz sí/no.
- Paso 3: "Listo, entrá a una partida". Tips contextuales la primera vez que aparece cada pantalla (1 burbuja, se cierra con un click, no vuelve).
- Todo en es_MX, corto, sin jerga técnica. Test del flujo completo con Playwright.
```

## v4-2 — HUD personalizable con presets

```
Backlog v4-2: HUD personalizable.

- Presets: "Simple" (próximo ítem + Comprá ahora + habilidad a subir + timers de objetivos) por defecto para usuarios nuevos, y "Completo" (todo). Más "Personalizado".
- En Personalizado: activar/desactivar cada widget (ventana de poder, picos, enemigos, eventos, scouting, dúo, visión, timers de hechizos) y reordenarlos con drag and drop dentro de las zonas de prioridad definidas para el HUD sin scroll.
- Configuración separada por etapa (champ select, partida, fin) y por modo (Grieta, ARAM, Arena).
- Se guarda local y viaja con las actualizaciones. Botón "Restablecer".
- Ningún preset puede romper la regla de 1920×1080 sin scroll: test en CI con cada preset.
```

## v4-3 — Presupuesto de avisos (menos ruido)

```
Backlog v4-3: presupuesto de avisos.

- Un único orquestador para todos los avisos (toasts, voz, sonidos, banners): habilidad, compra, objetivos, timers de hechizos, ventanas y picos de poder, visión, IA.
- Prioridades (crítico > importante > info) y presupuesto: como máximo 1 aviso visible a la vez y 1 de voz cada N segundos (configurable, por defecto 8 s); los de baja prioridad se agrupan o se descartan si quedaron viejos.
- Modo "pelea": si detecto una pelea (varias muertes o daño en pocos segundos, por eventos de la Live API), pausar todo menos lo crítico hasta que termine.
- Configuración por tipo de aviso: visual, voz, ambos o apagado.
- Tests del orquestador con escenarios de mucho tráfico en el simulador.
```

---

# Parte 2 — calidad, confianza y alcance

## v4-4 — Modo streamer

```
Backlog v4-4: modo streamer.

- Switch en la barra superior y en Configuración. Oculta o reemplaza por "Jugador 1…10": Riot IDs, nombres de rivales y aliados, scouting personal (rango y etiquetas se pueden mostrar sin nombre), y mi propio Riot ID en perfil y tarjeta para compartir.
- Opción de ocultar también el código de invitación y cualquier dato de cuenta en Configuración.
- Detectar automáticamente OBS/Streamlabs abiertos y sugerir activarlo.
```

## v4-5 — Inglés y portugués

```
Backlog v4-5: i18n es / en / pt-BR.

- Extraer todos los textos de app, web, avisos por voz y mensajes del proxy a archivos de traducción. Español (es-419) como base.
- Nombres de ítems, runas, campeones y habilidades desde Data Dragon en el locale elegido (es_MX, en_US, pt_BR).
- Idioma automático según el sistema/cliente de LoL, con selector en Configuración y en la web.
- Prompts de la IA en el idioma elegido; la voz con una voz del idioma.
- Test que falle si hay textos sin traducir. Revisá plurales y formatos de número/fecha por idioma.
```

## v4-6 — Presupuesto de rendimiento

```
Backlog v4-6: rendimiento.

- Medir y fijar límites: RAM total de la app (webview + sidecar) < 150 MB en partida, CPU promedio < 2% en partida, arranque < 3 s, sin impacto medible en los FPS del juego.
- Benchmark en CI (Windows) con el simulador a velocidad real durante 10 min de partida: falla si supera los límites.
- Optimizar lo que haga falta: polling, re-renders, imágenes, animaciones, tamaño de la base local, pausa total de trabajo en segundo plano mientras se juega si no es necesario.
- Pantalla oculta "Diagnóstico" en Configuración con RAM, CPU y latencias.
```

## v4-7 — Explicabilidad y "no me sirvió"

```
Backlog v4-7: por qué y feedback por recomendación.

- Cada recomendación (ítem, runa, hechizo, habilidad, pick/ban, aviso) muestra un "¿Por qué?" de una línea al pasar el mouse o tocar, con el dato que la respalda (meta n, composición, amenaza).
- Botones 👍 / "No me sirvió" (con motivos rápidos: "no tiene sentido", "llegó tarde", "ya lo tenía", "otro") que se mandan anónimos al proxy con el contexto mínimo, y aparecen en el panel de admin agrupados por tipo.
- Usarlo para detectar recomendaciones malas recurrentes (alerta en el admin).
```

## v4-8 — Confianza y control de datos

```
Backlog v4-8: confianza.

- En la app (Configuración → Privacidad) y en la web: "Qué datos usamos" en lenguaje simple, con un esquema de qué queda en la PC y qué pasa por el proxy.
- Botón "Borrar todos mis datos": borra la base local, la caché y la sesión, y pide al proxy borrar lo asociado al código/instalación (endpoint nuevo). Con confirmación.
- Métricas y feedback anónimos opcionales (opt-out claro). Actualizá la política de privacidad.
```

## v4-9 — Atajos de teclado

```
Backlog v4-9: atajos.

- Atajos para lo común: Importar todo, Recalcular, plegar/desplegar paneles, cambiar de preset del HUD, modo streamer, silenciar avisos, abrir la tarjeta para compartir.
- Configurables, con chequeo de conflictos y una hoja de atajos (tecla ?).
- Globales (funcionan con el juego en foco) solo los que el usuario active, vía Tauri; nunca mandan nada al juego.
```

---

# Parte 3 — crecer

## v4-10 — Versión para Mac

```
Backlog v4-10: macOS.

- Build de Tauri para macOS (Apple Silicon e Intel) en GitHub Actions; publicar el .dmg en el repo de releases con auto-update.
- LCU en Mac (lockfile en /Applications/League of Legends.app/... y argumentos del proceso), Live API igual.
- Sidecar de Node para Mac. Sin firma de Apple (documentar cómo abrirla la primera vez) o dejar preparado para notarizar si después pago la cuenta de desarrollador.
- Probar en el CI de macOS con el simulador. Actualizar la web con el botón de descarga para Mac.
```

## v4-11 — Modo "aprender un campeón"

```
Backlog v4-11: aprender un campeón.

- Pantalla por campeón (desde el explorador o el perfil): combos clave (secuencia de habilidades), picos de poder, los 5 matchups más difíciles con cómo jugarlos, errores típicos, y su build/runas.
- Contenido generado por la IA solo a partir de datos (Data Dragon + meta + mis partidas), revisable y cacheado por parche; nada inventado.
- Mi progreso en ese campeón: partidas, winrate, CS/min, muertes tempranas y mejoras, contra el promedio de mi elo con ese campeón.
- Objetivo semanal opcional ligado al campeón.
```

## v4-12 — Bot de Discord

```
Backlog v4-12: bot de Discord para mi servidor.

- Bot en el proxy (Vercel) con interacciones de Discord (slash commands, sin servidor siempre prendido).
- /perfil <riotid> (rango, últimas partidas), /build <campeón> [rol] (core, runas, botas desde la meta), /meta (cobertura y parche), /codigo (pedir código: crea un ticket en el admin, no lo entrega automático).
- Avisos automáticos en un canal: nueva versión de la app (con novedades) y nuevo parche con la meta lista.
- Respeta las cuotas de Riot del proxy. Documentá cómo crear la app en el Developer Portal de Discord y las variables.
```

## v4-13 — Ranking entre amigos

```
Backlog v4-13: ranking entre amigos.

- Entre los usuarios de la app que lo activen (opt-in), por código de invitación: tabla semanal de LP ganados, partidas, mejor KDA, más mejora en CS/min y objetivos semanales cumplidos.
- Visible en el lobby (widget) y en el bot de Discord (/ranking).
- Datos mínimos en el proxy, borrables (v4-8). Modo streamer respeta los nombres.
```
