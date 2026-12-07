/**
 * The rules engine (Workspace Phase 5, decisions 10, 13, 14, 22, 27 and 29; ADR-0011). Pure TypeScript, no React or
 * DOM: `evaluate(catalogue, constraints)` gives, for each part and each technology that fills it, "fits", "doesn't
 * fit" or "can't tell", with each rule applied and the facts it used. The same inputs always give the same output,
 * sorted. Nothing is inferred: a fact a rule needs that the catalogue doesn't have is "can't tell" (decision 10), and
 * one kind of fact never stands in for another (a region doesn't mean a business can buy there, nor the reverse).
 * Places are ISO codes only; the page names them.
 */
import type { Catalogue, CountryCode, Fact, Technology, TechnologyId } from '../catalogue/types.ts';
import { LICENCES, PARTS, SERVICE_PARTS, type FactKind, type Part } from '../catalogue/vocabulary.ts';
import type { ConstraintSpec, ConstraintType, Provenance } from '../workspace/model/types.ts';

/** The engine's name and version, recorded with every result (decision 14). The version changes with any rule. */
export const ENGINE = { name: 'StyleCode rules engine', version: '1.1.0' } as const;

export type Verdict = 'fits' | 'doesnt-fit' | 'cant-tell';
/** From the best to the worst: an option's verdict is its worst check's. */
export const VERDICTS: readonly Verdict[] = ['fits', 'cant-tell', 'doesnt-fit'];

/** A constraint as the engine reads it: its id, so a result can name it, and what it asks. */
export interface EngineConstraint {
  id: string;
  spec: ConstraintSpec;
}

/** A fact a rule read, or needed and didn't find: a technology's fact of one kind. */
export interface FactRef {
  technology: TechnologyId;
  kind: FactKind;
}

/**
 * How a service was judged for a place or compliance rule: as the host itself, as the vendor's managed service, or
 * self-hosted, where its data and claims are its host's.
 */
export type Way = 'host' | 'managed' | 'self';

/** One rule applied to one option for one constraint. */
export interface Check {
  constraintId: string;
  rule: RuleId;
  verdict: Verdict;
  /** The way it was judged, for the place and compliance rules. */
  way: Way | null;
  /**
   * The values that decided it, as codes: the platforms, countries (`ZA`, or `ZA:Johannesburg` for a region),
   * languages, compliance, licence, offline value or release date the rule matched or missed.
   */
  values: string[];
  /** Facts the rule read. */
  facts: FactRef[];
  /** Facts the rule needed and the catalogue doesn't have: why it can't tell. */
  missing: FactRef[];
  /** Groups of countries the rule expanded (`eu`), each from `catalogue/groups`. */
  groups: string[];
  /**
   * What the constraint names that this catalogue doesn't have (a technology's or a group's id, a country's code):
   * removed since it was entered, or entered with a newer catalogue. Such a check can't tell (ADR-0010).
   */
  unknown: string[];
}

export interface OptionResult {
  technology: TechnologyId;
  verdict: Verdict;
  /** Every rule that applies to it, in the constraints' order. None: no constraint applies, so it fits. */
  checks: Check[];
}

export interface PartResult {
  part: Part;
  /** Fits first, then can't tell, then doesn't fit; in the catalogue's own order within each. */
  options: OptionResult[];
}

export interface Evaluation {
  provenance: Extract<Provenance, { kind: 'calculated' }>;
  /** The catalogue's date, the day "still supported" counts back from. */
  catalogueDate: string;
  /** The constraints in the order they were applied. */
  constraintIds: string[];
  parts: PartResult[];
}

// ---------------------------------------------------------------------------
// The rules: one per constraint type, each with a stable id and one line in plain words (decision 13)
// ---------------------------------------------------------------------------

