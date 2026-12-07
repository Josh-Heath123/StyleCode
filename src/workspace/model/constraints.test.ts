import { describe, expect, it } from 'vitest';
import { readCatalogueFiles } from '../../../scripts/catalogue-files.ts';
import { latestToday, validateCatalogue } from '../../catalogue/validate.ts';
import type { Catalogue } from '../../catalogue/types.ts';
import {
  addConstraint,
  constraintsOf,
  editConstraint,
  removeConstraint,
  specProblem,
  standing,
  type NewConstraint,
} from './constraints.ts';
import { removeEngagement, removeFinding, removeSession } from './findings.ts';
import { sampleWorkspace, T3 } from './fixtures.ts';
import type { CompanyWorkspace, ConstraintSpec } from './types.ts';
import { validateWorkspace } from './validate.ts';
import { checkBeforeSave, parseWorkspace, sharedIds } from './index.ts';

/** Technical constraints in the model (Workspace Phase 5, WP5; decisions 12 and 20). */
const loaded = validateCatalogue(readCatalogueFiles('catalogue').files, latestToday());
if (!loaded.ok) throw new Error('The shipped catalogue has problems.');
const catalogue: Catalogue = loaded.catalogue;
const T4 = '2026-11-04T12:00:00.000Z';
const T5 = '2026-11-04T13:00:00.000Z';

const codes = (ws: CompanyWorkspace) => validateWorkspace(ws).map((p) => p.code);

function add(ws: CompanyWorkspace, spec: ConstraintSpec, findingIds: string[] = [], at = T4) {
  const input: NewConstraint = { engagementId: 'en_1', spec, findingIds };
  const result = addConstraint(ws, input, 'Sam Consultant', at, catalogue);
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

describe('workspace version 7', () => {
  it('migrates version 6: no constraints, no architectures, and a calculated provenance gets no catalogue version', () => {
    const v6 = { ...sampleWorkspace(), version: 6 } as Record<string, unknown>;
    delete v6.constraints;
    delete v6.architectures;
    const findings = v6.findings as CompanyWorkspace['findings'];
    (findings.fd_peak as unknown as Record<string, unknown>).provenance = {
      kind: 'calculated',
      engine: 'cost',
      engineVersion: '1',
    };
    findings.fd_peak.evidence = [];
    const parsed = parseWorkspace(v6);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.workspace.version).toBe(7);
    expect(parsed.workspace.constraints).toEqual({});
    expect(parsed.workspace.architectures).toEqual({});
    expect(parsed.workspace.findings.fd_peak.provenance).toEqual({
      kind: 'calculated',
      engine: 'cost',
      engineVersion: '1',
      catalogueVersion: null,
    });
  });

  it('refuses a kept architecture until Slice C gives it a shape', () => {
    const ws = sampleWorkspace();
    (ws.architectures as Record<string, unknown>).ar_1 = { id: 'ar_1' };
    expect(codes(ws)).toEqual(['architecture.unsupported']);
  });

  it('checks a calculated provenance names the catalogue version, or none', () => {
    const ws = sampleWorkspace();
    ws.knowledge.kf_1 = {
      id: 'kf_1',
      statement: 'Hosting in South Africa fits.',
      kind: 'decision',
      status: 'confirmed',
      provenance: { kind: 'calculated', engine: 'StyleCode rules engine', engineVersion: '1.0.0', catalogueVersion: 0 },
      source: null,
      createdBy: 'Sam Consultant',
      createdAt: T3,
    };
    expect(codes(ws)).toEqual(['provenance.calculated']);
    ws.knowledge.kf_1.provenance = {
      kind: 'calculated',
      engine: 'StyleCode rules engine',
      engineVersion: '1.0.0',
      catalogueVersion: 1,
    };
    expect(codes(ws)).toEqual([]);
  });
});

