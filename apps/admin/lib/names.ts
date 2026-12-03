/** Nombres que ve el usuario de cada perfil de la meta (los ids internos no se muestran). Igual que PROFILE_NAME de packages/shared: el admin se compila aislado y no lo importa. */
export const PROFILE_LABEL: Record<string, string> = {
  standard: 'Estándar',
  high_elo: 'High elo',
  aram: 'ARAM',
  mayhem: 'ARAM Caos',
  urf: 'URF',
  arena: 'Arena',
  personal: 'Tus partidas',
};

export const profileLabel = (id: string | null | undefined): string =>
  (id && PROFILE_LABEL[id]) || id || '—';
