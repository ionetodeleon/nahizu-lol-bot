/** Datos públicos del sitio. Cuando haya un servidor de Discord con invitación, se cambia `DISCORD_INVITE_URL` y el botón pasa a abrirlo. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://nahizu-lol-bot-landing.vercel.app';
export const DISCORD_USER = 'Nahizu';
export const DISCORD_INVITE_URL: string | null = null;
export const CONTACT_EMAIL = 'ionetodeleon@gmail.com';
export const RELEASES_REPO = 'ionetodeleon/nahizu-lol-bot-releases';
export const RELEASES_URL = `https://github.com/${RELEASES_REPO}/releases/latest`;
export const LAST_UPDATED = '2 de diciembre de 2026';

/** Aviso legal de Riot (obligatorio, a la vista de los jugadores). */
export const RIOT_LEGAL =
  'Nahizu Sensei isn’t endorsed by Riot Games and doesn’t reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.';
export const RIOT_LEGAL_ES =
  'Nahizu Sensei no está respaldado por Riot Games y no refleja las opiniones de Riot Games ni de nadie que esté oficialmente involucrado en la producción o administración de las propiedades de Riot Games. Riot Games y todas las propiedades asociadas son marcas comerciales o marcas registradas de Riot Games, Inc.';