describe('entering a constraint', () => {
  it('keeps what was entered, by whom and when, with the findings it rests on', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'offline' }, ['fd_peak']);
    expect(workspace.constraints[id]).toEqual({
      id,
      engagementId: 'en_1',
      spec: { type: 'offline' },
      findingIds: ['fd_peak'],
      created: { spec: { type: 'offline' }, findingIds: ['fd_peak'], by: 'Sam Consultant' },
      history: [],
      createdAt: T4,
      updatedAt: T4,
    });
    expect(codes(workspace)).toEqual([]);
  });

  it('puts lists in a fixed order, so the same constraint is the same however it was entered', () => {
    const { workspace, id } = add(sampleWorkspace(), {
      type: 'data-stays-in',
      countries: ['ZA', 'NL'],
      groups: ['eu'],
    });
    expect(workspace.constraints[id].spec).toEqual({ type: 'data-stays-in', countries: ['NL', 'ZA'], groups: ['eu'] });
    const again = addConstraint(
      workspace,
      { engagementId: 'en_1', spec: { type: 'data-stays-in', countries: ['NL', 'ZA'], groups: ['eu'] }, findingIds: [] },
      'Sam Consultant',
      T5,
      catalogue,
    );
    expect(again).toEqual({ ok: false, error: 'This engagement has that constraint already.' });
  });

  it('accepts each type with what the catalogue has', () => {
    let ws = sampleWorkspace();
    const specs: ConstraintSpec[] = [
      { type: 'platforms', platforms: ['android', 'web'] },
      { type: 'offline' },
      { type: 'data-stays-in', countries: ['ZA'], groups: [] },
      { type: 'works-in', country: 'NL' },
      { type: 'compliance', compliance: 'iso-27001' },
      { type: 'licence', licence: 'no-strong-copyleft' },
      { type: 'hosting-model', model: 'managed' },
      { type: 'team-languages', languages: ['csharp', 'typescript'] },
      { type: 'integrates-with', technology: 'sage-accounting' },
      { type: 'must-use', technology: 'postgresql', part: 'database' },
      { type: 'must-not-use', technology: 'firebase' },
      { type: 'supported', months: 18 },
    ];
    for (const spec of specs) ws = add(ws, spec).workspace;
    expect(constraintsOf(ws, 'en_1')).toHaveLength(12);
    expect(codes(ws)).toEqual([]);
  });

  it('refuses what the catalogue doesn’t have, or a spec of the wrong shape', () => {
    const problem = (spec: unknown) => specProblem(spec, catalogue);
    expect(problem({ type: 'works-in', country: 'XK' })).toMatch(/ISO 3166-1 code in the catalogue/);
    expect(problem({ type: 'works-in', country: 'za' })).toMatch(/ISO 3166-1/);
    expect(problem({ type: 'data-stays-in', countries: [], groups: ['nordics'] })).toMatch(/group/);
    expect(problem({ type: 'data-stays-in', countries: [], groups: [] })).toMatch(/at least one/);
    expect(problem({ type: 'integrates-with', technology: 'not-a-technology' })).toMatch(/technology in the catalogue/);
    expect(problem({ type: 'must-use', technology: 'postgresql', part: 'hosting' })).toMatch(/doesn’t fill that part/);
    expect(problem({ type: 'compliance', compliance: 'gdpr' })).toMatch(/compliance/);
    expect(problem({ type: 'team-languages', languages: ['cobol'] })).toMatch(/language/);
    expect(problem({ type: 'platforms', platforms: ['web', 'web'] })).toMatch(/at most once/);
    expect(problem({ type: 'supported', months: 0 })).toMatch(/whole number/);
    expect(problem({ type: 'supported', months: 2.5 })).toMatch(/whole number/);
    expect(problem({ type: 'offline', extra: true })).toMatch(/doesn't use: extra/);
    expect(problem({ type: 'sa-region' })).toMatch(/unknown type/);
  });

  it('links only findings in its own engagement’s record, none waiting for review (decision 12)', () => {
    const ws = sampleWorkspace();
    const tryLink = (ids: string[]) =>
      addConstraint(ws, { engagementId: 'en_1', spec: { type: 'offline' }, findingIds: ids }, 'Sam Consultant', T4, catalogue);
    expect(tryLink(['fd_risk'])).toEqual({
      ok: false,
      error: 'A finding still waiting for review can’t be linked. Accept it first.',
    });
    expect(tryLink(['fd_gone'])).toEqual({ ok: false, error: 'A linked finding isn’t in this engagement’s record.' });
    expect(tryLink(['fd_peak', 'fd_peak'])).toEqual({ ok: false, error: 'A finding is linked twice.' });
  });
});

