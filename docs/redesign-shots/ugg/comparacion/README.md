# Comparación nuestro vs U.GG

Las capturas de **nuestra** app salen del simulador (`node scripts/ugg-compare.cjs`, con `pnpm dev:mock` andando):
`nuestro-tierlist.png`, `nuestro-ficha.png` (Samira, Inferior) y `nuestro-perfil.png` (perfil con una partida expandida).

Las de **U.GG** no se descargan desde la app ni desde el repo (no se consulta ni se scrapea U.GG): guardalas acá como
`ugg-tierlist.png`, `ugg-ficha.png` y `ugg-perfil.png` y volvé a correr `node scripts/ugg-compare.cjs`: arma
`comparacion-<pantalla>.png` con U.GG a la izquierda y nosotros a la derecha.

## Qué se compara (modelo U.GG → nuestra pantalla)

| Pantalla  | Elemento de U.GG                                                                                | Nahizu Sensei                                                                                                                                    |
| --------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Tier list | Filtros arriba (rango, región, parche, rol), columnas #, campeón, tier, WR, pick, ban, partidas | ✅ `FilterBar`: Rango Esmeralda+/Master+, Parche vigente/anterior, Rol con íconos, búsqueda; región deshabilitada hasta tener muestra por región |
| Tier list | Un campeón por fila en su rol principal, con «+N roles»                                         | ✅                                                                                                                                               |
| Tier list | Vista tabla y grilla                                                                            | ✅                                                                                                                                               |
| Ficha     | Encabezado con retrato, rol, parche y habilidades con tooltip                                   | ✅                                                                                                                                               |
| Ficha     | Franja Tier / WR / Puesto / Pick / Ban / Partidas                                               | ✅ (Puesto = orden por tier y WR dentro del rol)                                                                                                 |
| Ficha     | Runas, hechizos, habilidades con prioridad, orden de subida nivel por nivel                     | ✅ camino más común real (de `SKILL_LEVEL_UP`) cuando hay muestra; si no, el derivado con su rótulo                                              |
| Ficha     | Ítems iniciales / core / 4.º-6.º en columnas con WR y n                                         | ✅                                                                                                                                               |
| Ficha     | Enfrentamientos                                                                                 | ✅                                                                                                                                               |
| Perfil    | Ícono de invocador con nivel, Riot ID, rango, botón Actualizar                                  | ✅ (ícono por `profileIconId`; Actualizar solo en el perfil propio)                                                                              |
| Perfil    | Pestañas Resumen / Campeones / Partida en vivo                                                  | ✅ (la partida en vivo usa el scouting que ya existe y solo es la tuya)                                                                          |
| Perfil    | Tarjetas Solo/Dúo y Flex, campeones, «Jugaste con»                                              | ✅                                                                                                                                               |
| Perfil    | Una fila por partida con los 10 jugadores en dos columnas                                       | ✅ retrato, nivel, KDA, ítems, daño y CS                                                                                                         |
| Perfil    | Rango con región y tabla por puesto                                                             | ❌ sin dato (la meta no separa por región/puesto)                                                                                                |