export const RULES = [
  {
    id: 'R-PLATFORMS',
    type: 'platforms',
    description: 'A web front end runs on the web, and a mobile app on at least one of the phones asked for, by its platforms.',
  },
  {
    id: 'R-OFFLINE',
    type: 'offline',
    description: 'A front end or mobile app works offline: yes fits, partly can’t tell, no doesn’t fit.',
  },
  {
    id: 'R-DATA-STAYS-IN',
    type: 'data-stays-in',
    description:
      'Hosting, or a service as the vendor runs it, has a region in a country named; a self-hosted service keeps data with its host.',
  },
  {
    id: 'R-WORKS-IN',
    type: 'works-in',
    description:
      'Hosting, or a service as the vendor runs it, is offered in the business’s country; a self-hosted one needs no sign-up.',
  },
  {
    id: 'R-COMPLIANCE',
    type: 'compliance',
    description:
      'Hosting, or a service as the vendor runs it, claims the compliance named, in every service part or only the part named; one its own pages say it doesn’t hold doesn’t fit; a self-hosted one leaves it to its host.',
  },
  {
    id: 'R-LICENCE',
    type: 'licence',
    description: 'Open source only: an OSI-approved licence. No strong copyleft: a licence that isn’t strong copyleft.',
  },
  {
    id: 'R-HOSTING-MODEL',
    type: 'hosting-model',
    description:
      'Self-hosted only: a database, sign-in or reporting service can be self-hosted. Managed only: it’s a managed service.',
  },
  {
    id: 'R-TEAM-LANGUAGES',
    type: 'team-languages',
    description: 'A front end, mobile app or back end is written in one of the team’s languages.',
  },
  {
    id: 'R-INTEGRATES-WITH',
    type: 'integrates-with',
    description:
      'A back end can work with the named technology: it has an HTTPS API, or an official SDK in the back end’s language.',
  },
  {
    id: 'R-MUST-USE',
    type: 'must-use',
    description: 'The named technology fills its part, so no other option for that part fits.',
  },
  {
    id: 'R-MUST-NOT-USE',
    type: 'must-not-use',
    description: 'The named technology doesn’t fit any part.',
  },
  {
    id: 'R-SUPPORTED',
    type: 'supported',
    description: 'A release in the months before the catalogue’s date, and not past its end of support.',
  },
] as const satisfies readonly { id: string; type: ConstraintType; description: string }[];
export type RuleId = (typeof RULES)[number]['id'];

const RULE_OF = Object.fromEntries(RULES.map((r) => [r.type, r.id])) as Record<ConstraintType, RuleId>;
const RULE_ORDER = new Map<string, number>(RULES.map((r, i) => [r.type, i]));

/** Parts whose code the team writes or builds in. */
const BUILT_PARTS: readonly Part[] = ['web-front-end', 'mobile-app', 'back-end'];
/** Parts "self-hosted or managed" is asked of. Hosting is where things run; the integrations are others' services. */
const HOSTABLE_PARTS: readonly Part[] = ['database', 'authentication', 'data-reporting'];
const MOBILE = ['android', 'ios'];

type FactOf<K extends FactKind> = Extract<Fact, { kind: K }>;
function fact<K extends FactKind>(tech: Technology, kind: K): FactOf<K> | undefined {
  return tech.facts.find((f): f is FactOf<K> => f.kind === kind);
}

/** What applies across the constraints: the ways a service may be judged, from any "self-hosted or managed". */
interface Context {
  catalogue: Catalogue;
  /** The hosting models asked for; empty when none is. */
  models: Set<'self-hosted' | 'managed'>;
}

type Partial_ = Omit<Check, 'constraintId' | 'rule'>;
const check = (verdict: Verdict, more: Partial<Partial_> = {}): Partial_ => ({
  verdict,
  way: null,
  values: [],
  facts: [],
  missing: [],
  groups: [],
  unknown: [],
  ...more,
});
const ref = (tech: Technology, kind: FactKind): FactRef => ({ technology: tech.id, kind });

/**
 * The ways a service may be judged: as the host (for hosting); as the vendor runs it, when it's a managed service; and
 * self-hosted, when it can be. A "self-hosted or managed" constraint closes the other way. With neither fact, there's
 * no way to judge it, and the missing facts say so.
 */
function waysOf(tech: Technology, part: Part, ctx: Context): { ways: Way[]; facts: FactRef[]; missing: FactRef[] } {
  if (part === 'hosting') return { ways: ['host'], facts: [], missing: [] };
  const managed = fact(tech, 'managed-service');
  const self = fact(tech, 'self-hostable');
  const facts = [...(managed ? [ref(tech, 'managed-service')] : []), ...(self ? [ref(tech, 'self-hostable')] : [])];
  const ways: Way[] = [];
  if (managed?.value && !ctx.models.has('self-hosted')) ways.push('managed');
  if (self?.value && !ctx.models.has('managed')) ways.push('self');
  const missing = !managed && !self ? [ref(tech, 'managed-service'), ref(tech, 'self-hostable')] : [];
  return { ways, facts, missing };
}

