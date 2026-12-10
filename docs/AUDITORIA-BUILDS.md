# Auditoría de builds (15 campeones)

Fecha: 2026-12-09 · Datos: `meta-seed` publicado (parche **16.23**, perfil Estándar = Esmeralda+) · Código auditado: pipeline `apps/server/src/meta/*`.

## 0. Lo que NO se pudo hacer (leer primero)

- **No hay comparación contra MetaSRC ni U.GG.** Los dos sitios respondieron con el desafío anti-bots de Cloudflare («Just a moment…», HTTP 403) a pedidos automáticos. No lo esquivé (sería evadir una protección) y, como pediste, nada de esto se scrapea desde la app ni desde el proxy. Los dos hosts quedaron en la lista de permitidos del entorno de trabajo (solo ese entorno de desarrollo; la app no los usa).
- Por lo tanto **no puedo dar un «% de coincidencia con MetaSRC/U.GG» real, ni antes ni después**. Inventarlo sería falso. Para completarlo hace falta que pegues a mano (o me pases en un JSON) las runas, hechizos, inicial, core y botas de esos sitios para los 15 campeones; el comparador local ya está armado (queda fuera del repo).
- Lo que sí medí es **coherencia interna**: cuánto del core que recomendamos coincide con la combinación **más jugada** de nuestra propia meta (proxy, no es MetaSRC). Antes: **44/45** pasos (97,8 %). Después: **43/45** (95,6 %): el único paso que cambió es el 3.º de Lux, que se retiró porque tenía 24 partidas (<30) y ya no se recomienda.

## 0b. Comparación real con MetaSRC (6 campeones, parche 26.24 = nuestro 16.24)

Riot nombra el parche «26.24» en su calendario; Data Dragon y `gameVersion` de las partidas dicen **16.24**. Es el mismo parche. Referencia: MetaSRC, todos los rangos, pasada por el usuario. Nuestra meta: Estándar (Esmeralda+), parche publicado 16.24 (28.070 partidas, 1 día de datos; Jinx 212, Lux 87, Ezreal 499, Nautilus 470, Garen 130, Caitlyn 229). Los otros 9 campeones quedan afuera: U.GG y MetaSRC siguen bloqueando clientes automáticos (Cloudflare).

Método: se importan los archivos publicados 16.24 y 16.23 y se corre la ruta real de la app (`resolvePatch`, `topRunePages`, `startMode`, `coreSlots`, botas) con el código de la v0.10.0 («antes») y con el actual («después»). Puntaje por categoría: runas = 50 % runa clave + 50 % estilo secundario; hechizos = mitad por cada coincidente; inicial = ítems en común / mayor de las dos listas; core = ítems de la referencia que recomendamos (sin botas, sin orden); botas = igual o no.

| Categoría       | Antes    | Después  |
| --------------- | -------- | -------- |
| Runas           | 100 %    | 100 %    |
| Hechizos        | 75 %     | 75 %     |
| Ítems iniciales | 72 %     | 72 %     |
| Core            | 72 %     | 72 %     |
| Botas           | 33 %     | 33 %     |
| **Promedio**    | **71 %** | **71 %** |

**El «después» no mejora el «antes» sobre los datos publicados**: los 6 campeones ya tenían ≥ 30 partidas en 16.24 (no se activa la unión de parches) y los agregados publicados los generó el colector viejo (botas vacías, pisos viejos). Los arreglos rinden con las partidas nuevas que entren.

Diferencias por campeón (ours vs MetaSRC):

- **Jinx**: hechizos Agotar+Salto (3,4) vs Salto+Barrera; core abre con Hexóptica C44 (MetaSRC: Runaan → IE); botas sin dato (bug de botas de tiradores).
- **Lux**: inicial sin Mapamundi (solo 2 pociones); core Eco de Luden → Descarga Tormentosa vs Eco de Luden → Espina Dimensional de Zaz'Zak; hechizos Salto+Curar vs Salto+Ignición. Runas y botas coinciden.
- **Ezreal**: botas sin dato; inicial con 2 pociones vs 1. Runas, hechizos y core coinciden.
- **Nautilus**: hechizos Salto+Curar vs Salto+Ignición; inicial sin Mapamundi; core Relicario → Promesa del Caballero vs Relicario → Oposición Celestial → Cota de Espinas; botas Mercurio vs Punteras de Acero. Runas coinciden.
- **Garen**: coincide en todo (runas, hechizos, inicial, core, botas).
- **Caitlyn**: core abre con Hexóptica C44 (MetaSRC: Coleccionista → IE); inicial con 2 pociones vs 1; botas sin dato.

Causas:

1. **Botas de tiradores** (3 de 6 campeones): bug de extracción, corregido para partidas nuevas.
2. **Mezcla de elos**: nosotros Esmeralda+, ellos todos los rangos. Explica con probabilidad los hechizos (Agotar y Curar son más comunes arriba) y algunos cores; no es un error de pipeline.
3. **Ítem de apoyo (Mapamundi)**: nuestro inicial de Lux y Nautilus nunca lo incluye (87 y 470 partidas sin él). No se pudo confirmar la causa (probable: Riot no emite una compra en el timeline para ese ítem) y no se cambió nada para no inventar datos.
4. **Muestra chica**: con 1 día de parche, los cores de 3.er paso aún son frágiles (Nautilus, Lux no llegan a 3 ítems).
5. Pociones 1 vs 2: la referencia reporta el inicial más común por rol; nosotros la moda exacta del conjunto.

## 1. Datos de nuestra meta (parche 16.23 del seed, antes de los arreglos) (después de los arreglos)

| Campeón (rol)      | n    | Core (n por paso)                                                                                    | Botas (n)                           | Inicial más jugado (n)                                                              | Rol real                    |
| ------------------ | ---- | ---------------------------------------------------------------------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------------- | --------------------------- |
| Yone (MIDDLE)      | 3155 | Arcoescudo Inmortal (1975) → Filo del Infinito (1469) → Danza de la Muerte (654)                     | Grebas del Berserker (3072)         | Arco de Doran + Poción de Vida + Poción de Vida (2216)                              | MID 3155, TOP 2644, BOT 270 |
| Jinx (BOTTOM)      | 2239 | Hexóptica C44 (1425) → Huracán de Runaan (978) → Filo del Infinito (521)                             | Grebas del Berserker (5)            | Arco de Doran + Poción de Vida + Poción de Vida (2056)                              | BOT 2239, MID 40, TOP 5     |
| Lee Sin (JUNGLE)   | 6216 | Eclipse (4381) → Cuchilla Oscura (3079) → Danza de la Muerte (1416)                                  | Punteras de Acero Revestidas (2323) | Retoño de Pisamusgo + Poción de Vida (487)                                          | JUN 6218, TOP 85, UTI 66    |
| Ahri (MIDDLE)      | 3619 | Maldad (2116) → Maldición del Liche (832) → Reloj de Arena de Zhonya (176)                           | Botas del Hechicero (1357)          | Sortija de Doran + Poción de Vida + Poción de Vida (3585)                           | MID 3619, TOP 199, BOT 45   |
| Thresh (UTILITY)   | 3933 | Relicario de los Solari de Hierro (2888) → Promesa del Caballero (1280) → Convergencia de Zeke (133) | Botas de Rapidez (2523)             | Poción de Vida + Poción de Vida (3891)                                              | UTI 3935, MID 4, TOP 2      |
| Kai'Sa (BOTTOM)    | 7107 | Matakrakens (5851) → Espadafuria de Guinsoo (5312) → Terminus (2560)                                 | Grebas del Berserker (7)            | Arco de Doran + Poción de Vida + Poción de Vida (6315)                              | BOT 7109, MID 81, TOP 60    |
| Darius (TOP)       | 2017 | Espada Fantasma de Youmuu (1030) → Placa del Hombre Muerto (533) → Danza de la Muerte (140)          | Punteras de Acero Revestidas (1189) | Espada de Doran + Poción de Vida (1339)                                             | TOP 2018, JUN 351, MID 33   |
| Lux (UTILITY)      | 1093 | Eco de Luden (584) → Descarga Tormentosa (176)                                                       | Botas del Hechicero (613)           | Poción de Vida + Poción de Vida (1061)                                              | UTI 1093, MID 738, BOT 419  |
| Ezreal (BOTTOM)    | 7481 | Fuerza de la Trinidad (6662) → Manamune (5974) → Lanza de Shojin (1986)                              | Botas Jonias de la Lucidez (2)      | Arco de Doran + Poción de Vida + Poción de Vida (5789)                              | BOT 7481, MID 1667, UTI 190 |
| Yasuo (MIDDLE)     | 2319 | Arcoescudo Inmortal (1570) → Filo del Infinito (966) → Danza de la Muerte (408)                      | Botas de Rapidez (28)               | Arco de Doran + Poción de Vida + Poción de Vida (1933)                              | MID 2320, TOP 882, BOT 834  |
| Viego (JUNGLE)     | 2122 | Matakrakens (1457) → El Coleccionista (1133) → Arcoescudo Inmortal (523)                             | Botas de Mercurio (613)             | Retoño de Pisamusgo (357)                                                           | JUN 2122, MID 91, TOP 66    |
| Nautilus (UTILITY) | 5775 | Relicario de los Solari de Hierro (4117) → Promesa del Caballero (2052)                              | Botas de Rapidez (736)              | Poción de Vida + Poción de Vida (5693)                                              | UTI 5775, JUN 21, TOP 14    |
| Garen (TOP)        | 1340 | Rompeavances (1238) → Bailarín Espectral (387) → Recordatorio Mortal (113)                           | Botas de Rapidez (286)              | Espada de Doran + Poción de Vida (483)                                              | TOP 1340, MID 219, BOT 8    |
| Caitlyn (BOTTOM)   | 2477 | Hexóptica C44 (1356) → Filo del Infinito (1112) → Recuerdos de Lord Dominik (399)                    | Grebas del Berserker (5)            | Espada Larga + Arco de Doran + Poción de Vida + Poción de Vida + Poción de Vida (7) | BOT 2477, MID 21, TOP 14    |
| Sylas (MIDDLE)     | 2432 | Cinturón Cohete Hextech (1965) → Agrietador (825) → Reloj de Arena de Zhonya (304)                   | Botas del Hechicero (989)           | El Sello de la Oscuridad + Poción Reutilizable (19)                                 | MID 2437, JUN 2315, UTI 502 |

