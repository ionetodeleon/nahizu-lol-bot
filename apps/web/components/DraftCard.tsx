import type { Champion, DraftAdvice, DraftSuggestion } from '@lolcoach/shared';
import { GameImage } from '@/components/ui/GameImage';

function Row({
  s,
  champions,
  kind,
}: {
  s: DraftSuggestion;
  champions: ReadonlyMap<number, Champion>;
  kind: 'ban' | 'pick';
}) {
  const c = champions.get(s.championId);
  const tip = s.parts.map((p) => `${p.value > 0 ? '+' : ''}${p.value}  ${p.label}`).join('\n');
  return (
    <li
      className="flex items-center gap-3 rounded-xl border border-line bg-panel px-3 py-2"
      data-testid={`draft-${kind}`}
      data-tip={tip || undefined}
    >
      {c ? (
        <GameImage src={c.icon} alt={c.name} className="size-10 rounded-lg border border-line" />
      ) : (
        <span className="size-10 rounded-lg border border-dashed border-line" aria-hidden="true" />
      )}
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{s.championName}</div>
        <div className="truncate text-sm text-dim">{s.line}</div>
      </div>
      <span
        className={`num rounded-md px-2 py-0.5 text-sm font-semibold ${s.score >= 0 ? 'text-ok' : 'text-bad'}`}
        aria-label={`Puntaje ${s.score}`}
      >
        {s.score > 0 ? '+' : ''}
        {s.score}
      </span>
    </li>
  );
}

/** Coach de draft: bans y picks sugeridos con su motivo. Solo sugiere: la app nunca elige ni banea por vos. */
export function DraftCard({
  advice,
  champions,
}: {
  advice: DraftAdvice | null;
  champions: ReadonlyMap<number, Champion>;
}) {
  if (!advice || advice.phase === 'locked') return null;
  const showBans = advice.phase === 'ban' && advice.bans.length > 0;
  return (
    <section
      className="rounded-2xl border border-line bg-panel/80 p-4 sm:p-5"
      aria-label="Coach de draft"
      data-testid="draft"
    >
      <h3 className="mb-3 text-sm font-semibold uppercase tracking-[0.14em] text-dim">
        {showBans ? 'Bans sugeridos' : 'Picks sugeridos'} · {advice.role.toLowerCase()}
      </h3>
      {advice.notes.map((n) => (
        <p key={n} className="mb-2 text-sm text-accent">
          ⚠ {n}
        </p>
      ))}
      <ul className="grid gap-2 md:grid-cols-2">
        {(showBans ? advice.bans : advice.picks).map((s) => (
          <Row key={s.championId} s={s} champions={champions} kind={showBans ? 'ban' : 'pick'} />
        ))}
      </ul>
      {!showBans && advice.picks.length === 0 && (
        <p className="text-sm text-dim">
          Todavía no tengo picks para sugerirte con los datos de este rol.
        </p>
      )}
      <p className="mt-2 text-xs text-dim">
        Pasá el mouse por una sugerencia para ver cómo se armó el puntaje. Solo sugiero: nunca elijo
        ni baneo por vos.
      </p>
    </section>
  );
}
