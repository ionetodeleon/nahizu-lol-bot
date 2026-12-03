/** Variables de entorno del panel (solo servidor). Ninguna llega al navegador. */
export const env = {
  get sessionSecret() {
    return process.env.ADMIN_SESSION_SECRET ?? '';
  },
  get allowedUser() {
    return process.env.ADMIN_GITHUB_USER || 'ionetodeleon';
  },
  get githubClientId() {
    return process.env.GITHUB_CLIENT_ID ?? '';
  },
  get githubClientSecret() {
    return process.env.GITHUB_CLIENT_SECRET ?? '';
  },
  get githubToken() {
    return process.env.GITHUB_TOKEN ?? '';
  },
  get repo() {
    return process.env.GITHUB_REPO || 'ionetodeleon/nahizu-lol-bot';
  },
  get releasesRepo() {
    return process.env.GITHUB_RELEASES_REPO || 'ionetodeleon/nahizu-lol-bot-releases';
  },
  get proxyUrl() {
    return (process.env.PROXY_URL || 'https://nahizu-lol-bot-proxy.vercel.app').replace(/\/+$/, '');
  },
  /** Tope diario aproximado del plan gratis de la IA (para la barra «consumo vs límite gratis»). */
  get llmFreePerDay() {
    return Number(process.env.LLM_FREE_PER_DAY) || 1000;
  },
};
