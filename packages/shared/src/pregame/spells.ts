/** Id de Destello en la Live/LCU (`SummonerFlash`). */
export const FLASH_ID = 4;

export type FlashKey = 'D' | 'F';

/**
 * Acomoda el par de hechizos en las teclas: Destello va en la tecla elegida y el otro hechizo en la restante
 * (Destello + Prender con Destello en `F` → Prender en `D`, Destello en `F`). Sin Destello se respeta el orden recibido.
 * `spell1Id` es el de la tecla D y `spell2Id` el de la F (así los pide `my-selection`).
 */
export function arrangeSpells(
  pair: readonly [number, number],
  flashKey: FlashKey,
  flashId = FLASH_ID,
): { spell1Id: number; spell2Id: number } {
  const [a, b] = pair;
  if (a !== flashId && b !== flashId) return { spell1Id: a, spell2Id: b };
  const other = a === flashId ? b : a;
  return flashKey === 'D'
    ? { spell1Id: flashId, spell2Id: other }
    : { spell1Id: other, spell2Id: flashId };
}
