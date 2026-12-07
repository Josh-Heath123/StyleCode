import { describe, expect, it } from 'vitest';
import { readCatalogueFiles } from '../../scripts/catalogue-files.ts';
import {
  countriesInWords,
  countryName,
  KIND_LABEL,
  PART_GROUPS,
  regionsByCountry,
  regionsSummary,
  technologiesIn,
  valueInWords,
} from './describe.ts';
import type { Fact } from './types.ts';
import { latestToday, validateCatalogue } from './validate.ts';
import { FACT_KINDS, PARTS } from './vocabulary.ts';

/** The catalogue in words, for the Technologies page (Workspace Phase 5, WP4). */
const at = (f: Omit<Fact, 'sources' | 'checkedOn'>) => ({ ...f, sources: ['docs'], checkedOn: '2026-12-07' }) as Fact;

describe('the catalogue in words', () => {
  it('groups the eleven parts, payments to email under Integrations, each once', () => {
    expect(PART_GROUPS.map((g) => g.title)).toEqual([
      'Web front end',
      'Mobile app',
      'Back end',
      'Database',
      'Hosting',
      'Authentication',
      'Integrations',
      'Data and reporting',
    ]);
    expect(PART_GROUPS.flatMap((g) => g.parts).sort()).toEqual([...PARTS].sort());
    for (const kind of FACT_KINDS) expect(KIND_LABEL[kind]).toBeTruthy();
  });

  it('names countries from their codes', () => {
    expect(countryName('ZA')).toBe('South Africa');
    expect(countriesInWords(['ZA', 'NL', 'DE'])).toBe('Germany, Netherlands and South Africa');
  });

  it('groups regions by country, and counts them', () => {
    const regions = [
      { country: 'ZA', region: 'Johannesburg' },
      { country: 'NL', region: 'Amsterdam' },
      { country: 'ZA', region: 'Cape Town' },
    ];
    expect(regionsByCountry(regions)).toEqual([
      { country: 'Netherlands', regions: ['Amsterdam'] },
      { country: 'South Africa', regions: ['Johannesburg', 'Cape Town'] },
    ]);
    expect(regionsSummary(regions)).toBe('3 regions in 2 countries');
    // A country whose one region has its own name reads as the country alone, not "Germany: Germany".
    expect(
      regionsByCountry([
        { country: 'DE', region: 'Germany' },
        { country: 'ZA', region: 'Johannesburg' },
      ]),
    ).toEqual([
      { country: 'Germany', regions: [] },
      { country: 'South Africa', regions: ['Johannesburg'] },
    ]);
    expect(regionsSummary([{ country: 'IE' }])).toBe('1 region in 1 country');
  });

  it('says each kind of value in words', () => {
    expect(valueInWords(at({ kind: 'licence', value: 'AGPL-3.0-only' }))).toBe('AGPL-3.0-only, a strong copyleft licence');
    expect(valueInWords(at({ kind: 'licence', value: 'proprietary' }))).toBe('Proprietary');
    expect(valueInWords(at({ kind: 'languages', value: ['csharp', 'typescript'] }))).toBe('C# and TypeScript');
    expect(valueInWords(at({ kind: 'offline', value: 'partly' }))).toBe('Partly');
    expect(valueInWords(at({ kind: 'available-in', value: { everywhereExcept: ['RU'] } }))).toBe('Everywhere except Russia');
    expect(valueInWords(at({ kind: 'sdks', value: { languages: [], httpsApi: true } }))).toBe(
      'No official SDK. An HTTPS API any back end can use',
    );
    expect(
      valueInWords(at({ kind: 'requires', value: [{ technology: 'react' }, { part: 'back-end' }] }), {
        nameOf: (id) => (id === 'react' ? 'React' : id),
      }),
    ).toBe('React and a back end');
    expect(
      valueInWords(
        at({ kind: 'support', value: { latestRelease: { version: '19.0', date: '2026-11-19' }, endOfSupport: '2031-11-19' } }),
        {
          day: (d) => `day ${d}`,
        },
      ),
    ).toBe('Latest release 19.0, on day 2026-11-19. Supported until day 2031-11-19');
  });

  it('says compliance as claims held and stated as not held, in words (decision 29)', () => {
    expect(valueInWords(at({ kind: 'compliance', value: { held: ['iso-27001', 'hipaa-baa'], notHeld: [] } }))).toBe(
      'Holds: ISO/IEC 27001 certification and HIPAA business associate agreement',
    );
    expect(valueInWords(at({ kind: 'compliance', value: { held: [], notHeld: ['soc2-type2'] } }))).toBe(
      'Says it doesn’t hold: SOC 2 Type II report',
    );
  });

  it('puts every technology in the shipped catalogue under at least one group, in the catalogue’s order', () => {
    const { files } = readCatalogueFiles('catalogue');
    const result = validateCatalogue(files, latestToday());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const shown = new Set(PART_GROUPS.flatMap((g) => technologiesIn(result.catalogue.technologies, g.parts)).map((t) => t.id));
    expect(shown.size).toBe(result.catalogue.technologies.length);
    const integrations = technologiesIn(result.catalogue.technologies, PART_GROUPS[6].parts).map((t) => t.id);
    const order = result.catalogue.technologies.map((t) => t.id).filter((id) => integrations.includes(id));
    expect(integrations).toEqual(order);
  });
});
