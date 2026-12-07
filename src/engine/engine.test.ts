import { describe, expect, it } from 'vitest';
import { readCatalogueFiles } from '../../scripts/catalogue-files.ts';
import type { Catalogue, Fact, FactValue, Technology } from '../catalogue/types.ts';
import { latestToday, validateCatalogue } from '../catalogue/validate.ts';
import type { Part } from '../catalogue/vocabulary.ts';
import type { ConstraintSpec } from '../workspace/model/types.ts';
import {
  ENGINE,
  RULES,
  evaluate,
  monthsBefore,
  type Check,
  type EngineConstraint,
  type Evaluation,
  type Verdict,
  verdictCounts,
} from './engine.ts';
import { ROLE_PLAYED, engineConstraints } from './roleplayed.ts';

/** The rules engine (Workspace Phase 5, WP6; decisions 10, 13, 14, 22, 27 and 29). */

const at = (f: FactValue): Fact => ({ ...f, sources: ['docs'], checkedOn: '2026-11-24' }) as Fact;
const tech = (id: string, parts: Part[], facts: FactValue[]): Technology => ({
  id,
  name: id,
  parts,
  about: `${id}.`,
  sources: { docs: { title: 'Docs', publisher: id, url: `https://example.org/${id}` } },
  facts: facts.map(at),
});

/** A small catalogue built for each test: the technologies given, with a few countries and the EU as a group. */
function catalogue(technologies: Technology[]): Catalogue {
  return {
    version: 3,
    date: '2026-12-01',
    technologies,
    countries: { codes: ['DE', 'IE', 'NL', 'ZA', 'US'], sources: [], checkedOn: '2026-11-24' },
    groups: [{ id: 'eu', name: 'The EU', members: ['DE', 'IE', 'NL'], sources: [], checkedOn: '2026-11-24' }],
  };
}

/** The one check of one technology in one part, for one constraint. */
function checkOf(technologies: Technology[], spec: ConstraintSpec, id: string, part: Part): Check | undefined {
  const result = evaluate(catalogue(technologies), [{ id: 'cn_1', spec }]);
  const option = result.parts.find((p) => p.part === part)?.options.find((o) => o.technology === id);
  if (!option) throw new Error(`${id} isn't an option for ${part}.`);
  expect(option.checks.length).toBeLessThanOrEqual(1);
  return option.checks[0];
}
const verdictOf = (technologies: Technology[], spec: ConstraintSpec, id: string, part: Part): Verdict | 'not applied' =>
  checkOf(technologies, spec, id, part)?.verdict ?? 'not applied';

