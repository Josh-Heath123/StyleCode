import { describe, expect, it } from 'vitest';
import { readCatalogueFiles } from '../../scripts/catalogue-files.ts';
import { latestToday, validateCatalogue } from '../catalogue/validate.ts';
import { evaluate, type EngineConstraint } from './engine.ts';

/**
 * The engine's performance budget (Workspace Phase 5, decision 22): the whole shipped catalogue against 15
 * constraints in under 50 ms, measured once, cold, as the page first runs it. Don't loosen it to make a change pass.
 * Measured on the user's laptop when it was set; the figure is in the WP7 check-in.
 */
const loaded = validateCatalogue(readCatalogueFiles('catalogue').files, latestToday());
if (!loaded.ok) throw new Error('The shipped catalogue has problems.');
const catalogue = loaded.catalogue;

/** Fifteen constraints, every type at least once, the place and compliance ones more than once. */
export const FIFTEEN: EngineConstraint[] = [
  { id: 'cn_01', spec: { type: 'platforms', platforms: ['web', 'android', 'ios'] } },
  { id: 'cn_02', spec: { type: 'offline' } },
  { id: 'cn_03', spec: { type: 'data-stays-in', countries: ['ZA'], groups: [] } },
  { id: 'cn_04', spec: { type: 'data-stays-in', countries: ['US'], groups: ['eu', 'eea'] } },
  { id: 'cn_05', spec: { type: 'works-in', country: 'NL' } },
  { id: 'cn_06', spec: { type: 'compliance', compliance: 'iso-27001' } },
  { id: 'cn_07', spec: { type: 'compliance', compliance: 'soc2-type2' } },
  { id: 'cn_08', spec: { type: 'licence', licence: 'no-strong-copyleft' } },
  { id: 'cn_09', spec: { type: 'hosting-model', model: 'managed' } },
  { id: 'cn_10', spec: { type: 'team-languages', languages: ['csharp', 'typescript'] } },
  { id: 'cn_11', spec: { type: 'integrates-with', technology: 'xero' } },
  { id: 'cn_12', spec: { type: 'must-use', technology: 'postgresql', part: 'database' } },
  { id: 'cn_13', spec: { type: 'must-not-use', technology: 'firebase' } },
  { id: 'cn_14', spec: { type: 'supported', months: 12 } },
  { id: 'cn_15', spec: { type: 'licence', licence: 'open-source' } },
];

describe('the engine’s performance budget (decision 22)', () => {
  it('evaluates the whole catalogue against 15 constraints in under 50 ms', () => {
    expect(FIFTEEN).toHaveLength(15);
    const start = performance.now();
    const result = evaluate(catalogue, FIFTEEN);
    const ms = performance.now() - start;
    expect(result.parts.flatMap((p) => p.options).length).toBeGreaterThan(catalogue.technologies.length);
    expect(ms).toBeLessThan(50);
  });
});
