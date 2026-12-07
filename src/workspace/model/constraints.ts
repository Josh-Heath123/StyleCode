/**
 * An engagement's technical constraints (Workspace Phase 5, decisions 12 and 20). The consultant enters each from a
 * fixed list of types, links it to findings in the engagement's record or leaves it as their own, edits it and
 * deletes it. Every change is kept in its history, as a finding's is. Pure: each function returns a new workspace or
 * the reason it refuses, so the caller can make it an undoable step.
 *
 * Adding or changing a constraint checks what it names (a technology, a country, a group) against the catalogue.
 * Reading and saving check only its shape, so a client's file never goes read-only because a catalogue no longer has,
 * or doesn't yet have, something it names (ADR-0010); the engine then says it can't tell.
 */
import type { Catalogue } from '../../catalogue/types.ts';
import { COMPLIANCE, LANGUAGES, PARTS, SERVICE_PARTS } from '../../catalogue/vocabulary.ts';
import { isInRecord } from './findings.ts';
import {
  CONSTRAINT_PLATFORMS,
  CONSTRAINT_TYPES,
  type CompanyWorkspace,
  type Constraint,
  type ConstraintChange,
  type ConstraintSpec,
  type FindingStatus,
  type Timestamp,
} from './types.ts';
import { createId, fail, get, isNonEmptyText, ok, type Result } from './util.ts';

/** The most months a "still supported" constraint can count back: ten years. */
export const MAX_SUPPORTED_MONTHS = 120;

const COUNTRY = /^[A-Z]{2}$/;
/** A technology's or a group's id: lower case words joined by hyphens. */
const TECHNOLOGY = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const isList = (value: unknown): value is unknown[] => Array.isArray(value);
const unique = (list: unknown[]) => new Set(list).size === list.length;
const oneOf = (list: readonly string[], value: unknown): value is string => typeof value === 'string' && list.includes(value);

/** The fields each type has besides `type`, so a stray field is refused. */
const FIELDS: Record<ConstraintSpec['type'], readonly string[]> = {
  platforms: ['platforms'],
  offline: [],
  'data-stays-in': ['countries', 'groups'],
  'works-in': ['country'],
  compliance: ['compliance'],
  licence: ['licence'],
  'hosting-model': ['model'],
  'team-languages': ['languages'],
  'integrates-with': ['technology'],
  'must-use': ['technology', 'part'],
  'must-not-use': ['technology'],
  supported: ['months'],
};
/** Fields a type may leave out. */
const OPTIONAL: Partial<Record<ConstraintSpec['type'], readonly string[]>> = { compliance: ['part'] };

/**
 * What's wrong with a constraint's spec, or null. Without a catalogue, only the shape is checked, as reading and saving
 * do; with one, as adding or changing does, every technology, country and group it names must be in it, and a
 * must-use part must be one the technology fills.
 */
