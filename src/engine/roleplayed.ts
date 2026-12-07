/**
 * The role-played engagements' constraints (Workspace Phase 5, decision 27 and Clarifications): Harbour Bakery's
 * online ordering, Karoo Freight's dispatch app, and a physiotherapy practice in the Netherlands. Every company and
 * person is invented. Each constraint rests on a finding the engagement already has (by its statement), or is the
 * consultant's own. The engine's expected results are stored for these (`engine.test.ts`), and the browser tests
 * enter the same constraints.
 */
import type { FindingKind, FindingStatus, ConstraintSpec } from '../workspace/model/types.ts';
import type { EngineConstraint } from './engine.ts';

export interface RolePlayedFinding {
  id: string;
  kind: FindingKind;
  statement: string;
  status: FindingStatus;
}

export interface RolePlayedConstraint {
  id: string;
  spec: ConstraintSpec;
  /** The findings it rests on; none for the consultant's own. */
  findingIds: string[];
}

export interface RolePlayedEngagement {
  key: 'harbour-bakery' | 'karoo-freight' | 'netherlands-physio';
  company: string;
  engagement: string;
  /** The findings its constraints rest on, as the engagement's record has them. */
  findings: RolePlayedFinding[];
  constraints: RolePlayedConstraint[];
}

/** Harbour Bakery's online ordering: an order page that takes payments (its findings as in `e2e/harbour.ts`). */
const harbourBakery: RolePlayedEngagement = {
  key: 'harbour-bakery',
  company: 'Harbour Bakery',
  engagement: 'Online ordering',
  findings: [
    { id: 'fd_pay', kind: 'functional-requirement', statement: 'Customers pay online when they order.', status: 'confirmed' },
  ],
  constraints: [
    { id: 'cn_hb_web', spec: { type: 'platforms', platforms: ['web'] }, findingIds: ['fd_pay'] },
    {
      id: 'cn_hb_pci',
      spec: { type: 'compliance', compliance: 'pci-dss-l1-service-provider' },
      findingIds: ['fd_pay'],
    },
    // The bakery has no one to run servers: the consultant's own call.
    { id: 'cn_hb_managed', spec: { type: 'hosting-model', model: 'managed' }, findingIds: [] },
    // Its consent wording is written for South Africa: the consultant's own.
    { id: 'cn_hb_works', spec: { type: 'works-in', country: 'ZA' }, findingIds: [] },
  ],
};

/** Karoo Freight's dispatch app: drivers on Android, offline for hours, invoicing on Sage (the Phase 2 kick-off's findings). */
const karooFreight: RolePlayedEngagement = {
  key: 'karoo-freight',
  company: 'Karoo Freight',
  engagement: 'Dispatch app',
  findings: [
    {
      id: 'fd_android',
      kind: 'constraint',
      statement: 'Most drivers have their own Android phones; a few still use basic phones. To be checked.',
      status: 'assumption',
    },
    {
      id: 'fd_offline',
      kind: 'constraint',
      statement:
        'The driver’s app must work offline for hours (no signal between Colesberg and Beaufort West) and send everything when back in range.',
      status: 'confirmed',
    },
    {
      id: 'fd_sage',
      kind: 'existing-system',
      statement: 'Trucks have a vendor tracking system, and invoicing runs on Sage.',
      status: 'confirmed',
    },
  ],
  constraints: [
    { id: 'cn_kf_android', spec: { type: 'platforms', platforms: ['android'] }, findingIds: ['fd_android'] },
    { id: 'cn_kf_offline', spec: { type: 'offline' }, findingIds: ['fd_offline'] },
    { id: 'cn_kf_sage', spec: { type: 'integrates-with', technology: 'sage-accounting' }, findingIds: ['fd_sage'] },
    // The company works in South Africa, and the consultant keeps its data there: the consultant's own.
    { id: 'cn_kf_works', spec: { type: 'works-in', country: 'ZA' }, findingIds: [] },
    { id: 'cn_kf_data', spec: { type: 'data-stays-in', countries: ['ZA'], groups: [] }, findingIds: [] },
  ],
};

/**
 * A small physiotherapy practice in the Netherlands (decision 27): a booking page that takes card payments, patients'
 * data kept in the EU, and hosting that claims ISO/IEC 27001. Its findings are the consultant's own.
 */
const netherlandsPhysio: RolePlayedEngagement = {
  key: 'netherlands-physio',
  company: 'Lindenhof Physiotherapy',
  engagement: 'Online booking',
  findings: [
    {
      id: 'fd_booking',
      kind: 'functional-requirement',
      statement: 'Patients book an appointment online and pay by card when they book.',
      status: 'confirmed',
    },
    {
      id: 'fd_eu',
      kind: 'constraint',
      statement: 'Patients’ data stays in the EU.',
      status: 'confirmed',
    },
    {
      id: 'fd_iso',
      kind: 'security',
      statement: 'The hosting must hold ISO/IEC 27001 certification.',
      status: 'confirmed',
    },
  ],
  constraints: [
    { id: 'cn_nl_web', spec: { type: 'platforms', platforms: ['web'] }, findingIds: ['fd_booking'] },
    { id: 'cn_nl_works', spec: { type: 'works-in', country: 'NL' }, findingIds: ['fd_booking'] },
    { id: 'cn_nl_eu', spec: { type: 'data-stays-in', countries: [], groups: ['eu'] }, findingIds: ['fd_eu'] },
    // The finding asks it of the hosting alone, so the constraint names that part.
    {
      id: 'cn_nl_iso',
      spec: { type: 'compliance', compliance: 'iso-27001', part: 'hosting' },
      findingIds: ['fd_iso'],
    },
  ],
};

export const ROLE_PLAYED: readonly RolePlayedEngagement[] = [harbourBakery, karooFreight, netherlandsPhysio];

/** An engagement's constraints as the engine reads them. */
export const engineConstraints = (e: RolePlayedEngagement): EngineConstraint[] =>
  e.constraints.map(({ id, spec }) => ({ id, spec }));
