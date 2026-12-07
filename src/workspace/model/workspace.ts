import type { Catalogue } from '../../catalogue/types.ts';
import {
  ENTITY_MAPS,
  WORKSPACE_FORMAT,
  WORKSPACE_VERSION,
  type Company,
  type CompanyWorkspace,
  type Timestamp,
} from './types.ts';
import { createId, currentTimeZone, fail, isNonEmptyText, ok, type Result } from './util.ts';
import { validateWorkspace, type Problem } from './validate.ts';

/** Prefixes for new ids, so an id says what it is when it turns up in a log or a test. */
export const ID_PREFIX = {
  company: 'co',
  knowledge: 'kf',
  engagements: 'en',
  designs: 'de',
  sessions: 'se',
  participants: 'pa',
  consents: 'cr',
  amendment: 'am',
  transcripts: 'tr',
  segments: 'sg',
  notes: 'no',
  files: 'fi',
  findings: 'fd',
  relations: 're',
  constraints: 'cn',
  architectures: 'ar',
} as const;

/** A new, empty workspace for a company. */
export function createWorkspace(
  profile: Pick<Company, 'name'> & Partial<Omit<Company, 'id' | 'createdAt' | 'updatedAt'>>,
  at: Timestamp,
): CompanyWorkspace {
  const company: Company = {
    id: createId(ID_PREFIX.company),
    name: profile.name.trim(),
    industry: profile.industry ?? '',
    description: profile.description ?? '',
    existingSystems: profile.existingSystems ?? '',
    notes: profile.notes ?? '',
    createdAt: at,
    updatedAt: at,
  };
  return {
    format: WORKSPACE_FORMAT,
    version: WORKSPACE_VERSION,
    company,
    knowledge: {},
    engagements: {},
    designs: {},
    sessions: {},
    participants: {},
    consents: {},
    transcripts: {},
    segments: {},
    notes: {},
    files: {},
    findings: {},
    relations: {},
    constraints: {},
    architectures: {},
  };
}

/**
 * Whether a new company name is free: names must differ from every other
 * company's, ignoring case and surrounding spaces (MVP Q4).
 */
export function isCompanyNameFree(name: string, existing: readonly string[]): boolean {
  if (!isNonEmptyText(name)) return false;
  const key = name.trim().toLocaleLowerCase();
  return !existing.some((other) => other.trim().toLocaleLowerCase() === key);
}

/** The company profile fields the consultant edits (MVP story 1.1). */
export const PROFILE_FIELDS = ['name', 'industry', 'description', 'existingSystems', 'notes'] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];

/**
 * Changes the company's profile. The name is trimmed and can't be empty;
 * whether another company has it is checked by the caller, against every
 * company on disk (`isCompanyNameFree`). Returns the same workspace when
 * nothing changes, so no empty step is recorded.
 */
export function editCompany(
  ws: CompanyWorkspace,
  changes: Partial<Record<ProfileField, string>>,
  at: Timestamp,
): Result<CompanyWorkspace> {
  const next = { ...ws.company };
  let changed = false;
  for (const field of PROFILE_FIELDS) {
    const value = changes[field];
    if (value === undefined) continue;
    const text = field === 'name' ? value.trim() : value;
    if (field === 'name' && !text) return fail('Give the company a name.');
    if (text === next[field]) continue;
    next[field] = text;
    changed = true;
  }
  if (!changed) return ok(ws);
  return ok({ ...ws, company: { ...next, updatedAt: at } });
}

/**
 * The result of reading a workspace.
 * - `editable`: valid, and can be changed and saved.
 * - `read-only`: it has problems. It opens so the consultant can still see the
 *   client's data, with the problems listed, but it can't be saved until they
 *   are fixed. Entries that aren't readable at all are left out of the view
 *   and listed as problems; the file itself is untouched.
 * - refused (`ok: false`): not a workspace, from a newer version, or missing
 *   its company or a whole section, so there is nothing safe to show.
 */
export type ParseWorkspaceResult =
  | { ok: true; access: 'editable'; workspace: CompanyWorkspace; problems: [] }
  | { ok: true; access: 'read-only'; workspace: CompanyWorkspace; problems: Problem[] }
  | { ok: false; error: string };

/**
 * Brings a workspace from an older version up to this one, one version at a
 * time (DOMAIN-MODEL.md, "Versioning"). Entries it can't read are left as
 * they are, for the checks to report.
 *
 * - 1 to 2: each session gets `timeZone`, the computer's zone at migration
 *   (the zone it was most likely created in). The `txt` source format needs
 *   no change.
 * - 2 to 3: each company fact gets a status: its source finding's, if that is
 *   still there, otherwise "suggested", which claims nothing was agreed.
 * - 3 to 4: each session gets an empty list of deleted recordings, and each
 *   segment an empty list of unsure words. Version 3 had no way to add audio,
 *   so there is nothing else to bring over.
 */