describe('the rules', () => {
  it('has one rule per constraint type, each with a stable id and one line', () => {
    expect(RULES.map((r) => r.id)).toEqual([
      'R-PLATFORMS',
      'R-OFFLINE',
      'R-DATA-STAYS-IN',
      'R-WORKS-IN',
      'R-COMPLIANCE',
      'R-LICENCE',
      'R-HOSTING-MODEL',
      'R-TEAM-LANGUAGES',
      'R-INTEGRATES-WITH',
      'R-MUST-USE',
      'R-MUST-NOT-USE',
      'R-SUPPORTED',
    ]);
    expect(new Set(RULES.map((r) => r.type)).size).toBe(RULES.length);
    for (const r of RULES) expect(r.description).toMatch(/^[A-Z].*\.$/);
  });

  it('R-PLATFORMS: the web for a web front end, at least one phone asked for a mobile app', () => {
    const techs = [
      tech('webby', ['web-front-end'], [{ kind: 'platforms', value: ['web'] }]),
      tech('droid', ['mobile-app'], [{ kind: 'platforms', value: ['android'] }]),
      tech('fruit', ['mobile-app'], [{ kind: 'platforms', value: ['ios'] }]),
      tech('blank', ['mobile-app', 'web-front-end'], []),
    ];
    const both: ConstraintSpec = { type: 'platforms', platforms: ['android', 'web'] };
    expect(verdictOf(techs, both, 'webby', 'web-front-end')).toBe('fits');
    expect(verdictOf(techs, both, 'droid', 'mobile-app')).toBe('fits');
    expect(verdictOf(techs, both, 'fruit', 'mobile-app')).toBe('doesnt-fit');
    expect(checkOf(techs, both, 'blank', 'mobile-app')).toMatchObject({
      verdict: 'cant-tell',
      missing: [{ technology: 'blank', kind: 'platforms' }],
    });
    // Asking only for the web leaves the mobile app alone.
    expect(verdictOf(techs, { type: 'platforms', platforms: ['web'] }, 'fruit', 'mobile-app')).toBe('not applied');
  });

  it('R-OFFLINE: yes fits, partly can’t tell, no doesn’t fit, missing can’t tell', () => {
    const techs = (['yes', 'partly', 'no'] as const).map((v) => tech(v, ['mobile-app'], [{ kind: 'offline', value: v }]));
    techs.push(tech('none', ['mobile-app'], []));
    const spec: ConstraintSpec = { type: 'offline' };
    expect(verdictOf(techs, spec, 'yes', 'mobile-app')).toBe('fits');
    expect(checkOf(techs, spec, 'partly', 'mobile-app')).toMatchObject({ verdict: 'cant-tell', values: ['partly'], missing: [] });
    expect(verdictOf(techs, spec, 'no', 'mobile-app')).toBe('doesnt-fit');
    expect(checkOf(techs, spec, 'none', 'mobile-app')).toMatchObject({ verdict: 'cant-tell', missing: [{ kind: 'offline' }] });
  });

  describe('R-DATA-STAYS-IN (decision 27)', () => {
    const regions = (...codes: string[]): FactValue => ({
      kind: 'regions',
      value: codes.map((country) => ({ country, region: `${country} One` })),
    });
    const techs = [
      tech('host-za', ['hosting'], [regions('ZA', 'US')]),
      tech('host-us', ['hosting'], [regions('US')]),
      tech('host-none', ['hosting'], [{ kind: 'available-in', value: { countries: ['ZA'] } }]),
      tech('db-managed', ['database'], [{ kind: 'managed-service', value: true }, regions('US')]),
      tech(
        'db-both',
        ['database'],
        [{ kind: 'managed-service', value: true }, { kind: 'self-hostable', value: true }, regions('US')],
      ),
      tech('db-unknown', ['database'], []),
      tech('framework', ['back-end'], [regions('US')]),
    ];
    const za: ConstraintSpec = { type: 'data-stays-in', countries: ['ZA'], groups: [] };

    it('fits a host with a region in a country named, and names the region', () => {
      expect(checkOf(techs, za, 'host-za', 'hosting')).toMatchObject({ verdict: 'fits', way: 'host', values: ['ZA:ZA One'] });
    });

    it('doesn’t fit a full list of regions without one; can’t tell with no list, and never reads availability for it', () => {
      expect(verdictOf(techs, za, 'host-us', 'hosting')).toBe('doesnt-fit');
      expect(checkOf(techs, za, 'host-none', 'hosting')).toMatchObject({ verdict: 'cant-tell', missing: [{ kind: 'regions' }] });
    });

    it('expands a group from the catalogue’s own list of its countries', () => {
      const eu: ConstraintSpec = { type: 'data-stays-in', countries: [], groups: ['eu'] };
      const withDe = [tech('host-de', ['hosting'], [regions('DE')])];
      expect(checkOf(withDe, eu, 'host-de', 'hosting')).toMatchObject({ verdict: 'fits', values: ['DE:DE One'], groups: ['eu'] });
      expect(verdictOf(techs, eu, 'host-za', 'hosting')).toBe('doesnt-fit');
    });

    it('judges a managed service as the vendor runs it, and one that can be self-hosted as keeping data with its host', () => {
      expect(checkOf(techs, za, 'db-managed', 'database')).toMatchObject({ verdict: 'doesnt-fit', way: 'managed' });
      expect(checkOf(techs, za, 'db-both', 'database')).toMatchObject({ verdict: 'fits', way: 'self' });
      expect(checkOf(techs, za, 'db-unknown', 'database')).toMatchObject({
        verdict: 'cant-tell',
        missing: [{ kind: 'managed-service' }, { kind: 'self-hostable' }],
      });
    });

    it('closes the self-hosted way when only managed services are asked for', () => {
      const result = evaluate(catalogue(techs), [
        { id: 'cn_1', spec: za },
        { id: 'cn_2', spec: { type: 'hosting-model', model: 'managed' } },
      ]);
      const option = result.parts.find((p) => p.part === 'database')!.options.find((o) => o.technology === 'db-both')!;
      expect(option.checks.map((c) => [c.rule, c.verdict, c.way])).toEqual([
        ['R-DATA-STAYS-IN', 'doesnt-fit', 'managed'],
        ['R-HOSTING-MODEL', 'fits', null],
      ]);
    });

    it('leaves code the team builds alone', () => {
      expect(verdictOf(techs, za, 'framework', 'back-end')).toBe('not applied');
    });
  });

  it('R-WORKS-IN: the countries offered, or everywhere except some; missing can’t tell; regions never stand in', () => {
    const techs = [
      tech(
        'pay-za',
        ['payments'],
        [
          { kind: 'managed-service', value: true },
          { kind: 'available-in', value: { countries: ['ZA'] } },
        ],
      ),
      tech(
        'pay-most',
        ['payments'],
        [
          { kind: 'managed-service', value: true },
          { kind: 'available-in', value: { everywhereExcept: ['US'] } },
        ],
      ),
      tech(
        'pay-regions',
        ['payments'],
        [
          { kind: 'managed-service', value: true },
          { kind: 'regions', value: [{ country: 'NL', region: 'Amsterdam' }] },
        ],
      ),
    ];
    const nl: ConstraintSpec = { type: 'works-in', country: 'NL' };
    expect(verdictOf(techs, nl, 'pay-za', 'payments')).toBe('doesnt-fit');
    expect(verdictOf(techs, nl, 'pay-most', 'payments')).toBe('fits');
    expect(verdictOf(techs, { type: 'works-in', country: 'US' }, 'pay-most', 'payments')).toBe('doesnt-fit');
    expect(checkOf(techs, nl, 'pay-regions', 'payments')).toMatchObject({
      verdict: 'cant-tell',
      missing: [{ kind: 'available-in' }],
    });
  });

  it('R-COMPLIANCE (decision 29): held fits, stated as not held doesn’t, anything else can’t tell', () => {
    const compliance = (held: string[], notHeld: string[]): FactValue =>
      ({ kind: 'compliance', value: { held, notHeld } }) as FactValue;
    const techs = [
      tech('holds', ['hosting'], [compliance(['iso-27001'], [])]),
      tech('says-not', ['hosting'], [compliance([], ['iso-27001'])]),
      tech('other-claim', ['hosting'], [compliance(['soc2-type2'], [])]),
      tech('no-fact', ['hosting'], []),
    ];
    const iso: ConstraintSpec = { type: 'compliance', compliance: 'iso-27001' };
    expect(verdictOf(techs, iso, 'holds', 'hosting')).toBe('fits');
    expect(verdictOf(techs, iso, 'says-not', 'hosting')).toBe('doesnt-fit');
    expect(checkOf(techs, iso, 'other-claim', 'hosting')).toMatchObject({ verdict: 'cant-tell', missing: [] });
    expect(checkOf(techs, iso, 'no-fact', 'hosting')).toMatchObject({ verdict: 'cant-tell', missing: [{ kind: 'compliance' }] });
  });

  it('R-COMPLIANCE with a part: asked of that part’s options alone', () => {
    const says = (held: string[]): FactValue => ({ kind: 'compliance', value: { held, notHeld: [] } }) as FactValue;
    const techs = [
      tech('host', ['hosting'], [says(['iso-27001'])]),
      tech('payer', ['payments'], [{ kind: 'managed-service', value: true }, says([])]),
    ];
    const anywhere: ConstraintSpec = { type: 'compliance', compliance: 'iso-27001' };
    const hostingOnly: ConstraintSpec = { type: 'compliance', compliance: 'iso-27001', part: 'hosting' };
    expect(verdictOf(techs, hostingOnly, 'host', 'hosting')).toBe('fits');
    expect(verdictOf(techs, anywhere, 'payer', 'payments')).toBe('cant-tell');
    expect(verdictOf(techs, hostingOnly, 'payer', 'payments')).toBe('not applied');
  });

  it('R-LICENCE: open source by an OSI-approved licence; no strong copyleft by the licence', () => {
    const techs = [
      tech('mit', ['back-end'], [{ kind: 'licence', value: 'MIT' }]),
      tech('agpl', ['back-end'], [{ kind: 'licence', value: 'AGPL-3.0-only' }]),
      tech('sspl', ['database'], [{ kind: 'licence', value: 'SSPL-1.0' }]),
      tech('closed', ['back-end'], [{ kind: 'licence', value: 'proprietary' }]),
      tech('offered-open', ['back-end'], [{ kind: 'offering', value: 'open-source' }]),
      tech('paid', ['payments'], [{ kind: 'offering', value: 'paid-service' }]),
    ];
    const open: ConstraintSpec = { type: 'licence', licence: 'open-source' };
    const noCopyleft: ConstraintSpec = { type: 'licence', licence: 'no-strong-copyleft' };
    expect(verdictOf(techs, open, 'mit', 'back-end')).toBe('fits');
    expect(verdictOf(techs, open, 'agpl', 'back-end')).toBe('fits');
    expect(verdictOf(techs, open, 'sspl', 'database')).toBe('doesnt-fit');
    expect(verdictOf(techs, open, 'closed', 'back-end')).toBe('doesnt-fit');
    expect(verdictOf(techs, open, 'offered-open', 'back-end')).toBe('fits');
    expect(checkOf(techs, open, 'paid', 'payments')).toMatchObject({ verdict: 'cant-tell', missing: [{ kind: 'licence' }] });
    expect(verdictOf(techs, noCopyleft, 'mit', 'back-end')).toBe('fits');
    expect(verdictOf(techs, noCopyleft, 'agpl', 'back-end')).toBe('doesnt-fit');
    expect(verdictOf(techs, noCopyleft, 'offered-open', 'back-end')).toBe('cant-tell');
  });

  it('R-HOSTING-MODEL: self-hostable, or a managed service, for a database, sign-in or reporting', () => {
    const techs = [
      tech('selfy', ['database'], [{ kind: 'self-hostable', value: true }]),
      tech(
        'cloudy',
        ['database'],
        [
          { kind: 'self-hostable', value: false },
          { kind: 'managed-service', value: true },
        ],
      ),
      tech('quiet', ['database'], []),
      tech('pay', ['payments'], [{ kind: 'managed-service', value: true }]),
    ];
    const self: ConstraintSpec = { type: 'hosting-model', model: 'self-hosted' };
    expect(verdictOf(techs, self, 'selfy', 'database')).toBe('fits');
    expect(verdictOf(techs, self, 'cloudy', 'database')).toBe('doesnt-fit');
    expect(verdictOf(techs, self, 'quiet', 'database')).toBe('cant-tell');
    expect(verdictOf(techs, { type: 'hosting-model', model: 'managed' }, 'cloudy', 'database')).toBe('fits');
    expect(verdictOf(techs, self, 'pay', 'payments')).toBe('not applied');
  });

  it('R-TEAM-LANGUAGES: a language the team knows, for code it builds', () => {
    const techs = [
      tech('cs', ['back-end'], [{ kind: 'languages', value: ['csharp'] }]),
      tech('py', ['back-end'], [{ kind: 'languages', value: ['python'] }]),
      tech('mute', ['web-front-end'], []),
      tech('db', ['database'], [{ kind: 'languages', value: ['python'] }]),
    ];
    const spec: ConstraintSpec = { type: 'team-languages', languages: ['csharp', 'typescript'] };
    expect(checkOf(techs, spec, 'cs', 'back-end')).toMatchObject({ verdict: 'fits', values: ['csharp'] });
    expect(verdictOf(techs, spec, 'py', 'back-end')).toBe('doesnt-fit');
    expect(verdictOf(techs, spec, 'mute', 'web-front-end')).toBe('cant-tell');
    expect(verdictOf(techs, spec, 'db', 'database')).toBe('not applied');
  });

  it('R-INTEGRATES-WITH: an HTTPS API, or an SDK in the back end’s language', () => {
    const sdks = (languages: string[], httpsApi: boolean): FactValue =>
      ({ kind: 'sdks', value: { languages, httpsApi } }) as FactValue;
    const techs = [
      tech('ledger-api', ['accounting'], [sdks([], true)]),
      tech('ledger-sdk', ['accounting'], [sdks(['python'], false)]),
      tech('ledger-quiet', ['accounting'], []),
      tech('py', ['back-end'], [{ kind: 'languages', value: ['python'] }]),
      tech('cs', ['back-end'], [{ kind: 'languages', value: ['csharp'] }]),
    ];
    expect(checkOf(techs, { type: 'integrates-with', technology: 'ledger-api' }, 'cs', 'back-end')).toMatchObject({
      verdict: 'fits',
      facts: [{ technology: 'ledger-api', kind: 'sdks' }],
    });
    expect(verdictOf(techs, { type: 'integrates-with', technology: 'ledger-sdk' }, 'py', 'back-end')).toBe('fits');
    expect(verdictOf(techs, { type: 'integrates-with', technology: 'ledger-sdk' }, 'cs', 'back-end')).toBe('doesnt-fit');
    expect(checkOf(techs, { type: 'integrates-with', technology: 'ledger-quiet' }, 'cs', 'back-end')).toMatchObject({
      verdict: 'cant-tell',
      missing: [{ technology: 'ledger-quiet', kind: 'sdks' }],
    });
  });

  it('R-MUST-USE and R-MUST-NOT-USE: named, by its id and part', () => {
    const techs = [tech('ours', ['database'], []), tech('theirs', ['database'], [])];
    const use: ConstraintSpec = { type: 'must-use', technology: 'ours', part: 'database' };
    expect(verdictOf(techs, use, 'ours', 'database')).toBe('fits');
    expect(verdictOf(techs, use, 'theirs', 'database')).toBe('doesnt-fit');
    const avoid: ConstraintSpec = { type: 'must-not-use', technology: 'ours' };
    expect(verdictOf(techs, avoid, 'ours', 'database')).toBe('doesnt-fit');
    expect(verdictOf(techs, avoid, 'theirs', 'database')).toBe('not applied');
  });

  it('can’t tell where a constraint names what this catalogue doesn’t have, and says what (ADR-0010)', () => {
    const regions: FactValue = { kind: 'regions', value: [{ country: 'DE', region: 'Frankfurt' }] } as FactValue;
    const techs = [
      tech('host', ['hosting'], [regions]),
      tech('db', ['database'], []),
      tech('py', ['back-end'], [{ kind: 'languages', value: ['python'] }]),
    ];
    const gone = { verdict: 'cant-tell', facts: [], missing: [] };
    // A group or a country it doesn't have, even beside one it does.
    expect(checkOf(techs, { type: 'data-stays-in', countries: ['DE'], groups: ['gone'] }, 'host', 'hosting')).toMatchObject({
      ...gone,
      unknown: ['gone'],
    });
    expect(checkOf(techs, { type: 'works-in', country: 'XQ' }, 'host', 'hosting')).toMatchObject({ ...gone, unknown: ['XQ'] });
    // A technology: removed, or from a newer catalogue.
    expect(checkOf(techs, { type: 'must-use', technology: 'gone', part: 'database' }, 'db', 'database')).toMatchObject({
      ...gone,
      unknown: ['gone'],
    });
    expect(checkOf(techs, { type: 'integrates-with', technology: 'gone' }, 'py', 'back-end')).toMatchObject({
      ...gone,
      unknown: ['gone'],
    });
    // Nothing here is the technology it says not to use, so nothing is judged by it.
    expect(verdictOf(techs, { type: 'must-not-use', technology: 'gone' }, 'db', 'database')).toBe('not applied');
    // Where the rule doesn't apply, it still doesn't.
    expect(verdictOf(techs, { type: 'must-use', technology: 'gone', part: 'database' }, 'host', 'hosting')).toBe('not applied');
  });

  it('R-SUPPORTED: a release in the months before the catalogue’s date, not past its end of support', () => {
    const support = (date: string, endOfSupport?: string): FactValue => ({
      kind: 'support',
      value: { latestRelease: { version: '1', date }, ...(endOfSupport ? { endOfSupport } : {}) },
    });
    const techs = [
      tech('fresh', ['back-end'], [support('2026-06-01')]),
      tech('stale', ['back-end'], [support('2025-11-30')]),
      tech('ended', ['back-end'], [support('2026-11-01', '2026-11-30')]),
      tech('quiet', ['back-end'], []),
      tech('service', ['payments'], [{ kind: 'managed-service', value: true }]),
    ];
    const year: ConstraintSpec = { type: 'supported', months: 12 };
    expect(verdictOf(techs, year, 'fresh', 'back-end')).toBe('fits');
    expect(verdictOf(techs, year, 'stale', 'back-end')).toBe('doesnt-fit');
    expect(verdictOf(techs, year, 'ended', 'back-end')).toBe('doesnt-fit');
    expect(verdictOf(techs, year, 'quiet', 'back-end')).toBe('cant-tell');
    expect(verdictOf(techs, year, 'service', 'payments')).toBe('not applied');
    expect(monthsBefore('2026-12-01', 12)).toBe('2025-12-01');
    expect(monthsBefore('2026-03-31', 1)).toBe('2026-02-28');
    expect(monthsBefore('2028-03-31', 1)).toBe('2028-02-29');
  });
});