describe('a constraint’s standing (decision 12)', () => {
  it('shows the weakest status among its findings, and says when one is an assumption', () => {
    const ws = sampleWorkspace();
    const confirmed = add(ws, { type: 'offline' }, ['fd_peak']);
    expect(standing(confirmed.workspace, confirmed.workspace.constraints[confirmed.id])).toEqual({
      kind: 'findings',
      weakest: 'confirmed',
      restsOnAssumption: false,
    });
    const both = add(ws, { type: 'offline' }, ['fd_peak', 'fd_stock']);
    expect(standing(both.workspace, both.workspace.constraints[both.id])).toEqual({
      kind: 'findings',
      weakest: 'assumption',
      restsOnAssumption: true,
    });
    ws.findings.fd_peak.status = 'unresolved';
    const weaker = add(ws, { type: 'offline' }, ['fd_peak', 'fd_stock']);
    expect(standing(weaker.workspace, weaker.workspace.constraints[weaker.id])).toEqual({
      kind: 'findings',
      weakest: 'unresolved',
      restsOnAssumption: true,
    });
  });

  it('is the consultant’s own with no finding', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'offline' });
    expect(standing(workspace, workspace.constraints[id])).toEqual({ kind: 'own' });
  });
});

describe('changing and deleting a constraint', () => {
  it('records each change, oldest first, and replays to what it says now', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'supported', months: 12 }, ['fd_peak']);
    const edited = editConstraint(
      workspace,
      id,
      { spec: { type: 'supported', months: 24 }, findingIds: ['fd_peak', 'fd_stock'] },
      'Sam Consultant',
      T5,
      catalogue,
    );
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.value.constraints[id].history).toEqual([
      {
        field: 'spec',
        from: { type: 'supported', months: 12 },
        to: { type: 'supported', months: 24 },
        by: 'Sam Consultant',
        at: T5,
      },
      { field: 'findingIds', from: ['fd_peak'], to: ['fd_peak', 'fd_stock'], by: 'Sam Consultant', at: T5 },
    ]);
    expect(codes(edited.value)).toEqual([]);
    expect(
      editConstraint(edited.value, id, { spec: { type: 'supported', months: 24 } }, 'Sam Consultant', T5, catalogue),
    ).toEqual({ ok: false, error: 'Nothing was changed.' });
  });

  it('is checked against its history', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'supported', months: 12 });
    workspace.constraints[id].spec = { type: 'supported', months: 6 };
    expect(codes(workspace)).toEqual(['constraint.history']);
  });

  it('deletes', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'offline' });
    const removed = removeConstraint(workspace, id);
    expect(removed.ok && Object.keys(removed.value.constraints)).toEqual([]);
    expect(removeConstraint(workspace, 'cn_nope')).toEqual({ ok: false, error: 'The constraint does not exist.' });
  });

  it('loses a deleted finding, as StyleCode’s change, and then says its findings were deleted', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'offline' }, ['fd_peak']);
    const removed = removeFinding(workspace, 'fd_peak', T5);
    expect(removed.ok).toBe(true);
    if (!removed.ok) return;
    const c = removed.value.constraints[id];
    expect(c.findingIds).toEqual([]);
    expect(c.history).toEqual([{ field: 'findingIds', from: ['fd_peak'], to: [], by: null, at: T5 }]);
    expect(standing(removed.value, c)).toEqual({ kind: 'findings-deleted' });
    expect(codes(removed.value)).toEqual([]);
  });

  it('loses the findings of a deleted session, and goes with its engagement', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'offline' }, ['fd_peak', 'fd_stock']);
    const session = removeSession(workspace, 'se_1', T5);
    expect(session.ok).toBe(true);
    if (session.ok) {
      expect(session.value.workspace.constraints[id].findingIds).toEqual([]);
      expect(codes(session.value.workspace)).toEqual([]);
    }
    const engagement = removeEngagement(workspace, 'en_1', T5);
    expect(engagement.ok && engagement.value.workspace.constraints).toEqual({});
  });

  it('never lets StyleCode change more than a deleted finding', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'supported', months: 12 });
    workspace.constraints[id].spec = { type: 'supported', months: 6 };
    workspace.constraints[id].history = [
      { field: 'spec', from: { type: 'supported', months: 12 }, to: { type: 'supported', months: 6 }, by: null, at: T5 },
    ];
    expect(codes(workspace)).toEqual(['constraint.history']);
  });
});

