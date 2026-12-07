/**
 * The engine's results in plain words, for the Architecture page (Workspace Phase 5, decision 15). Pure: the engine
 * works on codes, and this names them, countries from their ISO codes with `Intl.DisplayNames` (decision 27).
 * "Fits" never says "recommended": it fits the constraints entered and the catalogue as it was checked.
 */
import {
  COMPLIANCE_LABEL,
  KIND_LABEL,
  LANGUAGE,
  PART_LABEL,
  countryInText,
  countryName,
  listInWords,
} from '../catalogue/describe.ts';
import type { Catalogue } from '../catalogue/types.ts';
import type { Compliance, Language, Part } from '../catalogue/vocabulary.ts';
import type { ConstraintSpec } from '../workspace/model/types.ts';
import type { Check, FactRef, RuleId, Verdict } from './engine.ts';

export const VERDICT_LABEL: Record<Verdict, string> = {
  fits: 'Fits',
  'doesnt-fit': 'Doesn’t fit',
  'cant-tell': 'Can’t tell',
};

/** Rules about where data is or where a business can buy, or about compliance: their results aren't legal advice (decision 2). */
export const LEGAL_RULES: ReadonlySet<RuleId> = new Set(['R-DATA-STAYS-IN', 'R-WORKS-IN', 'R-COMPLIANCE']);

const PLATFORM_WORD: Record<string, string> = { web: 'the web', android: 'Android', ios: 'iOS' };

/** "A", "A or B", "A, B or C". */
function listOr(items: string[]): string {
  return items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;
}

/** A constraint's places: its groups by their catalogue names, then its countries by name. */
function placesInWords(spec: Extract<ConstraintSpec, { type: 'data-stays-in' }>, catalogue: Catalogue): string {
  // Each group is a union or an area: "the European Union".
  const groups = spec.groups.map((id) => `the ${catalogue.groups.find((g) => g.id === id)?.name ?? id}`);
  const countries = [...spec.countries].sort((x, y) => countryName(x).localeCompare(countryName(y), 'en')).map(countryInText);
  return listOr([...groups, ...countries]);
}

const nameIn = (catalogue: Catalogue, id: string) => catalogue.technologies.find((t) => t.id === id)?.name ?? id;

/** What a constraint asks, in one line. */
export function constraintInWords(spec: ConstraintSpec, catalogue: Catalogue): string {
  switch (spec.type) {
    case 'platforms':
      return `Runs on ${listInWords(spec.platforms.map((p) => PLATFORM_WORD[p]))}`;
    case 'offline':
      return 'Works offline';
    case 'data-stays-in':
      return `Data stays in ${placesInWords(spec, catalogue)}`;
    case 'works-in':
      return `The business works in ${countryInText(spec.country)}`;
    case 'compliance': {
      const claim = COMPLIANCE_LABEL[spec.compliance as Compliance] ?? spec.compliance;
      return spec.part === undefined ? `Claims ${claim}` : `${PART_LABEL[spec.part as Part] ?? spec.part} claims ${claim}`;
    }
    case 'licence':
      return spec.licence === 'open-source' ? 'Open source only' : 'No strong copyleft licence';
    case 'hosting-model':
      return spec.model === 'self-hosted' ? 'Self-hosted only' : 'Managed services only';
    case 'team-languages':
      return `The team’s languages: ${listInWords(spec.languages.map((l) => LANGUAGE[l as Language] ?? l))}`;
    case 'integrates-with':
      return `Works with ${nameIn(catalogue, spec.technology)}`;
    case 'must-use':
      return `Uses ${nameIn(catalogue, spec.technology)} for ${PART_LABEL[spec.part as Part]?.toLowerCase() ?? spec.part}`;
    case 'must-not-use':
      return `Doesn’t use ${nameIn(catalogue, spec.technology)}`;
    case 'supported':
      return `A release in the last ${spec.months} ${spec.months === 1 ? 'month' : 'months'}`;
  }
}

/**
 * Missing facts, as the page says them: "The catalogue has no “Works offline” fact for React Native, so it can’t
 * tell." Never a possessive on a name, which reads badly after one ending in s ("Amazon Web Services").
 */
export function missingInWords(missing: readonly FactRef[], catalogue: Catalogue): string {
  const byTechnology = new Map<string, string[]>();
  for (const m of missing) byTechnology.set(m.technology, [...(byTechnology.get(m.technology) ?? []), `“${KIND_LABEL[m.kind]}”`]);
  const each = [...byTechnology].map(([id, kinds]) => `${listOr(kinds)} fact for ${nameIn(catalogue, id)}`);
  return `The catalogue has no ${listInWords(each)}, so it can’t tell.`;
}

/** What a constraint names that this catalogue doesn't have (ADR-0010): "“gone” is no longer in this catalogue". */
export function unknownNamesInWords(unknown: readonly string[]): string {
  const names = unknown.map((name) => `“${name}”`);
  return `${listInWords(names)} ${names.length === 1 ? 'is' : 'are'} no longer in this catalogue`;
}