describe('evaluate (decision 13)', () => {
  const techs = [
    tech('a', ['mobile-app'], [{ kind: 'offline', value: 'no' }]),
    tech('b', ['mobile-app'], []),
    tech('c', ['mobile-app'], [{ kind: 'offline', value: 'yes' }]),
  ];

  it('orders options fits, can’t tell, doesn’t fit, then by the catalogue’s order; fits with no constraint', () => {
    const result = evaluate(catalogue(techs), [{ id: 'cn_1', spec: { type: 'offline' } }]);
    expect(result.parts.find((p) => p.part === 'mobile-app')!.options.map((o) => [o.technology, o.verdict])).toEqual([
      ['c', 'fits'],
      ['b', 'cant-tell'],
      ['a', 'doesnt-fit'],
    ]);
    expect(verdictCounts(result)).toEqual({ fits: 1, 'cant-tell': 1, 'doesnt-fit': 1 });
    const none = evaluate(catalogue(techs), []);
    expect(none.parts.find((p) => p.part === 'mobile-app')!.options.every((o) => o.verdict === 'fits' && !o.checks.length)).toBe(
      true,
    );
  });

  it('carries calculated provenance: the engine, its version and the catalogue’s (decision 14)', () => {
    expect(evaluate(catalogue(techs), []).provenance).toEqual({
      kind: 'calculated',
      engine: ENGINE.name,
      engineVersion: ENGINE.version,
      catalogueVersion: 3,
    });
  });

  it('gives the same output whatever order the constraints come in', () => {
    const constraints: EngineConstraint[] = [
      { id: 'cn_b', spec: { type: 'offline' } },
      { id: 'cn_a', spec: { type: 'platforms', platforms: ['ios', 'android'] } },
      { id: 'cn_c', spec: { type: 'supported', months: 6 } },
    ];
    expect(evaluate(catalogue(techs), [...constraints].reverse())).toEqual(evaluate(catalogue(techs), constraints));
  });
});