(Elo Estándar, parche 16.23, sólo `teamPosition` real. «Rol real» = partidas del campeón por rol; cada rol se agrega aparte.)

## 2. Diferencias y causa en nuestro pipeline

| #   | Etapa                  | Hallazgo                                                                                                                                                               | Causa                                                                                                                                                                      | Estado                                                                                                                                                                                                                                          |
| --- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | n de partidas / core   | Pasos 3.º–6.º del core con n chico (Lux 24, Thresh 133 sobre 3933, Nautilus sin 3.º). El piso por paso era 3 partidas (+10 %).                                         | `computeCoreSteps` usaba `minGames = 3`.                                                                                                                                   | **Corregido**: piso por paso = muestra mínima (30). Un paso sin 30 partidas no se recomienda.                                                                                                                                                   |
| 2   | Parche                 | Si el parche actual no tenía muestra se saltaba a **cualquier** parche anterior con muestra.                                                                           | `resolvePatch` buscaba hacia atrás sin límite.                                                                                                                             | **Corregido**: se usa el actual; si falta muestra, los **2 últimos** parches con datos sumados (aviso «sumo el X y el Y»); si tampoco alcanza, no hay recomendación (nunca más atrás).                                                          |
| 3   | Rol                    | Sylas: MID 2437 / JUN 2315 / UTI 502; Yone: MID 3155 / TOP 2644.                                                                                                       | Sin problema: cada partida se guarda con `teamPosition` y se agrega por rol.                                                                                               | Verificado, sin cambios.                                                                                                                                                                                                                        |
| 4   | Componentes en el core | Revisé 885.032 compras iniciales de legendarios (107 ítems distintos): sólo 1,02 % «sospechosos» (Mejai 0,85 %, Tiara Susurrante 0,17 %), ambos legendarios legítimos. | El core sólo cuenta `kind === 'legendary'` (sin `into` y ≥ 1300 de oro).                                                                                                   | Sin fuga. Se agregó test de regresión.                                                                                                                                                                                                          |
| 5   | Elos                   | Estándar y High elo son perfiles separados; no se mezclan dentro de un perfil.                                                                                         | —                                                                                                                                                                          | Verificado.                                                                                                                                                                                                                                     |
| 6   | Orden de compra        | El core se arma paso a paso según el orden real de compra (greedy por paso), no por conjunto.                                                                          | —                                                                                                                                                                          | Verificado; los tests de `core-audit` lo cubren.                                                                                                                                                                                                |
| 7   | **Botas**              | **Casi 100 % de las partidas de TIRADOR tienen botas = 0** (Jinx 5/2239, Kai'Sa 7/7107, Ezreal 2/7481, Caitlyn 5/2477) contra 3 % en MID.                              | Las botas se leían sólo del inventario final (`item0–5`); en TIRADOR llegan vacías/vendidas o el dato no pasa. Causa exacta sin confirmar (no se guardan partidas crudas). | **Corregido para recolecciones nuevas**: respaldo desde el timeline (botas nivel 2+ compradas). Los datos ya guardados **no** se pueden recalcular: hasta la próxima corrida del colector las botas de tiradores siguen siendo poco confiables. |
| 8   | Listas del explorador  | Caitlyn mostraba como inicial un set de 7 partidas (el más jugado tiene 2127); Sylas uno de 19.                                                                        | `stats()` ordena por cota de Wilson y el explorador no filtraba por muestra mínima.                                                                                        | **Corregido**: el detalle del explorador usa sólo opciones fiables (≥ 30). La recomendación en vivo ya usaba `onlyReliable` y la moda del inicial.                                                                                              |

## 3. Cambios de código

- `meta/store.ts`: `alsoPatch` (consultas con `patch IN (?, ?)`), `resolvePatch` nuevo, piso por paso = `minSample`.
- `meta/provider.ts`, `pregame/builder.ts`, `packages/shared` (`MetaInfo.alsoPatch`): propagan el parche sumado.
- `meta/extract.ts`: botas desde el timeline como respaldo.
- `explorer/service.ts`: listas del detalle sólo con muestra fiable.
- Tests: `meta-store`, `meta-provider`, `meta-core`, `core-audit`, `meta-extract` (nuevos: unión de 2 parches, nunca más de 2, botas por timeline, core sin componentes).

## 4. Qué sigue

1. Que corra el colector (botas de tiradores y piso nuevo se ven recién con datos nuevos); confirmar que Jinx y Kai'Sa ya traen botas.
2. Investigar el ítem de apoyo (Mapamundi) con una partida cruda.
3. Repetir esta comparación con más campeones cuando haya referencias.
