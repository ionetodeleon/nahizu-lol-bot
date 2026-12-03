/** Concordancia en español (copia mínima de packages/shared/src/plural.ts: el admin se compila aislado y no importa `@lolcoach/shared`). */
const rules = new Intl.PluralRules('es-MX');
export const plural = (n: number, one: string, other: string): string =>
  rules.select(n) === 'one' ? one : other;
export const count = (n: number, one: string, other: string, show?: string): string =>
  `${show ?? String(n).replace('.', ',')} ${plural(n, one, other)}`;