/**
 * A service rule over its ways: fits if any way fits; can't tell if none fits and one can't tell, or there's no way
 * to judge it; doesn't fit if every way doesn't. With no way left open by a "self-hosted or managed" constraint, the
 * rule doesn't apply: that constraint's own rule has already said it doesn't fit.
 */
function serviceRule(tech: Technology, part: Part, ctx: Context, judge: () => Partial_, self: () => Partial_): Partial_ | null {
  if (!SERVICE_PARTS.includes(part)) return null;
  const { ways, facts, missing } = waysOf(tech, part, ctx);
  if (missing.length) return check('cant-tell', { facts, missing });
  if (!ways.length) return null;
  const results = ways.map((way) => ({ ...(way === 'self' ? self() : judge()), way }));
  const chosen = results.find((r) => r.verdict === 'fits') ?? results.find((r) => r.verdict === 'cant-tell') ?? results[0];
  return { ...chosen, facts: [...facts, ...chosen.facts] };
}

/** The countries a place constraint names, with its groups' members. */
function placesOf(spec: Extract<ConstraintSpec, { type: 'data-stays-in' }>, catalogue: Catalogue): Set<CountryCode> {
  const places = new Set<CountryCode>(spec.countries);
  for (const id of spec.groups) for (const code of catalogue.groups.find((g) => g.id === id)?.members ?? []) places.add(code);
  return places;
}