/** Maps each object in a record, leaving anything that isn't one as it is. */
function mapRecord(value: unknown, map: (item: Record<string, unknown>) => unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
  return Object.fromEntries(
    Object.entries(value).map(([id, item]) => [
      id,
      item && typeof item === 'object' && !Array.isArray(item) ? map(item as Record<string, unknown>) : item,
    ]),
  );
}

function migrate(raw: Record<string, unknown>, timeZone: string): Record<string, unknown> {
  let ws = raw;
  if (ws.version === 1) {
    const sessions = ws.sessions;
    ws = {
      ...ws,
      version: 2,
      sessions:
        sessions && typeof sessions === 'object' && !Array.isArray(sessions)
          ? Object.fromEntries(
              Object.entries(sessions as Record<string, unknown>).map(([id, s]) => [
                id,
                s && typeof s === 'object' && !Array.isArray(s) && !('timeZone' in s) ? { ...s, timeZone } : s,
              ]),
            )
          : sessions,
      // Facts keep the sessions their statement came from: in version 1, those their quotes name.
      knowledge: mapRecord(ws.knowledge, (fact) => {
        const source = fact.source as Record<string, unknown> | null | undefined;
        if (!source || typeof source !== 'object' || 'sessionIds' in source || !Array.isArray(source.quotes)) return fact;
        const ids = source.quotes.map((q: { sessionId?: unknown } | null) => q?.sessionId).filter((x) => typeof x === 'string');
        return { ...fact, source: { ...source, sessionIds: [...new Set(ids)] } };
      }),
    };
  }
  if (ws.version === 2) {
    const findings = (ws.findings && typeof ws.findings === 'object' ? ws.findings : {}) as Record<string, unknown>;
    ws = {
      ...ws,
      version: 3,
      knowledge: mapRecord(ws.knowledge, (fact) => {
        if ('status' in fact) return fact;
        const source = fact.source as { findingId?: unknown } | null | undefined;
        const id = source?.findingId;
        const finding = typeof id === 'string' && Object.prototype.hasOwnProperty.call(findings, id) ? findings[id] : undefined;
        const status = (finding as { status?: unknown } | undefined)?.status;
        return { ...fact, status: typeof status === 'string' ? status : 'suggested' };
      }),
    };
  }
  if (ws.version === 3) {
    ws = {
      ...ws,
      version: 4,
      sessions: mapRecord(ws.sessions, (s) => ('deletedRecordings' in s ? s : { ...s, deletedRecordings: [] })),
      segments: mapRecord(ws.segments, (s) => ('unsureWords' in s ? s : { ...s, unsureWords: [] })),
    };
  }
  if (ws.version === 4) {
    // Version 5 keeps why an AI run stopped part-way; nothing had stopped that way before.
    ws = { ...ws, version: 5, sessions: mapRecord(ws.sessions, (s) => ('aiStop' in s ? s : { ...s, aiStop: null })) };
  }
  if (ws.version === 5) ws = toVersion6(ws);
  if (ws.version === 6) ws = toVersion7(ws);
  return ws;
}

/**
 * Version 6 (Workspace Phase 4, decisions 13 and 22):
 * - every consent record's `told` gains `aiDesign`, not told: no wording before draft-2 had it. Amendments list only
 *   what was newly told, so they are left as they are;
 * - a company fact's source gains its engagement: its finding's, or else the one its sessions belong to (when they all
 *   belong to one), or else none.
 */
function toVersion6(ws: Record<string, unknown>): Record<string, unknown> {
  const findings = (ws.findings && typeof ws.findings === 'object' ? ws.findings : {}) as Record<string, unknown>;
  const sessions = (ws.sessions && typeof ws.sessions === 'object' ? ws.sessions : {}) as Record<string, unknown>;
  const engagementOf = (map: Record<string, unknown>, id: unknown): string | null => {
    const entry = typeof id === 'string' && Object.prototype.hasOwnProperty.call(map, id) ? map[id] : undefined;
    const engagementId = (entry as { engagementId?: unknown } | undefined)?.engagementId;
    return typeof engagementId === 'string' ? engagementId : null;
  };
  return {
    ...ws,
    version: 6,
    consents: mapRecord(ws.consents, (c) => {
      const told = c.told as Record<string, unknown> | null | undefined;
      if (!told || typeof told !== 'object' || Array.isArray(told) || 'aiDesign' in told) return c;
      return { ...c, told: { ...told, aiDesign: false } };
    }),
    knowledge: mapRecord(ws.knowledge, (fact) => {
      const source = fact.source as Record<string, unknown> | null | undefined;
      if (!source || typeof source !== 'object' || Array.isArray(source) || 'engagementId' in source) return fact;
      const fromSessions = [
        ...new Set(
          (Array.isArray(source.sessionIds) ? source.sessionIds : [])
            .map((id: unknown) => engagementOf(sessions, id))
            .filter((id): id is string => id !== null),
        ),
      ];
      const engagementId = engagementOf(findings, source.findingId) ?? (fromSessions.length === 1 ? fromSessions[0] : null);
      return { ...fact, source: { ...source, engagementId } };
    }),
  };
}

