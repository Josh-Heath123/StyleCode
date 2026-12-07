import { describe, expect, it } from 'vitest';
import { readCatalogueFiles } from '../../scripts/catalogue-files.ts';
import { latestToday, validateCatalogue } from '../catalogue/validate.ts';
import type { ConstraintSpec } from '../workspace/model/types.ts';
import { evaluate } from './engine.ts';
import { ROLE_PLAYED, engineConstraints } from './roleplayed.ts';
import { checkInWords, constraintInWords, missingInWords } from './words.ts';

/** The engine's results in words, for the Architecture page (Workspace Phase 5, WP7). */
const loaded = validateCatalogue(readCatalogueFiles('catalogue').files, latestToday());
if (!loaded.ok) throw new Error('The shipped catalogue has problems.');
const catalogue = loaded.catalogue;

describe('constraints in words', () => {
  it('says what each type asks, naming countries, groups and technologies', () => {
    const say = (spec: ConstraintSpec) => constraintInWords(spec, catalogue);
    expect(say({ type: 'platforms', platforms: ['web', 'android'] })).toBe('Runs on the web and Android');
    expect(say({ type: 'offline' })).toBe('Works offline');
    expect(say({ type: 'data-stays-in', countries: ['ZA', 'NL'], groups: ['eu'] })).toBe(
      'Data stays in the European Union, Netherlands or South Africa',
    );
    expect(say({ type: 'works-in', country: 'NL' })).toBe('The business works in Netherlands');
    expect(say({ type: 'compliance', compliance: 'iso-27001' })).toBe('Claims ISO/IEC 27001 certification');
    expect(say({ type: 'licence', licence: 'no-strong-copyleft' })).toBe('No strong copyleft licence');
    expect(say({ type: 'hosting-model', model: 'managed' })).toBe('Managed services only');
    expect(say({ type: 'team-languages', languages: ['csharp', 'typescript'] })).toBe('The team’s languages: C# and TypeScript');
    expect(say({ type: 'integrates-with', technology: 'sage-accounting' })).toBe('Works with Sage Accounting');
    expect(say({ type: 'must-use', technology: 'postgresql', part: 'database' })).toBe('Uses PostgreSQL for database');
    expect(say({ type: 'must-not-use', technology: 'firebase' })).toBe('Doesn’t use Firebase');
    expect(say({ type: 'supported', months: 1 })).toBe('A release in the last 1 month');
  });
});

describe('checks in words', () => {
  const karoo = ROLE_PLAYED.find((e) => e.key === 'karoo-freight')!;
  const result = evaluate(catalogue, engineConstraints(karoo));
  const spec = (id: string) => karoo.constraints.find((c) => c.id === id)!.spec;
  const checkOf = (part: string, tech: string, constraintId: string) =>
    result.parts
      .find((p) => p.part === part)!
      .options.find((o) => o.technology === tech)!
      .checks.find((c) => c.constraintId === constraintId)!;

  it('says why an option doesn’t fit', () => {
    expect(checkInWords(checkOf('mobile-app', 'ios-native', 'cn_kf_android'), spec('cn_kf_android'), catalogue)).toBe(
      'Its platforms don’t include Android.',
    );
  });

  it('says which fact is missing when it can’t tell', () => {
    const check = checkOf('mobile-app', 'react-native', 'cn_kf_offline');
    expect(checkInWords(check, spec('cn_kf_offline'), catalogue)).toBe(
      'The catalogue has no fact for React Native’s “Works offline”, so it can’t tell.',
    );
    expect(missingInWords([{ technology: 'aws', kind: 'available-in' }], catalogue)).toMatch(
      /^The catalogue has no fact for Amazon Web Services’s “Where a business can use it”/,
    );
  });

  it('names a host’s regions in the country asked for', () => {
    expect(checkInWords(checkOf('hosting', 'xneelo', 'cn_kf_data'), spec('cn_kf_data'), catalogue)).toMatch(
      /^It has (a region|regions) there: .*\(South Africa\)/,
    );
  });

  it('names a region as its country alone when the two are the same', () => {
    const physio = ROLE_PLAYED.find((e) => e.key === 'netherlands-physio')!;
    const r = evaluate(catalogue, engineConstraints(physio));
    const check = r.parts
      .find((p) => p.part === 'hosting')!
      .options.find((o) => o.technology === 'xneelo')!
      .checks.find((c) => c.constraintId === 'cn_nl_eu')!;
    const eu = physio.constraints.find((c) => c.id === 'cn_nl_eu')!.spec;
    expect(checkInWords(check, eu, catalogue)).toBe('It has a region there: Germany.');
  });

  it('says a self-hosted service leaves its data to its host', () => {
    expect(checkInWords(checkOf('database', 'postgresql', 'cn_kf_data'), spec('cn_kf_data'), catalogue)).toBe(
      'It can be self-hosted, so its data stays with its host: the hosting option answers for that.',
    );
  });

  it('never says recommended or verified', () => {
    for (const engagement of ROLE_PLAYED) {
      const r = evaluate(catalogue, engineConstraints(engagement));
      for (const part of r.parts)
        for (const o of part.options)
          for (const c of o.checks) {
            const s = engagement.constraints.find((x) => x.id === c.constraintId)!.spec;
            expect(checkInWords(c, s, catalogue)).not.toMatch(/recommend|verified/i);
          }
    }
  });
});
