import { describe, expect, it } from 'vitest';
import { aYearBefore, dueFacts, isDue } from './due.ts';
import type { Catalogue, Fact, Technology } from './types.ts';

/** "Check again" (Workspace Phase 5, decision 9): more than 12 months before today, on the consultant's clock. */
describe('check again', () => {
  it('is due only when checked more than 12 months before today', () => {
    expect(isDue('2025-12-06', '2026-12-07')).toBe(true);
    expect(isDue('2025-12-07', '2026-12-07')).toBe(false);
    expect(isDue('2026-11-26', '2026-12-07')).toBe(false);
  });

  it('goes back a year from 29 February to 28 February', () => {
    expect(aYearBefore('2028-02-29')).toBe('2027-02-28');
    expect(aYearBefore('2027-01-01')).toBe('2026-01-01');
    expect(isDue('2027-02-27', '2028-02-29')).toBe(true);
    expect(isDue('2027-02-28', '2028-02-29')).toBe(false);
  });

  it('lists every fact that’s due, in the catalogue’s own order', () => {
    const fact = (kind: 'licence' | 'offering', checkedOn: string): Fact =>
      kind === 'licence'
        ? { kind, value: 'MIT', sources: ['docs'], checkedOn }
        : { kind, value: 'open-source', sources: ['docs'], checkedOn };
    const tech = (id: string, facts: Fact[]): Technology => ({
      id,
      name: id,
      parts: ['back-end'],
      about: 'A thing.',
      sources: { docs: { title: 'Docs', publisher: 'Them', url: 'https://example.org' } },
      facts,
    });
    const catalogue: Catalogue = {
      version: 1,
      date: '2026-12-07',
      technologies: [
        tech('b', [fact('licence', '2025-01-01'), fact('offering', '2026-12-01')]),
        tech('a', [fact('licence', '2026-12-01'), fact('offering', '2024-06-30')]),
      ],
      countries: { codes: [], sources: [], checkedOn: '2026-12-07' },
      groups: [],
    };
    expect(dueFacts(catalogue, '2026-12-07').map((d) => `${d.technology.id}/${d.fact.kind}`)).toEqual([
      'b/licence',
      'a/offering',
    ]);
    expect(dueFacts(catalogue, '2025-06-01')).toEqual([]);
  });
});
