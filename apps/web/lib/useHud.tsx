'use client';

import {
  hudModeOf,
  resolveHud,
  type HudCustom,
  type HudPresetName,
  type HudStage,
  type ResolvedHud,
} from '@lolcoach/shared';
import { createContext, useContext, useMemo, type ReactNode } from 'react';

interface HudCfg {
  preset: HudPresetName;
  custom: HudCustom;
}
const Ctx = createContext<HudCfg>({ preset: 'full', custom: {} });

/** Pasa el preset y lo personalizado del usuario (de los ajustes) a todo el árbol. */
export function HudProvider({
  preset,
  custom,
  children,
}: {
  preset: HudPresetName | undefined;
  custom: HudCustom | undefined;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ preset: preset ?? 'full', custom: custom ?? {} }),
    [preset, custom],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** Qué widgets se muestran (y en qué orden) para una etapa y el modo de juego actual. */
export function useHud(
  stage: HudStage,
  gameMode?: string | null,
): ResolvedHud & { preset: HudPresetName } {
  const { preset, custom } = useContext(Ctx);
  return useMemo(
    () => ({ ...resolveHud(preset, custom, hudModeOf(gameMode), stage), preset }),
    [preset, custom, stage, gameMode],
  );
}
