# Auditoría UX — checklist por pantalla

Se mide con `node scripts/ux-audit.cjs antes|despues` (necesita `pnpm dev:mock`): capturas de 10 pantallas × 4 tamaños (1280×720, 1920×1080, 2560×1440, 390×844) en `docs/ux-audit/<fase>/`, más chequeos automáticos de consola, scroll horizontal, área de click (32 px; 44 px en celular), `cursor`, nombre accesible, foco visible y recorrido con teclado. El informe de cada corrida está en `docs/ux-audit/<fase>/REPORT.md`.

## Resultado

| Chequeo                                          | Antes                                      | Después                                                                                    |
| ------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Errores de consola                               | 0                                          | 0                                                                                          |
| Scroll horizontal (10 pantallas × 4 tamaños)     | 0                                          | 0                                                                                          |
| Controles sin `cursor: pointer`                  | en todas las pantallas (todos los botones) | 0                                                                                          |
| Controles por debajo de 32 px (44 px en celular) | 7–40 por pantalla                          | 0 (queda el slider de `/dev` y los checkbox de 18 px, cuyo `label` completo es clickeable) |
| Foco visible con Tab                             | 5 paradas sin anillo                       | 0 (las que quedan son el portal del overlay de Next en desarrollo)                         |
| Esc cierra los diálogos                          | sí                                         | sí, y el foco vuelve al botón que lo abrió                                                 |

## Hallazgos y arreglos

### Global (`globals.css`, `components/ui/*`)

- [x] `cursor: pointer` en todo lo clickeable (botones, filas de partidas, summary, selects, checkboxes y sus labels, links); `not-allowed` en deshabilitados; flecha en chips/íconos con tooltip que no son clickeables.
- [x] Hover / active / `focus-visible` / disabled iguales en toda la app (anillo dorado de 2 px solo con teclado, `active` baja 1 px, `disabled` al 55 %).
- [x] Área de click mínima 32 px en escritorio y 44 px en celular o pantalla táctil.
- [x] Tooltips con demora de 350 ms (`TooltipLayer`): cualquier `title`/`data-tip` (íconos ⚙ ⓘ 🔊, puntitos de conexión, chips Tanque/Asesino/OTP…), con mouse o teclado; Esc, click o scroll lo ocultan. Además, todo texto cortado con «…» muestra el texto completo.
- [x] Animaciones de 150–250 ms; con `prefers-reduced-motion` no hay animaciones ni transiciones.
- [x] Placeholders y textos grises con contraste AA (se quitaron las opacidades `/60`; `dim` #8e9ab2 sobre #090c12 da ~7:1).
- [x] Avisos (`Toast`): éxito/error con `role=status|alert`, se cierran solos (4 s; 8 s los errores) o con ✕.
- [x] Esqueletos (`.skeleton`) y spinner (`.spinner`) como clases comunes.

### Bienvenida / actualización obligatoria

- [x] Placeholder con contraste AA; errores en español con qué hacer (`friendlyError`).

### Lobby / perfil

- [x] Filas de partidas con manita y foco visible; botones de paginación a 44 px en celular.
- [x] Error de carga: «No pude hablar con la app local…» con botón **Reintentar** (antes solo texto).
- [x] Singular/plural, separador de miles y «hace N h» ya estaban (`plural`, `num`, `ago`).

### Champ select

- [x] **Importar todo / Importar** (runas, hechizos, item set): spinner «Importando…», se deshabilitan mientras tanto y aviso con el resultado; si el cliente no responde en 10 s, aviso claro.
- [x] Selector de Destello y botones del perfil de meta (20 px de alto) pasan a 32 px.

### En partida / práctica / ARAM

- [x] **Recalcular**: «Recalculando…» con spinner y aviso al terminar.
- [x] Aviso de modo en la tarjeta de meta («Build de la Grieta (no hay datos de este modo)», Arena, práctica).

### Configuración

- [x] **Buscar ahora**: spinner + aviso con el resultado (éxito o «No pude buscar la meta. Revisá tu conexión…»).
- [x] **Guardar**: «Guardando…» + aviso; errores «No se guardó: … Revisá lo que escribiste y probá de nuevo.»
- [x] Acciones destructivas con confirmación en dos pasos (`ConfirmButton`): **Cerrar sesión** y **Quitar** una key. Nada más pide confirmación.
- [x] Mensajes técnicos («error 500», «server») reemplazados por texto en español.

### Acerca de y diálogos

- [x] Tab queda atrapado dentro del diálogo, Esc cierra y el foco vuelve al botón que lo abrió; paddings más chicos en celular.

### `/dev`

- [x] Cursor y áreas de click por el CSS global (herramienta interna).

## Pendiente / fuera de alcance

- Los puntitos de conexión no entran en el orden de Tab (el estado va en el tooltip por mouse y en el `aria-label`).
- Tarjeta «Copiar» del chat (timers por voz) no existe todavía: se hará con esa feature.
