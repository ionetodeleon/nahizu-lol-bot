'use client';

import { useState } from 'react';
import type {
  ItemRecommendation,
  LivePlayer,
  LiveSnapshot,
  MatchupSheet,
  ScoutedPlayer,
} from '@lolcoach/shared';
import type { DdragonMaps } from '@/lib/useDdragon';
import { POSITION_LABEL } from '@/lib/format';
import { Panel } from '@/components/ui/kit/Panel';
import { PillTabs } from '@/components/ui/kit/Tabs';
import { SkillBadge, SkillGrid, SkillPriority } from '@/components/ui/kit/SkillGrid';
import { MatchupCard } from '@/components/MatchupCard';
import { BuildDetails } from './NextItemHero';
import { FaceToFace } from './FaceToFace';

type SideTab = 'build' | 'face';

/**
 * Panel derecho «BUILD: <ROL>» (pantallas grandes): pestaña Build (prioridad y grilla de habilidades con «Subí la X» + cadena del core y opciones)
 * y pestaña «Cara a cara» (ficha del matchup). Solo lee lo que ya calculó el motor; no decide nada por vos.
 */
export function BuildSidePanel({
  rec,
  me,
  maps,
  snapshot,
  matchup,
  scouting = [],
  profile = 'standard',
}: {
  rec: ItemRecommendation;
  me: LivePlayer | undefined;
  maps: DdragonMaps;
  snapshot: LiveSnapshot;
  matchup: MatchupSheet | null;
  scouting?: ScoutedPlayer[];
  profile?: string;
}) {
  const enemies = snapshot.players.filter((p) => me && p.team !== me.team && !p.isBot);
  const [tab, setTab] = useState<SideTab>('build');
  const role = me?.position ? (POSITION_LABEL[me.position.toLowerCase()] ?? me.position) : null;
  const hint = rec.skill ?? null;
  return (
    <aside
      className="flex min-h-0 flex-col gap-2 rounded-lg border border-line bg-panel p-3"
      aria-label="Build de la partida"
      data-testid="build-side"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-[0.12em]">
          Build{role ? `: ${role}` : ''}
        </h2>
        <span className="text-xs text-dim">{me?.championName}</span>
      </div>
      <PillTabs<SideTab>
        label="Build o cara a cara"
        testId="side-tabs"
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'build', label: 'Build' },
          { id: 'face', label: 'Cara a cara' },
        ]}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === 'build' ? (
          <div className="flex flex-col gap-3">
            <Panel title="Habilidades">
              {hint ? (
                <>
                  {hint.order.length > 0 && <SkillPriority order={hint.order} />}
                  <div className="flex items-center gap-2 text-sm" data-testid="side-skill-hint">
                    <SkillBadge k={hint.skill} />
                    <span className="font-semibold text-accent">Subí la {hint.skill}</span>
                    <span className="text-xs text-dim">{hint.reason}</span>
                  </div>
                </>
              ) : (
                <p className="text-sm text-dim">Sin puntos de habilidad para gastar.</p>
              )}
              <SkillGrid
                current={me?.level ?? snapshot.players.find((p) => p.isActive)?.level}
                hint={hint?.skill ?? null}
              />
            </Panel>
            <Panel title="Core y opciones">
              <BuildDetails rec={rec} maps={maps} />
            </Panel>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {matchup ? (
              <MatchupCard sheet={matchup} compact />
            ) : (
              <p className="text-sm text-dim">
                Todavía no tengo la ficha de este emparejamiento. Aparece cuando se ve tu rival de
                línea.
              </p>
            )}
            <FaceToFace
              me={me}
              enemies={enemies}
              scouting={scouting}
              maps={maps}
              profile={profile}
            />
          </div>
        )}
      </div>
    </aside>
  );
}