// ---------------------------------------------------------------------------
// The role-played engagements against the shipped catalogue
// ---------------------------------------------------------------------------

const shipped = (() => {
  const result = validateCatalogue(readCatalogueFiles('catalogue').files, latestToday());
  if (!result.ok) throw new Error('The shipped catalogue has problems.');
  return result.catalogue;
})();

/** An evaluation in lines a person can read in a diff: each option's verdict and each check. */
function inLines(result: Evaluation): string {
  const lines = [
    `${result.provenance.engine} ${result.provenance.engineVersion}, catalogue version ${result.provenance.catalogueVersion} of ${result.catalogueDate}`,
  ];
  for (const part of result.parts) {
    lines.push('', `## ${part.part}`);
    for (const o of part.options) {
      lines.push(`${o.verdict.padEnd(10)} ${o.technology}`);
      for (const c of o.checks) {
        const facts = c.facts.map((f) => `${f.technology}.${f.kind}`).join(' ');
        const missing = c.missing.map((f) => `${f.technology}.${f.kind}`).join(' ');
        lines.push(
          `  ${c.rule} ${c.verdict}${c.way ? ` (${c.way})` : ''}${c.values.length ? ` [${c.values.join(', ')}]` : ''}${
            facts ? ` read: ${facts}` : ''
          }${missing ? ` missing: ${missing}` : ''}${c.unknown.length ? ` not in the catalogue: ${c.unknown.join(' ')}` : ''}`,
        );
      }
    }
  }
  return lines.join('\n') + '\n';
}