/** The date `months` calendar months before `date`, the last day of a shorter month where needed. */
export function monthsBefore(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const total = y * 12 + (m - 1) - months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** What a constraint names that the catalogue doesn't have: technologies, countries and groups (ADR-0010). */
export function unknownNames(spec: ConstraintSpec, catalogue: Catalogue): string[] {
  const technology = (id: string) => (catalogue.technologies.some((t) => t.id === id) ? [] : [id]);
  const country = (code: string) => (catalogue.countries.codes.includes(code as CountryCode) ? [] : [code]);
  switch (spec.type) {
    case 'data-stays-in':
      return [...spec.groups.filter((id) => !catalogue.groups.some((g) => g.id === id)), ...spec.countries.flatMap(country)];
    case 'works-in':
      return country(spec.country);
    case 'integrates-with':
    case 'must-use':
    case 'must-not-use':
      return technology(spec.technology);
    default:
      return [];
  }
}

/**
 * Applies one constraint's rule to one technology in one part, or null when the rule doesn't apply there. Where the
 * rule applies and the constraint names something the catalogue doesn't have, it can't tell.
 */
function apply(spec: ConstraintSpec, unknown: readonly string[], tech: Technology, part: Part, ctx: Context): Partial_ | null {
  const result = applyRule(spec, tech, part, ctx);
  if (!result) return null;
  return unknown.length ? check('cant-tell', { unknown: [...unknown] }) : result;
}

function applyRule(spec: ConstraintSpec, tech: Technology, part: Part, ctx: Context): Partial_ | null {
  const { catalogue } = ctx;
  switch (spec.type) {
    case 'platforms': {
      const asked =
        part === 'web-front-end'
          ? spec.platforms.filter((p) => p === 'web')
          : part === 'mobile-app'
            ? spec.platforms.filter((p) => MOBILE.includes(p))
            : [];
      if (!asked.length) return null;
      const f = fact(tech, 'platforms');
      if (!f) return check('cant-tell', { missing: [ref(tech, 'platforms')] });
      const covered = asked.filter((p) => (f.value as string[]).includes(p));
      return covered.length
        ? check('fits', { values: covered, facts: [ref(tech, 'platforms')] })
        : check('doesnt-fit', { values: asked, facts: [ref(tech, 'platforms')] });
    }
    case 'offline': {
      if (part !== 'web-front-end' && part !== 'mobile-app') return null;
      const f = fact(tech, 'offline');
      if (!f) return check('cant-tell', { missing: [ref(tech, 'offline')] });
      const verdict: Verdict = f.value === 'yes' ? 'fits' : f.value === 'no' ? 'doesnt-fit' : 'cant-tell';
      return check(verdict, { values: [f.value], facts: [ref(tech, 'offline')] });
    }
    case 'data-stays-in': {
      const places = placesOf(spec, catalogue);
      return serviceRule(
        tech,
        part,
        ctx,
        () => {
          const f = fact(tech, 'regions');
          if (!f) return check('cant-tell', { missing: [ref(tech, 'regions')], groups: spec.groups });
          const inside = f.value.filter((r) => places.has(r.country)).map((r) => `${r.country}:${r.region}`);
          return check(inside.length ? 'fits' : 'doesnt-fit', {
            values: inside.length ? inside : [...places].sort(),
            facts: [ref(tech, 'regions')],
            groups: spec.groups,
          });
        },
        () => check('fits', { groups: spec.groups }),
      );
    }
    case 'works-in': {
      // Hosting and integrations always; another service when the vendor runs it.
      return serviceRule(
        tech,
        part,
        ctx,
        () => {
          const f = fact(tech, 'available-in');
          if (!f) return check('cant-tell', { missing: [ref(tech, 'available-in')], values: [spec.country] });
          const offered =
            'countries' in f.value ? f.value.countries.includes(spec.country) : !f.value.everywhereExcept.includes(spec.country);
          return check(offered ? 'fits' : 'doesnt-fit', { values: [spec.country], facts: [ref(tech, 'available-in')] });
        },
        () => check('fits', { values: [spec.country] }),
      );
    }
    case 'compliance': {
      if (spec.part !== undefined && spec.part !== part) return null;
      return serviceRule(
        tech,
        part,
        ctx,
        () => {
          const f = fact(tech, 'compliance');
          const claim = spec.compliance as FactOf<'compliance'>['value']['held'][number];
          if (!f) return check('cant-tell', { missing: [ref(tech, 'compliance')], values: [claim] });
          // Decision 29: claimed fits, stated as not held doesn't, anything else can't tell.
          const verdict: Verdict = f.value.held.includes(claim)
            ? 'fits'
            : f.value.notHeld.includes(claim)
              ? 'doesnt-fit'
              : 'cant-tell';
          return check(verdict, { values: [claim], facts: [ref(tech, 'compliance')] });
        },
        () => check('fits', { values: [spec.compliance] }),
      );
    }
    case 'licence': {
      const licence = fact(tech, 'licence');
      if (licence) {
        const l = LICENCES[licence.value];
        const ok = spec.licence === 'open-source' ? l.openSource : !l.strongCopyleft;
        return check(ok ? 'fits' : 'doesnt-fit', { values: [licence.value], facts: [ref(tech, 'licence')] });
      }
      // With no licence, "offered as open source" says it's open source; a paid service may be either.
      const offering = fact(tech, 'offering');
      if (spec.licence === 'open-source' && offering?.value === 'open-source')
        return check('fits', { values: ['open-source'], facts: [ref(tech, 'offering')] });
      return check('cant-tell', {
        missing: [ref(tech, 'licence')],
        facts: offering ? [ref(tech, 'offering')] : [],
        values: offering ? [offering.value] : [],
      });
    }
    case 'hosting-model': {
      if (!HOSTABLE_PARTS.includes(part)) return null;
      const kind = spec.model === 'self-hosted' ? 'self-hostable' : 'managed-service';
      const f = fact(tech, kind);
      if (!f) return check('cant-tell', { missing: [ref(tech, kind)] });
      return check(f.value ? 'fits' : 'doesnt-fit', { facts: [ref(tech, kind)] });
    }
    case 'team-languages': {
      if (!BUILT_PARTS.includes(part)) return null;
      const f = fact(tech, 'languages');
      if (!f) return check('cant-tell', { missing: [ref(tech, 'languages')] });
      const shared = f.value.filter((l) => spec.languages.includes(l));
      return shared.length
        ? check('fits', { values: shared, facts: [ref(tech, 'languages')] })
        : check('doesnt-fit', { values: f.value, facts: [ref(tech, 'languages')] });
    }
    case 'integrates-with': {
      if (part !== 'back-end') return null;
      const other = catalogue.technologies.find((t) => t.id === spec.technology);
      if (!other) return check('cant-tell', { unknown: [spec.technology] });
      const sdks = fact(other, 'sdks');
      if (!sdks) return check('cant-tell', { missing: [ref(other, 'sdks')] });
      if (sdks.value.httpsApi) return check('fits', { values: ['https-api'], facts: [ref(other, 'sdks')] });
      const languages = fact(tech, 'languages');
      if (!languages) return check('cant-tell', { missing: [ref(tech, 'languages')], facts: [ref(other, 'sdks')] });
      const shared = languages.value.filter((l) => sdks.value.languages.includes(l));
      return check(shared.length ? 'fits' : 'doesnt-fit', {
        values: shared,
        facts: [ref(other, 'sdks'), ref(tech, 'languages')],
      });
    }
    case 'must-use': {
      if (part !== spec.part) return null;
      return check(tech.id === spec.technology ? 'fits' : 'doesnt-fit', { values: [spec.technology] });
    }
    case 'must-not-use':
      return tech.id === spec.technology ? check('doesnt-fit', { values: [spec.technology] }) : null;
    case 'supported': {
      const support = fact(tech, 'support');
      if (!support) {
        // A service the vendor runs has no releases of its own to count.
        if (fact(tech, 'managed-service')?.value === true) return null;
        return check('cant-tell', { missing: [ref(tech, 'support')] });
      }
      const since = monthsBefore(catalogue.date, spec.months);
      const { latestRelease, endOfSupport } = support.value;
      const ok = latestRelease.date >= since && (!endOfSupport || endOfSupport >= catalogue.date);
      return check(ok ? 'fits' : 'doesnt-fit', {
        values: [latestRelease.date, ...(endOfSupport ? [endOfSupport] : [])],
        facts: [ref(tech, 'support')],
      });
    }
  }
}

const worst = (verdicts: Verdict[]): Verdict =>
  verdicts.reduce<Verdict>((a, b) => (VERDICTS.indexOf(b) > VERDICTS.indexOf(a) ? b : a), 'fits');

/** The constraints in a fixed order, whatever order they come in: by rule, then by what they ask, then by id. */
export function orderConstraints(constraints: readonly EngineConstraint[]): EngineConstraint[] {
  const key = (c: EngineConstraint) => JSON.stringify(c.spec);
  return [...constraints].sort(
    (a, b) =>
      (RULE_ORDER.get(a.spec.type) ?? 0) - (RULE_ORDER.get(b.spec.type) ?? 0) ||
      (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
}

/**
 * Every part, and every technology that fills it, against the constraints (decision 13). Pure and deterministic:
 * the same catalogue and constraints, in any order, give the same evaluation.
 */
export function evaluate(catalogue: Catalogue, constraints: readonly EngineConstraint[]): Evaluation {
  const ordered = orderConstraints(constraints);
  // What each constraint names that the catalogue doesn't have, worked out once.
  const unknown = new Map(ordered.map((c) => [c.id, unknownNames(c.spec, catalogue)]));
  const ctx: Context = {
    catalogue,
    models: new Set(ordered.flatMap((c) => (c.spec.type === 'hosting-model' ? [c.spec.model] : []))),
  };
  const position = new Map(catalogue.technologies.map((t, i) => [t.id, i]));
  const parts = PARTS.map((part): PartResult => {
    const options = catalogue.technologies
      .filter((tech) => tech.parts.includes(part))
      .map((tech): OptionResult => {
        const checks: Check[] = [];
        for (const c of ordered) {
          const result = apply(c.spec, unknown.get(c.id) ?? [], tech, part, ctx);
          if (result) checks.push({ constraintId: c.id, rule: RULE_OF[c.spec.type], ...result });
        }
        return { technology: tech.id, verdict: worst(checks.map((c) => c.verdict)), checks };
      })
      .sort(
        (a, b) =>
          VERDICTS.indexOf(a.verdict) - VERDICTS.indexOf(b.verdict) ||
          (position.get(a.technology) ?? 0) - (position.get(b.technology) ?? 0),
      );
    return { part, options };
  });
  return {
    provenance: { kind: 'calculated', engine: ENGINE.name, engineVersion: ENGINE.version, catalogueVersion: catalogue.version },
    catalogueDate: catalogue.date,
    constraintIds: ordered.map((c) => c.id),
    parts,
  };
}

/** How many options fit, can't tell and don't fit, over every part. */
export function verdictCounts(result: Evaluation): Record<Verdict, number> {
  const counts: Record<Verdict, number> = { fits: 0, 'cant-tell': 0, 'doesnt-fit': 0 };
  for (const part of result.parts) for (const o of part.options) counts[o.verdict] += 1;
  return counts;
}
