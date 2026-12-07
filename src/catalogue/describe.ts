import type { CountryCode, Fact, Technology } from './types.ts';
import {
  INTEGRATION_PARTS,
  LICENCES,
  PARTS,
  type Compliance,
  type FactKind,
  type Language,
  type Part,
  type Platform,
  type Runtime,
} from './vocabulary.ts';

/**
 * The catalogue in words, for the Technologies page (Workspace Phase 5, WP4). Pure: plain English for each part, kind
 * and value, so the page shows "C#" and "Works offline: partly", not the stored ids.
 */

export const PART_LABEL: Record<Part, string> = {
  'web-front-end': 'Web front end',
  'mobile-app': 'Mobile app',
  'back-end': 'Back end',
  database: 'Database',
  hosting: 'Hosting',
  authentication: 'Authentication',
  payments: 'Payments',
  accounting: 'Accounting',
  messaging: 'Messaging',
  email: 'Email',
  'data-reporting': 'Data and reporting',
};

/** The page's groups: each part on its own, with payments to email under "Integrations" (decision 6). */
export const PART_GROUPS: { title: string; parts: Part[] }[] = [
  ...PARTS.filter((p) => !INTEGRATION_PARTS.includes(p) && p !== 'data-reporting').map((p) => ({
    title: PART_LABEL[p],
    parts: [p],
  })),
  { title: 'Integrations', parts: [...INTEGRATION_PARTS] },
  { title: PART_LABEL['data-reporting'], parts: ['data-reporting'] },
];

export const KIND_LABEL: Record<FactKind, string> = {
  licence: 'Licence',
  offering: 'Open source or paid',
  languages: 'Languages',
  runtimes: 'Runtimes',
  platforms: 'Platforms',
  offline: 'Works offline',
  'self-hostable': 'Self-hostable',
  'managed-service': 'Managed service',
  regions: 'Where it stores data',
  'available-in': 'Where a business can use it',
  compliance: 'Compliance',
  'host-runtimes': 'Runtimes it hosts',
  'host-databases': 'Databases it offers',
  sdks: 'SDKs and API',
  requires: 'Requires',
  support: 'Support',
};

/** Facts about place or compliance, which carry the "not legal advice" line (decision 2). */
export const LEGAL_KINDS: ReadonlySet<FactKind> = new Set(['regions', 'available-in', 'compliance']);

export const LANGUAGE: Record<Language, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  csharp: 'C#',
  python: 'Python',
  php: 'PHP',
  java: 'Java',
  kotlin: 'Kotlin',
  swift: 'Swift',
  dart: 'Dart',
  go: 'Go',
  ruby: 'Ruby',
};

const RUNTIME: Record<Runtime, string> = {
  node: 'Node.js',
  dotnet: '.NET',
  python: 'Python',
  php: 'PHP',
  jvm: 'Java virtual machine',
  go: 'Go',
  ruby: 'Ruby',
  browser: 'Web browser',
  android: 'Android',
  ios: 'iOS',
  container: 'Containers',
};

export const PLATFORM: Record<Platform, string> = {
  web: 'Web',
  android: 'Android',
  ios: 'iOS',
  linux: 'Linux',
  windows: 'Windows',
  macos: 'macOS',
  serverless: 'Serverless',
};

export const COMPLIANCE_LABEL: Record<Compliance, string> = {
  'iso-27001': 'ISO/IEC 27001 certification',
  'soc2-type2': 'SOC 2 Type II report',
  'pci-dss-l1-service-provider': 'PCI DSS Level 1 service provider',
  'hipaa-baa': 'HIPAA business associate agreement',
};

const regionNames = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'code' });

/** A country's name in English, from its ISO code: "ZA" is South Africa. */
export function countryName(code: CountryCode): string {
  return regionNames.of(code) ?? code;
}

/**
 * Countries whose English name takes "the" in a sentence: "works in the Netherlands". Island groups whose name ends in
 * "Islands" take it too, and are found by their name.
 */
const TAKES_THE = new Set([
  'AE', // the United Arab Emirates
  'BS', // the Bahamas
  'CF', // the Central African Republic
  'DO', // the Dominican Republic
  'GB', // the United Kingdom
  'GM', // the Gambia
  'KM', // the Comoros
  'MV', // the Maldives
  'NL', // the Netherlands
  'PH', // the Philippines
  'SC', // the Seychelles
  'US', // the United States
  'VA', // the Vatican City
]);