export function specProblem(spec: unknown, catalogue?: Catalogue): string | null {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) return 'A constraint needs a type.';
  const s = spec as Record<string, unknown>;
  if (!oneOf(CONSTRAINT_TYPES, s.type)) return 'A constraint has an unknown type.';
  const type = s.type as ConstraintSpec['type'];
  const extra = Object.keys(s).filter((k) => k !== 'type' && !FIELDS[type].includes(k) && !OPTIONAL[type]?.includes(k));
  if (extra.length) return `A constraint has a field it doesn't use: ${extra.join(', ')}.`;
  for (const field of FIELDS[type]) if (!(field in s)) return `A constraint is missing its ${field}.`;

  const country = (code: unknown) =>
    typeof code === 'string' && COUNTRY.test(code) && (!catalogue || catalogue.countries.codes.includes(code));
  const technology = (id: unknown) =>
    typeof id === 'string' && TECHNOLOGY.test(id) && (!catalogue || catalogue.technologies.some((t) => t.id === id));

  switch (type) {
    case 'platforms':
      if (!isList(s.platforms) || !s.platforms.length) return 'Choose at least one platform.';
      if (!s.platforms.every((p) => oneOf(CONSTRAINT_PLATFORMS, p)) || !unique(s.platforms))
        return 'A platform constraint names each of web, Android and iOS at most once.';
      return null;
    case 'offline':
      return null;
    case 'data-stays-in': {
      if (!isList(s.countries) || !isList(s.groups)) return 'Name the countries or groups as lists.';
      if (!s.countries.length && !s.groups.length) return 'Choose at least one country or group.';
      if (!s.countries.every(country) || !unique(s.countries))
        return 'Each country is an ISO 3166-1 code in the catalogue, named once.';
      const groups = catalogue?.groups.map((g) => g.id);
      if (
        !s.groups.every((g) => typeof g === 'string' && TECHNOLOGY.test(g) && (!groups || groups.includes(g))) ||
        !unique(s.groups)
      )
        return 'Each group is one of the catalogue’s, named once.';
      return null;
    }
    case 'works-in':
      return country(s.country) ? null : 'Choose a country: an ISO 3166-1 code in the catalogue.';
    case 'compliance':
      if (!oneOf(COMPLIANCE, s.compliance)) return 'Choose a compliance claim from the catalogue’s list.';
      return s.part === undefined || oneOf(SERVICE_PARTS, s.part)
        ? null
        : 'A compliance claim is asked of a part that runs as a service: hosting, a database, sign-in, reporting or an integration.';
    case 'licence':
      return oneOf(['open-source', 'no-strong-copyleft'], s.licence) ? null : 'Choose open source only, or no strong copyleft.';
    case 'hosting-model':
      return oneOf(['self-hosted', 'managed'], s.model) ? null : 'Choose self-hosted only, or managed services only.';
    case 'team-languages':
      if (!isList(s.languages) || !s.languages.length) return 'Choose at least one language.';
      return s.languages.every((l) => oneOf(LANGUAGES, l)) && unique(s.languages)
        ? null
        : 'Each language is one of the catalogue’s, named once.';
    case 'integrates-with':
    case 'must-not-use':
      return technology(s.technology) ? null : 'Choose a technology in the catalogue.';
    case 'must-use': {
      if (!technology(s.technology)) return 'Choose a technology in the catalogue.';
      if (!oneOf(PARTS, s.part)) return 'Choose the part it fills.';
      const tech = catalogue?.technologies.find((t) => t.id === s.technology);
      if (tech && !tech.parts.includes(s.part as never)) return `${tech.name} doesn’t fill that part, in the catalogue.`;
      return null;
    }
    case 'supported':
      return Number.isInteger(s.months) && (s.months as number) >= 1 && (s.months as number) <= MAX_SUPPORTED_MONTHS
        ? null
        : `Give a whole number of months, from 1 to ${MAX_SUPPORTED_MONTHS}.`;
  }
}

/** A spec with its lists in a fixed order, so two that ask the same thing are equal. */
export function normalSpec(spec: ConstraintSpec): ConstraintSpec {
  const sorted = (list: string[]) => [...list].sort();
  switch (spec.type) {
    case 'platforms':
      return { ...spec, platforms: CONSTRAINT_PLATFORMS.filter((p) => spec.platforms.includes(p)) };
    case 'data-stays-in':
      return { ...spec, countries: sorted(spec.countries), groups: sorted(spec.groups) };
    case 'team-languages':
      return { ...spec, languages: LANGUAGES.filter((l) => spec.languages.includes(l)) };
    default:
      return spec;
  }
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** An engagement's constraints, oldest first. */
export function constraintsOf(ws: CompanyWorkspace, engagementId: string): Constraint[] {
  return Object.values(ws.constraints)
    .filter((c) => c.engagementId === engagementId)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : 1));
}

/** What's wrong with linking these findings to a constraint of this engagement, or null. */
function findingsProblem(ws: CompanyWorkspace, engagementId: string, findingIds: readonly string[]): string | null {
  if (!unique([...findingIds])) return 'A finding is linked twice.';
  for (const id of findingIds) {
    const finding = get(ws.findings, id);
    if (!finding || finding.engagementId !== engagementId) return 'A linked finding isn’t in this engagement’s record.';
    if (!isInRecord(finding)) return 'A finding still waiting for review can’t be linked. Accept it first.';
  }
  return null;
}

/** What's wrong with a constraint that asks what another of the engagement's already asks, or null. */
function duplicateProblem(ws: CompanyWorkspace, engagementId: string, spec: ConstraintSpec, exceptId?: string): string | null {
  const twin = constraintsOf(ws, engagementId).find((c) => c.id !== exceptId && same(c.spec, spec));
  return twin ? 'This engagement has that constraint already.' : null;
}

export interface NewConstraint {
  engagementId: string;
  spec: ConstraintSpec;
  /** Findings in the engagement's record; none for the consultant's own. */
  findingIds: string[];
}