/**
 * Version 7 (Workspace Phase 5, decisions 12, 14 and 20): an engagement's constraints and kept architectures, both
 * empty, since there were none before; and a calculated provenance's `catalogueVersion`, null, since no earlier
 * result used the catalogue. A finding or company fact is the only place a provenance is kept.
 */
function toVersion7(ws: Record<string, unknown>): Record<string, unknown> {
  const withCatalogue = (item: Record<string, unknown>) => {
    const p = item.provenance as Record<string, unknown> | null | undefined;
    if (!p || typeof p !== 'object' || p.kind !== 'calculated' || 'catalogueVersion' in p) return item;
    return { ...item, provenance: { ...p, catalogueVersion: null } };
  };
  return {
    ...ws,
    version: 7,
    findings: mapRecord(ws.findings, withCatalogue),
    knowledge: mapRecord(ws.knowledge, withCatalogue),
    constraints: 'constraints' in ws ? ws.constraints : {},
    architectures: 'architectures' in ws ? ws.architectures : {},
  };
}

/**
 * Reads untrusted workspace data (from disk, or an import), migrating an
 * older version first. Nothing is repaired: a workspace with problems opens
 * read-only, and is never saved as it is.
 *
 * `timeZone` is the zone a version 1 workspace's sessions are given; it
 * defaults to the computer's.
 */
export function parseWorkspace(input: unknown, options: { timeZone?: string; catalogue?: Catalogue } = {}): ParseWorkspaceResult {
  const refuse = (error: string): ParseWorkspaceResult => ({ ok: false, error });
  if (!input || typeof input !== 'object') return refuse('This is not a StyleCode workspace.');
  let raw = input as Record<string, unknown>;
  if (raw.format !== WORKSPACE_FORMAT) return refuse('This is not a StyleCode workspace.');
  if (typeof raw.version !== 'number') return refuse('The workspace has no version.');
  if (raw.version > WORKSPACE_VERSION)
    return refuse(
      `This workspace was saved by a newer version of StyleCode (version ${raw.version}). Update StyleCode to open it.`,
    );
  if (raw.version < 1 || !Number.isInteger(raw.version)) return refuse(`Unsupported workspace version ${raw.version}.`);
  if (!raw.company || typeof raw.company !== 'object' || Array.isArray(raw.company))
    return refuse('The workspace has no company.');

  raw = migrate(raw, options.timeZone ?? currentTimeZone());

  const unreadable: Problem[] = [];
  const view: Record<string, unknown> = { ...raw };
  for (const map of ENTITY_MAPS) {
    const value = raw[map];
    if (!value || typeof value !== 'object' || Array.isArray(value)) return refuse(`The workspace's ${map} are missing.`);
    const readable: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (entry && typeof entry === 'object' && !Array.isArray(entry)) readable[key] = entry;
      else
        unreadable.push({
          code: 'entry.unreadable',
          message: `An entry can't be read, so it isn't shown.`,
          where: { map, id: key },
        });
    }
    view[map] = readable;
  }

  const workspace = view as unknown as CompanyWorkspace;
  let problems: Problem[];
  try {
    problems = [...unreadable, ...validateWorkspace(workspace, { catalogue: options.catalogue })];
  } catch {
    // The validator is written for any object shape; this is a last line of defence.
    return refuse('The workspace could not be read.');
  }
  if (problems.length) return { ok: true, access: 'read-only', workspace, problems };
  return { ok: true, access: 'editable', workspace: raw as unknown as CompanyWorkspace, problems: [] };
}

/**
 * Checks a workspace before it is saved. A workspace with any problem is never
 * written, so a problem can't be saved over the last good copy.
 */
export function checkBeforeSave(
  ws: CompanyWorkspace,
  catalogue?: Catalogue,
): { ok: true } | { ok: false; error: string; problems: Problem[] } {
  const problems = validateWorkspace(ws, { catalogue });
  if (!problems.length) return { ok: true };
  return {
    ok: false,
    error: `The workspace can't be saved: it has ${problems.length === 1 ? 'a problem' : `${problems.length} problems`}.`,
    problems,
  };
}
