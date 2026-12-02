# Modo dúo

Dos instancias de Nahizu Sensei comparten un **resumen** de su estado, sin servidor propio.

## Conectar

1. Configuración → Dúo → **Invitar a mi dúo**: se genera un texto `NHZ1.…`. Mandáselo a tu dúo (Discord, WhatsApp…).
2. Tu dúo: **Me invitaron** → pega el texto → **Aceptar** → copia la respuesta y te la manda.
3. Pegá la respuesta y tocá **Conectar**.
4. Los dos ven el mismo **código de verificación** (6 caracteres). Si no coincide, cortá.

## Qué se comparte (y qué no)

Solo: campeón, rol, nivel, próximo ítem, ventana de poder, runas y hashes SHA‑256 de Riot IDs (para saber si están en la misma partida). Nunca keys, tokens ni datos crudos de Riot. El protocolo (`packages/shared/src/duo.ts`) es estricto: lo que no esté definido se descarta.

## Misma partida

La Live API no expone PUUIDs, por eso se comparan hashes del Riot ID. La tarjeta del dúo aparece solo si cada uno figura en la partida del otro.

## Red

WebRTC usa un STUN público (`stun.l.google.com`) solo para descubrir la IP; los datos van directo entre los dos. Con NAT simétrico puede no conectar (haría falta un TURN).

## Relé opcional (no implementado)

`Signaling` en `duo.ts` define `share(offer) → código` y `receive(código) → offer`. Una función de Vercel + Upstash puede guardar la oferta bajo el código de 6 caracteres durante unos minutos (TTL) para evitar el copiar/pegar. El código de verificación se sigue mostrando.