/** Enters a constraint (decision 12). Returns the workspace and the new constraint's id. */
export function addConstraint(
  ws: CompanyWorkspace,
  input: NewConstraint,
  consultant: string,
  at: Timestamp,
  catalogue: Catalogue,
): Result<{ workspace: CompanyWorkspace; id: string }> {
  if (!get(ws.engagements, input.engagementId)) return fail('The engagement does not exist.');
  if (!isNonEmptyText(consultant)) return fail('Set your name in Settings first.');
  const problem = specProblem(input.spec, catalogue);
  if (problem) return fail(problem);
  const spec = normalSpec(input.spec);
  const findingIds = [...input.findingIds];
  const linkProblem = findingsProblem(ws, input.engagementId, findingIds) ?? duplicateProblem(ws, input.engagementId, spec);
  if (linkProblem) return fail(linkProblem);
  const id = createId('cn');
  const constraint: Constraint = {
    id,
    engagementId: input.engagementId,
    spec,
    findingIds,
    created: { spec, findingIds, by: consultant },
    history: [],
    createdAt: at,
    updatedAt: at,
  };
  return ok({ workspace: { ...ws, constraints: { ...ws.constraints, [id]: constraint } }, id });
}

/** Changes a constraint's spec or its findings, adding a history entry for each that changes. */
export function editConstraint(
  ws: CompanyWorkspace,
  id: string,
  edits: { spec?: ConstraintSpec; findingIds?: string[] },
  consultant: string,
  at: Timestamp,
  catalogue: Catalogue,
): Result<CompanyWorkspace> {
  const constraint = get(ws.constraints, id);
  if (!constraint) return fail('The constraint does not exist.');
  if (!isNonEmptyText(consultant)) return fail('Set your name in Settings first.');
  const changes: ConstraintChange[] = [];
  let next: Constraint = constraint;
  if (edits.spec !== undefined) {
    // An unchanged spec isn't checked against the catalogue: one naming what this catalogue no longer has can still
    // have its findings changed (ADR-0010).
    const shape = specProblem(edits.spec);
    if (shape) return fail(shape);
    const unchanged = same(normalSpec(edits.spec), constraint.spec);
    const problem = unchanged ? null : specProblem(edits.spec, catalogue);
    if (problem) return fail(problem);
    const spec = normalSpec(edits.spec);
    if (!unchanged) {
      const twin = duplicateProblem(ws, constraint.engagementId, spec, id);
      if (twin) return fail(twin);
      changes.push({ field: 'spec', from: constraint.spec, to: spec, by: consultant, at });
      next = { ...next, spec };
    }
  }
  if (edits.findingIds !== undefined) {
    const findingIds = [...edits.findingIds];
    const problem = findingsProblem(ws, constraint.engagementId, findingIds);
    if (problem) return fail(problem);
    if (!same(findingIds, constraint.findingIds)) {
      changes.push({ field: 'findingIds', from: constraint.findingIds, to: findingIds, by: consultant, at });
      next = { ...next, findingIds };
    }
  }
  if (!changes.length) return fail('Nothing was changed.');
  next = { ...next, history: [...constraint.history, ...changes], updatedAt: at };
  return ok({ ...ws, constraints: { ...ws.constraints, [id]: next } });
}

/** Deletes a constraint. The page asks first (decision 12), as it does for a finding. */
export function removeConstraint(ws: CompanyWorkspace, id: string): Result<CompanyWorkspace> {
  if (!get(ws.constraints, id)) return fail('The constraint does not exist.');
  const constraints = { ...ws.constraints };
  delete constraints[id];
  return ok({ ...ws, constraints });
}

/** The order of a finding's status, from the strongest (decision 12): confirmed, assumption, suggested, unresolved. */
export const STATUS_STRENGTH: readonly FindingStatus[] = ['confirmed', 'assumption', 'suggested', 'unresolved'];

/**
 * How settled a constraint is (decision 12): the weakest status among its findings, and whether one is an
 * assumption; or the consultant's own, with no finding; or resting on findings that have all since been deleted.
 */
export type Standing =
  { kind: 'findings'; weakest: FindingStatus; restsOnAssumption: boolean } | { kind: 'own' } | { kind: 'findings-deleted' };

export function standing(ws: CompanyWorkspace, constraint: Constraint): Standing {
  const statuses = constraint.findingIds.flatMap((id) => {
    const finding = get(ws.findings, id);
    return finding ? [finding.status] : [];
  });
  if (!statuses.length) {
    // Its findings were deleted when the last change to them was StyleCode's, not the consultant's.
    const last = constraint.history.filter((c) => c.field === 'findingIds').at(-1);
    return last?.by === null ? { kind: 'findings-deleted' } : { kind: 'own' };
  }
  const weakest = statuses.reduce((a, b) => (STATUS_STRENGTH.indexOf(b) > STATUS_STRENGTH.indexOf(a) ? b : a));
  return { kind: 'findings', weakest, restsOnAssumption: statuses.includes('assumption') };
}