/** Why a check can't tell, when its constraint names what this catalogue doesn't have. */
export function unknownInWords(unknown: readonly string[]): string {
  return `${unknownNamesInWords(unknown)}, so it can’t tell.`;
}

/**
 * Why a check came out as it did, in a sentence or two. `day` formats a calendar date for the page.
 */
export function checkInWords(
  check: Check,
  spec: ConstraintSpec,
  catalogue: Catalogue,
  day: (date: string) => string = (d) => d,
): string {
  if (check.unknown.length) return unknownInWords(check.unknown);
  if (check.missing.length) return missingInWords(check.missing, catalogue);
  const v = check.verdict;
  const managed = check.way === 'managed' ? 'As the vendor runs it, ' : '';
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  switch (spec.type) {
    case 'platforms': {
      const named = listInWords(check.values.map((p) => PLATFORM_WORD[p] ?? p));
      return v === 'fits' ? `It runs on ${named}.` : `Its platforms don’t include ${named}.`;
    }
    case 'offline':
      return check.values[0] === 'yes'
        ? 'It works offline.'
        : check.values[0] === 'no'
          ? 'It doesn’t work offline.'
          : 'It works offline only partly, so the catalogue can’t tell whether that’s enough. Its note says how.';
    case 'data-stays-in': {
      if (check.way === 'self')
        return 'It can be self-hosted, so its data stays with its host: the hosting option answers for that.';
      if (v === 'fits') {
        const regions = check.values.map((r) => {
          const [code, ...name] = r.split(':');
          // A region named as its country reads as the country alone, not "Germany (Germany)".
          const region = name.join(':');
          return region === countryName(code) ? countryInText(code) : `${region} (${countryName(code)})`;
        });
        return cap(`${managed}it has ${regions.length === 1 ? 'a region' : 'regions'} there: ${listInWords(regions)}.`);
      }
      return cap(`${managed}none of its regions is in ${placesInWords(spec, catalogue)}.`);
    }
    case 'works-in': {
      const country = countryInText(spec.country);
      if (check.way === 'self') return 'It can be self-hosted, so there’s nothing to sign up for.';
      return cap(v === 'fits' ? `${managed}it’s offered in ${country}.` : `${managed}it isn’t offered in ${country}.`);
    }
    case 'compliance': {
      const claim = COMPLIANCE_LABEL[spec.compliance as Compliance] ?? spec.compliance;
      if (check.way === 'self') return 'It can be self-hosted, so the claim is its host’s: the hosting option answers for that.';
      if (v === 'fits') return cap(`${managed}its own pages claim ${claim}.`);
      if (v === 'doesnt-fit') return cap(`${managed}its own pages say it doesn’t hold ${claim}.`);
      return cap(
        `${managed}its own pages, as the catalogue has them, neither claim ${claim} nor say it isn’t held, so it can’t tell.`,
      );
    }
    case 'licence': {
      const licence = check.values[0];
      if (check.facts.some((f) => f.kind === 'licence')) {
        if (spec.licence === 'open-source')
          return v === 'fits'
            ? `Its licence, ${licence}, is approved as open source.`
            : licence === 'proprietary'
              ? 'Its licence is proprietary.'
              : `Its licence, ${licence}, isn’t approved as open source.`;
        return v === 'fits' ? `Its licence, ${licence}, isn’t strong copyleft.` : `Its licence, ${licence}, is strong copyleft.`;
      }
      return 'It’s offered as open source.';
    }
    case 'hosting-model':
      if (spec.model === 'self-hosted') return v === 'fits' ? 'It can be self-hosted.' : 'It can’t be self-hosted.';
      return v === 'fits' ? 'It’s offered as a managed service.' : 'It isn’t offered as a managed service.';
    case 'team-languages': {
      const languages = listInWords(check.values.map((l) => LANGUAGE[l as Language] ?? l));
      return v === 'fits'
        ? `It’s written in ${languages}, which the team knows.`
        : `It’s written in ${languages}, none of them the team’s.`;
    }
    case 'integrates-with': {
      const other = nameIn(catalogue, spec.technology);
      if (check.values.includes('https-api')) return `${other} has an HTTPS API any back end can use.`;
      return v === 'fits'
        ? `${other} has an official SDK in ${listInWords(check.values.map((l) => LANGUAGE[l as Language] ?? l))}.`
        : `${other} has no HTTPS API, and no official SDK in its languages.`;
    }
    case 'must-use':
      return v === 'fits' ? 'It’s the one named for this part.' : `${nameIn(catalogue, spec.technology)} is named for this part.`;
    case 'must-not-use':
      return 'It’s named as not to be used.';
    case 'supported': {
      const [release, end] = check.values;
      if (v === 'fits') return `Its latest release was on ${day(release)}, within ${spec.months} months of the catalogue’s date.`;
      if (end && end < catalogue.date) return `Its support ended on ${day(end)}.`;
      return `Its latest release was on ${day(release)}, more than ${spec.months} months before the catalogue’s date.`;
    }
  }
}
