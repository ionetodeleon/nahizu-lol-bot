import type { MatchupSheet } from '@lolcoach/shared';

/** Ficha del matchup (champ select) o su versión compacta en los primeros 10 minutos de la partida. */
export function MatchupCard({
  sheet,
  compact = false,
}: {
  sheet: MatchupSheet | null;
  compact?: boolean;
}) {
  if (!sheet) return null;
  const ia = sheet.bullets.some((b) => b.source === 'ia');
  return (
    <section
      className={`rounded-2xl border border-line bg-panel/80 ${compact ? 'p-3' : 'p-4 sm:p-5'}`}
      aria-label={`Ficha del matchup contra ${sheet.rival}`}
      data-testid="matchup"
    >
      <h3 className="mb-2 flex flex-wrap items-center gap-x-3 text-sm font-semibold uppercase tracking-[0.14em] text-dim">
        <span>
          {sheet.me} vs {sheet.rival}
        </span>
        {sheet.matchup && (
          <span className="num normal-case tracking-normal text-ink">
            {Math.round(sheet.matchup.winrate * 100)} % · n={sheet.matchup.games}
          </span>
        )}
        <span
          className="normal-case tracking-normal"
          data-tip={
            ia
              ? 'Redactado por la IA solo con estos datos'
              : 'Solo datos de Data Dragon y de la meta'
          }
        >
          {ia ? '✨ IA' : 'datos'}
        </span>
      </h3>
      {sheet.bullets.length === 0 ? (
        <p className="text-sm text-dim">
          Todavía no tengo datos de este emparejamiento (habilidades o meta).
        </p>
      ) : (
        <ul className={`flex flex-col gap-1.5 ${compact ? 'text-sm' : 'text-base'}`}>
          {sheet.bullets.map((b, i) => (
            <li key={i} className="flex gap-2" data-testid="matchup-bullet">
              <span className="text-accent" aria-hidden="true">
                ▸
              </span>
              {b.text}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
