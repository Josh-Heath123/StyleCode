import type { Catalogue, Fact, Technology } from './types.ts';

/**
 * "Check again" (Workspace Phase 5, decision 9): a fact checked more than 12 months before today is due. It's the
 * only thing that depends on the date, worked out from the day shown on the consultant's own clock. Pure: `today`
 * comes in as a calendar date (`today()` in `src/workspace/time.ts`).
 */

/** The same day a year before `today`; 29 February goes back to 28 February. */
export function aYearBefore(today: string): string {
  const [y, m, d] = today.split('-').map(Number);
  const year = y - 1;
  const last = new Date(Date.UTC(year, m, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** Checked more than 12 months before today: on 7 December 2026, a fact checked on 6 December 2025 is due, and one checked on the 7th isn't. */
export function isDue(checkedOn: string, today: string): boolean {
  return checkedOn < aYearBefore(today);
}

export interface DueFact {
  technology: Technology;
  fact: Fact;
}

/** Every fact that's due, in the catalogue's own order, and each technology's facts in their own. */
export function dueFacts(catalogue: Catalogue, today: string): DueFact[] {
  return catalogue.technologies.flatMap((technology) =>
    technology.facts.filter((fact) => isDue(fact.checkedOn, today)).map((fact) => ({ technology, fact })),
  );
}