/** A country's name as it reads in a sentence: "the Netherlands", "South Africa". */
export function countryInText(code: CountryCode): string {
  const name = countryName(code);
  return TAKES_THE.has(code) || / Islands$/.test(name) ? `the ${name}` : name;
}

/** "a, b and c". */
export function listInWords(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Countries by name, in alphabetical order. */
export function countriesInWords(codes: CountryCode[]): string {
  return listInWords(codes.map(countryName).sort((a, b) => a.localeCompare(b, 'en')));
}

/**
 * A fact's regions by country, the countries in alphabetical order and each country's regions as the source lists them.
 * A country whose one region has the country's own name ("Germany" in Germany) has no regions listed, so it reads as
 * the country alone, not "Germany: Germany".
 */
export function regionsByCountry(regions: { country: CountryCode; region: string }[]): { country: string; regions: string[] }[] {
  const by = new Map<string, string[]>();
  for (const r of regions) by.set(r.country, [...(by.get(r.country) ?? []), r.region]);
  return [...by.entries()]
    .map(([code, names]) => {
      const country = countryName(code);
      return { country, regions: names.length === 1 && names[0] === country ? [] : names };
    })
    .sort((a, b) => a.country.localeCompare(b.country, 'en'));
}

/** "1 region", "43 regions in 22 countries". */
export function regionsSummary(regions: { country: CountryCode }[]): string {
  const countries = new Set(regions.map((r) => r.country)).size;
  const n = regions.length;
  return `${n} ${n === 1 ? 'region' : 'regions'} in ${countries} ${countries === 1 ? 'country' : 'countries'}`;
}

/**
 * A fact's value in one line of plain words, for the kinds that fit one line. Regions, compliance and the
 * references to other technologies are laid out by the page itself, with the words below.
 */
export function valueInWords(
  fact: Fact,
  {
    nameOf = (id: string) => id,
    day = (date: string) => date,
  }: { nameOf?: (id: string) => string; day?: (date: string) => string } = {},
): string {
  switch (fact.kind) {
    case 'licence':
      if (fact.value === 'proprietary') return 'Proprietary';
      return LICENCES[fact.value].strongCopyleft ? `${fact.value}, a strong copyleft licence` : fact.value;
    case 'offering':
      return fact.value === 'open-source' ? 'Open source' : 'Paid service';
    case 'languages':
      return listInWords(fact.value.map((l) => LANGUAGE[l]));
    case 'runtimes':
    case 'host-runtimes':
      return listInWords(fact.value.map((r) => RUNTIME[r]));
    case 'platforms':
      return listInWords(fact.value.map((p) => PLATFORM[p]));
    case 'offline':
      return { yes: 'Yes', partly: 'Partly', no: 'No' }[fact.value];
    case 'self-hostable':
    case 'managed-service':
      return fact.value ? 'Yes' : 'No';
    case 'regions':
      return regionsSummary(fact.value);
    case 'available-in':
      return 'countries' in fact.value
        ? countriesInWords(fact.value.countries)
        : `Everywhere except ${countriesInWords(fact.value.everywhereExcept)}`;
    case 'compliance': {
      const { held, notHeld } = fact.value;
      const parts = [];
      if (held.length) parts.push(`Holds: ${listInWords(held.map((c) => COMPLIANCE_LABEL[c]))}`);
      if (notHeld.length) parts.push(`Says it doesn’t hold: ${listInWords(notHeld.map((c) => COMPLIANCE_LABEL[c]))}`);
      return parts.join('. ');
    }
    case 'host-databases':
      return listInWords(fact.value.map(nameOf));
    case 'sdks': {
      const sdks = fact.value.languages.length
        ? `Official SDKs for ${listInWords(fact.value.languages.map((l) => LANGUAGE[l]))}`
        : 'No official SDK';
      return `${sdks}. ${fact.value.httpsApi ? 'An HTTPS API any back end can use' : 'No HTTPS API documented'}`;
    }
    case 'requires':
      return listInWords(
        fact.value.map((r) => ('technology' in r ? nameOf(r.technology) : `a ${PART_LABEL[r.part].toLowerCase()}`)),
      );
    case 'support': {
      const { latestRelease, endOfSupport } = fact.value;
      const latest = `Latest release ${latestRelease.version}, on ${day(latestRelease.date)}`;
      return endOfSupport ? `${latest}. Supported until ${day(endOfSupport)}` : latest;
    }
  }
}

/** The technologies in a group's parts, in the catalogue's own order, each once. */
export function technologiesIn(technologies: Technology[], parts: Part[]): Technology[] {
  return technologies.filter((t) => t.parts.some((p) => parts.includes(p)));
}