describe('the validator’s rules for constraints', () => {
  it('keeps a constraint’s findings in its own engagement and out of review', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'offline' }, ['fd_peak']);
    const c = workspace.constraints[id];
    c.findingIds = ['fd_risk'];
    c.created = { ...c.created, findingIds: ['fd_risk'] };
    expect(codes(workspace)).toEqual(['constraint.pending']);

    workspace.engagements.en_2 = { ...workspace.engagements.en_1, id: 'en_2', name: 'Wholesale' };
    workspace.findings.fd_peak.engagementId = 'en_2';
    workspace.findings.fd_peak.evidence = [];
    workspace.findings.fd_peak.provenance = { kind: 'consultant' };
    delete workspace.relations.re_1;
    c.findingIds = ['fd_peak'];
    c.created = { ...c.created, findingIds: ['fd_peak'] };
    expect(codes(workspace)).toEqual(['constraint.engagement']);
  });

  it('reads and saves a constraint naming what the catalogue doesn’t have, checking only its shape (ADR-0010)', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'must-not-use', technology: 'firebase' });
    const c = workspace.constraints[id];
    // Removed from the catalogue since, or entered with a newer one.
    for (const spec of [
      { type: 'must-not-use', technology: 'gone-from-the-catalogue' },
      { type: 'works-in', country: 'XQ' },
      { type: 'data-stays-in', countries: [], groups: ['gone'] },
    ] as ConstraintSpec[]) {
      c.spec = spec;
      c.created = { ...c.created, spec };
      expect(codes(workspace)).toEqual([]);
      expect(checkBeforeSave(workspace)).toEqual({ ok: true });
    }
    // A name of the wrong shape is still refused.
    c.spec = { type: 'must-not-use', technology: 'Not An Id' };
    c.created = { ...c.created, spec: c.spec };
    expect(codes(workspace)).toEqual(['constraint.spec']);
  });

  it('checks a name against the catalogue only when a constraint is added or its spec changed (ADR-0010)', () => {
    const gone: ConstraintSpec = { type: 'must-not-use', technology: 'gone-from-the-catalogue' };
    const ws = sampleWorkspace();
    expect(addConstraint(ws, { engagementId: 'en_1', spec: gone, findingIds: [] }, 'Sam Consultant', T4, catalogue)).toEqual({
      ok: false,
      error: 'Choose a technology in the catalogue.',
    });
    const { workspace, id } = add(ws, { type: 'must-not-use', technology: 'firebase' });
    expect(editConstraint(workspace, id, { spec: gone }, 'Sam Consultant', T5, catalogue)).toEqual({
      ok: false,
      error: 'Choose a technology in the catalogue.',
    });
    // One already naming it keeps it, and its findings can still change.
    const c = workspace.constraints[id];
    c.spec = gone;
    c.created = { ...c.created, spec: gone };
    const linked = editConstraint(workspace, id, { spec: gone, findingIds: ['fd_peak'] }, 'Sam Consultant', T5, catalogue);
    expect(linked.ok).toBe(true);
    if (linked.ok) expect(linked.value.constraints[id]).toMatchObject({ spec: gone, findingIds: ['fd_peak'] });
  });

  it('asks a compliance claim of one service part, or of every one', () => {
    const problem = (spec: unknown) => specProblem(spec, catalogue);
    expect(problem({ type: 'compliance', compliance: 'iso-27001', part: 'hosting' })).toBeNull();
    expect(problem({ type: 'compliance', compliance: 'iso-27001', part: 'payments' })).toBeNull();
    expect(problem({ type: 'compliance', compliance: 'iso-27001', part: 'mobile-app' })).toMatch(/runs as a service/);
    expect(problem({ type: 'compliance', compliance: 'iso-27001', part: 'nowhere' })).toMatch(/runs as a service/);
  });

  it('refuses the same constraint twice in an engagement', () => {
    const { workspace, id } = add(sampleWorkspace(), { type: 'offline' });
    workspace.constraints.cn_twin = { ...workspace.constraints[id], id: 'cn_twin' };
    expect(codes(workspace)).toEqual(['constraint.duplicate']);
  });

  it('counts a constraint’s id among a company’s, so two companies never share one', () => {
    const a = add(sampleWorkspace(), { type: 'offline' });
    const b = sampleWorkspace();
    b.company.id = 'co_other';
    b.constraints[a.id] = a.workspace.constraints[a.id];
    expect(sharedIds([a.workspace, b])).toContain(a.id);
  });
});