describe('the role-played engagements', () => {
  for (const engagement of ROLE_PLAYED) {
    it(`${engagement.company}: the same result twice, and as stored`, async () => {
      const first = evaluate(shipped, engineConstraints(engagement));
      const second = evaluate(shipped, engineConstraints(engagement));
      expect(second).toEqual(first);
      expect(JSON.stringify(second)).toBe(JSON.stringify(first));
      // A change that wasn't meant shows as a diff here. A meant one is stored again with `vitest -u`, and reviewed.
      await expect(inLines(first)).toMatchFileSnapshot(`./expected/${engagement.key}.txt`);
    });
  }

  it('gives Karoo Freight’s mobile app options of each kind', () => {
    const karoo = ROLE_PLAYED.find((e) => e.key === 'karoo-freight')!;
    const mobile = evaluate(shipped, engineConstraints(karoo)).parts.find((p) => p.part === 'mobile-app')!;
    const verdict = (id: string) => mobile.options.find((o) => o.technology === id)?.verdict;
    expect(verdict('android-native')).toBe('fits');
    expect(verdict('ios-native')).toBe('doesnt-fit');
    expect(verdict('react-native')).toBe('cant-tell');
  });

  it('keeps the Netherlands practice’s hosting to what the facts say (decisions 27 and 29)', () => {
    const physio = ROLE_PLAYED.find((e) => e.key === 'netherlands-physio')!;
    const hosting = evaluate(shipped, engineConstraints(physio)).parts.find((p) => p.part === 'hosting')!;
    const xneelo = hosting.options.find((o) => o.technology === 'xneelo')!;
    expect(xneelo.verdict).toBe('doesnt-fit');
    expect(xneelo.checks.find((c) => c.rule === 'R-COMPLIANCE')).toMatchObject({ verdict: 'doesnt-fit', values: ['iso-27001'] });
    // Its ISO 27001 constraint is the hosting's alone, as its finding says.
    const payments = evaluate(shipped, engineConstraints(physio)).parts.find((p) => p.part === 'payments')!;
    expect(payments.options.flatMap((o) => o.checks).some((c) => c.rule === 'R-COMPLIANCE')).toBe(false);
  });

  it('gives Harbour Bakery’s payments Stripe as doesn’t fit: it isn’t offered in South Africa', () => {
    const harbour = ROLE_PLAYED.find((e) => e.key === 'harbour-bakery')!;
    const payments = evaluate(shipped, engineConstraints(harbour)).parts.find((p) => p.part === 'payments')!;
    const stripe = payments.options.find((o) => o.technology === 'stripe')!;
    expect(stripe.verdict).toBe('doesnt-fit');
    expect(stripe.checks.find((c) => c.rule === 'R-WORKS-IN')).toMatchObject({ verdict: 'doesnt-fit', values: ['ZA'] });
  });
});
