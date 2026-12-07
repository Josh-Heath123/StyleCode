/**
 * The consulting workspace's domain model (docs/spec/DOMAIN-MODEL.md).
 *
 * Plain data only: no React, no DOM, no storage. Like the design document in
 * `src/model`, entities live in flat maps keyed by id, and untrusted data is
 * validated before use (`validate.ts`).
 *
 * The unit is one company's workspace: the company and everything that belongs
 * to it. Every reference inside a workspace must resolve inside the same
 * workspace, which is how "companies' data never mix" is checked.
 */

/** An ISO 8601 date and time in UTC, such as "2026-11-04T09:30:00.000Z". */
export type Timestamp = string;
/** A calendar date, such as "2026-11-04". */
export type CalendarDate = string;

/** Who did something. The AI is named by provider and model, so its work is never mistaken for the consultant's. */
export type Actor = { kind: 'consultant'; name: string } | { kind: 'ai'; provider: string; model: string };

/** Who did something, and when. */
export interface Stamp {
  by: Actor;
  at: Timestamp;
}

// ---------------------------------------------------------------------------
// Findings: kinds, status and provenance
// ---------------------------------------------------------------------------

/** What a finding is about (vision §2). */
export const FINDING_KINDS = [
  'business-requirement',
  'functional-requirement',
  'non-functional-requirement',
  'expectation',
  'objective',
  'operational-challenge',
  'existing-system',
  'budget',
  'performance',
  'scalability',
  'security',
  'design-preference',
  'constraint',
  'open-question',
  'risk',
  'decision',
  /** Something for a later phase or project, not this one (vision §8). */
  'future-consideration',
] as const;
export type FindingKind = (typeof FINDING_KINDS)[number];

/**
 * How settled a finding is (vision §2). Separate from provenance: a client can
 * say something that is still only an assumption, and the consultant can
 * confirm something the AI suggested.
 */
export const FINDING_STATUSES = ['confirmed', 'suggested', 'assumption', 'unresolved'] as const;
export type FindingStatus = (typeof FINDING_STATUSES)[number];

/**
 * Where a finding's content comes from (vision §7).
 * - said-in-session: someone said it in a session; its evidence cites at least one transcript segment
 * - consultant: entered by the consultant, from their own knowledge or notes
 * - verified: verified technical information, from a named source checked on a date (technology catalogue, later)
 * - calculated: computed by a deterministic engine (cost engine, later)
 * - ai-suggested: inferred by the AI; nobody said it
 *
 * Whether the AI *proposed* a finding is recorded separately, in `origin`.
 */
export type Provenance =
  | { kind: 'said-in-session' }
  | { kind: 'consultant' }
  | { kind: 'verified'; source: string; url: string | null; checkedOn: CalendarDate }
  /**
   * Version 7 adds the catalogue's version the result was calculated from (Workspace Phase 5, decision 14), or null
   * for a result that used no catalogue.
   */
  | { kind: 'calculated'; engine: string; engineVersion: string; catalogueVersion: number | null }
  | { kind: 'ai-suggested' };
export type ProvenanceKind = Provenance['kind'];
export const PROVENANCE_KINDS: readonly ProvenanceKind[] = [
  'said-in-session',
  'consultant',
  'verified',
  'calculated',
  'ai-suggested',
];

/** Provenances the AI may give a finding it proposes. It never supplies verified or calculated information. */
export const AI_PROVENANCES: readonly ProvenanceKind[] = ['said-in-session', 'ai-suggested'];

/**
 * A passage a finding rests on: words quoted from a transcript segment or a
 * note. A passage deleted after the client withdrew consent (CONSENT.md, rule
 * C8), or with its session (`removeSession`), becomes `deleted`: its words are
 * gone, and only the fact that the finding rested on something from that
 * session is kept.
 */
export type Evidence =
  | { kind: 'segment'; segmentId: string; quote: string }
  | { kind: 'note'; noteId: string; quote: string }
  | { kind: 'deleted'; sessionId: string; deletedAt: Timestamp };

/** The consultant's decision on an AI proposal. Only accepted proposals are part of the record. */
export type Review =
  { state: 'pending' } | { state: 'accepted'; by: string; at: Timestamp } | { state: 'rejected'; by: string; at: Timestamp };

/** What the AI proposed, kept unchanged so it stays visible what the consultant edited (Phase 2 evaluation). */
export interface ProposedFinding {
  kind: FindingKind;
  statement: string;
  status: FindingStatus;
  evidence: Evidence[];
}

/**
 * Where the AI processing ran (docs/spec/CONSENT.md, rule C6). Local means a
 * model on this computer; anything else is external, named as on the consent
 * form, for example "Anthropic (api.anthropic.com)".
 */
export type AiProcessing = { kind: 'local' } | { kind: 'external'; provider: string };

/** How a finding entered the workspace. */
export type FindingOrigin =
  | { kind: 'consultant'; by: string; at: Timestamp }
  | {
      kind: 'ai';
      provider: string;
      model: string;
      processing: AiProcessing;
      /** Every session whose transcript or notes the AI was given, cited or not (CONSENT.md, rule C5). */
      inputSessionIds: string[];
      at: Timestamp;
      proposed: ProposedFinding;
      review: Review;
    };

/** The fields of a finding whose changes are recorded (MVP 6.2 and 7.1). */
export const TRACKED_FIELDS = ['kind', 'statement', 'status', 'evidence'] as const;
export type TrackedField = (typeof TRACKED_FIELDS)[number];

/**
 * One change to a finding, by the consultant (the AI never changes a finding
 * after proposing it). Replaying the history from the AI's proposal, or from
 * the first value for the consultant's own findings, gives the current values.
 */
export type FindingChange = {
  [F in TrackedField]: { field: F; from: Finding[F]; to: Finding[F]; by: string; at: Timestamp };
}[TrackedField];

export interface Finding {
  id: string;
  engagementId: string;
  kind: FindingKind;
  statement: string;
  status: FindingStatus;
  /** Who set the current status, and when. A confirmed status is always set by the consultant. */
  statusSet: Stamp;
  provenance: Provenance;
  evidence: Evidence[];
  origin: FindingOrigin;
  /** Every change to kind, statement, status or evidence, oldest first. Empty while a proposal is under review. */
  history: FindingChange[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export const RELATION_TYPES = ['influences', 'depends-on', 'conflicts-with', 'refines'] as const;
export type RelationType = (typeof RELATION_TYPES)[number];

/** A directed link between two findings of the same engagement: "from influences to". */
export interface FindingRelation {
  id: string;
  type: RelationType;
  fromId: string;
  toId: string;
  createdBy: string;
  createdAt: Timestamp;
}

// ---------------------------------------------------------------------------
// Company, engagements, sessions
// ---------------------------------------------------------------------------

export interface Company {
  id: string;
  name: string;
  industry: string;
  /** What the company does. */
  description: string;
  existingSystems: string;
  notes: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/**
 * Something known about the company that carries across engagements (vision §3;
 * Phase 2 brief, WP8).
 */
export interface CompanyFact {
  id: string;
  statement: string;
  kind: FindingKind;
  /** Copied from the finding when it is promoted, and editable afterwards (Phase 2 brief, decision 17). */
  status: FindingStatus;
  provenance: Provenance;
  /** Where it was promoted from, or null if the consultant entered it directly. */
  source: FactSource | null;
  createdBy: string;
  createdAt: Timestamp;
}

/**
 * A copy of the finding a fact was promoted from, so the fact outlives it:
 * deleting the finding, its session or its engagement only turns the link
 * into "source deleted".
 */
export interface FactSource {
  /** The finding, or null once it has been deleted. */
  findingId: string | null;
  /** When the finding was deleted; set exactly when `findingId` is null. */
  deletedAt: Timestamp | null;
  /**
   * The engagement it was promoted from, kept after the engagement is deleted, so the export still finds the fact
   * (version 6; Workspace Phase 4, decision 22). Null when a version 5 fact's finding and sessions were already gone.
   */
  engagementId: string | null;
  engagementName: string;
  /** The finding's statement when it was promoted. */
  statement: string;
  /** Its evidence when it was promoted. */
  quotes: FactQuote[];
  /**
   * The sessions its statement came from (its finding's evidence), kept when
   * a quote is removed, as ids only, so a fact can still be traced to a
   * session after its transcript is deleted (rule C8; decision 11).
   */
  sessionIds: string[];
}

export interface FactQuote {
  text: string;
  /** The session it was said or written in, so it can be removed if that session's transcript is deleted. */
  sessionId: string;
  sessionTitle: string;
  /** The speaker label of a transcript segment; null for a note. */
  speakerLabel: string | null;
}

export type EngagementStatus = { state: 'active' } | { state: 'ended'; endedOn: CalendarDate };

export interface Engagement {
  id: string;
  companyId: string;
  name: string;
  goal: string;
  status: EngagementStatus;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** A StyleCode design attached to an engagement, stored in its company's folder (ADR-0007). */
export interface DesignLink {
  id: string;
  engagementId: string;
  name: string;
  /** The StyleCode document's id. */
  documentId: string;
  createdAt: Timestamp;
}

export interface Session {
  id: string;
  engagementId: string;
  title: string;
  startsAt: Timestamp;
  /**
   * The IANA time zone the session was created in, from the computer, such as
   * "Africa/Johannesburg". The session's times are shown and exported in it,
   * and a transcript's times of day are read in it (Phase 2 brief, decision 18).
   */
  timeZone: string;
  /** Audio recordings of the session (Phase 3): FileRefs owned by this session, purpose `audio`, oldest first. */
  audioFileIds: string[];
  /**
   * A line for each recording deleted since (Phase 3 brief, decision 24), so
   * the session shows the promise to the client was kept. No sound and no words.
   */
  deletedRecordings: DeletedRecording[];
  /**
   * Why the AI's last run on this session stopped before it finished, when
   * neither the consultant, a deletion nor consent stopped it (version 5): kept
   * so it is still on screen later, until a run finishes or the consultant
   * dismisses it. Null when there is nothing to say.
   */
  aiStop: AiStop | null;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

/** A run of the AI that stopped part-way, and why (version 5). Times, counts and the reason only: nothing the client said. */
export interface AiStop {
  at: Timestamp;
  /** What went wrong, as the run said it. */
  reason: string;
  /** The parts read before it stopped, whose proposals were kept, of all the session's parts. */
  partsDone: number;
  parts: number;
  /** The model the run used. */
  model: string;
}

/** Why a recording was deleted (decision 24). */
export const DELETION_REASONS = ['transcribed', 'retention', 'withdrawal', 'consultant'] as const;
export type DeletionReason = (typeof DELETION_REASONS)[number];

/** What is kept of a deleted recording: when it was made, how long it was, and when, by whom and why it was deleted. */
export interface DeletedRecording {
  recordedAt: Timestamp;
  durationMs: number;
  deletedAt: Timestamp;
  deletedBy: string;
  reason: DeletionReason;
}

export type Side = 'client' | 'consultant';

export interface Participant {
  id: string;
  sessionId: string;
  name: string;
  role: string;
  organisation: string;
  side: Side;
  /** The transcript's speaker labels that are this person. A label belongs to at most one participant. */
  speakerLabels: string[];
}

// ---------------------------------------------------------------------------
// Transcripts and notes
// ---------------------------------------------------------------------------

export const TRANSCRIPT_PLATFORMS = ['teams', 'zoom', 'meet', 'other'] as const;
export type TranscriptPlatform = (typeof TRANSCRIPT_PLATFORMS)[number];

export const TRANSCRIPT_FORMATS = ['vtt', 'docx', 'txt'] as const;
export type TranscriptFormat = (typeof TRANSCRIPT_FORMATS)[number];

/** A program that did part of a transcription, by name and version, with the models it used. */
export interface EngineUsed {
  name: string;
  version: string;
  models: string[];
}

/** A recording a transcript was made from, by its start and length, so the source stays readable once it is deleted. */
export interface RecordingMark {
  recordedAt: Timestamp;
  durationMs: number;
}

/**
 * Where a transcript came from. The file itself isn't kept: its segments are
 * the transcript, so deleting them leaves no copy of the client's words
 * (Phase 2 brief, decision 4). A transcript made on this computer from the
 * session's recordings (Phase 3) names them, the transcription engine and
 * the speaker engine.
 */
export type TranscriptSource =
  | { kind: 'file'; fileName: string; format: TranscriptFormat; platform: TranscriptPlatform }
  | { kind: 'pasted' }
  | { kind: 'recording'; recordings: RecordingMark[]; transcriber: EngineUsed; speakers: EngineUsed | null };

/** A session's transcript (one per session, MVP Q10). Its segments are kept exactly as imported (MVP Q9). */
export interface Transcript {
  id: string;
  sessionId: string;
  source: TranscriptSource;
  importedBy: string;
  importedAt: Timestamp;
  /**
   * Speaker labels that, when the transcript was imported, matched neither a
   * client participant who was asked for consent nor someone on the
   * consultant's side (CONSENT.md, rule C11). Kept as a warning. A transcript
   * made from recordings keeps the warning as it was when it was added, but
   * its labels name nobody, so the interface shows the warning as it is now
   * (`speakerWarning`, Phase 3 brief, decision 20).
   */
  unaskedSpeakers: string[];
  /** Whether some segments had no speaker label, so they couldn't be checked. */
  unnamedSpeakers: boolean;
}

export interface TranscriptSegment {
  id: string;
  transcriptId: string;
  /** Position in the transcript, from 0, without gaps. */
  index: number;
  /** The label the source gives the speaker, or null if it gives none. */
  speakerLabel: string | null;
  /** Milliseconds from the start of the meeting, where the source provides them. */
  startMs: number | null;
  endMs: number | null;
  text: string;
  /** 0 to 1, where the source provides it: the mean of its words' confidence, for a transcript made on this computer. */
  confidence: number | null;
  /**
   * The character ranges, `[start, end)` in `text`, of words the engine was
   * unsure of, shown as "may be misheard" (decision 19, as changed at the WP3
   * check-in). Empty when the source gives no confidence.
   */
  unsureWords: [number, number][];
}

export interface Note {
  id: string;
  sessionId: string;
  text: string;
  /** When it was written. Shown as a time of day and as the time since the session started. */
  writtenAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

/** What a file is attached to. */
export type FileOwner =
  { kind: 'company' } | { kind: 'engagement'; engagementId: string } | { kind: 'session'; sessionId: string };

/**
 * What a file is for: a document the consultant added, a session's audio
 * recording (Phase 3), or a signed form or email attached to a consent record.
 */
export const FILE_PURPOSES = ['document', 'audio', 'consent-attachment'] as const;
export type FilePurpose = (typeof FILE_PURPOSES)[number];

/** A file kept in the workspace, stored in its company's folder by id (ADR-0006). */
export interface FileRef {
  id: string;
  owner: FileOwner;
  purpose: FilePurpose;
  name: string;
  mediaType: string;
  sizeBytes: number;
  addedBy: string;
  addedAt: Timestamp;
  /** Set exactly on a recording (purpose `audio`). */
  audio?: AudioDetails;
}

/**
 * The microphone processing a recording used (Phase 3 brief, decision 12):
 * by default echo cancellation and noise suppression off, automatic gain on.
 */
export interface RecordingSettings {
  echoCancellation: boolean;
  noiseSuppression: boolean;
  autoGainControl: boolean;
}

/**
 * A session's recording (Phase 3). The file is always 16 kHz mono 16-bit
 * WAV: a recording is written as it arrives, and a WAV made elsewhere is
 * converted when it is added (decision 15).
 */
export interface AudioDetails {
  /** Recorded in StyleCode, or a WAV added from elsewhere. */
  source: 'recorded' | 'added';
  /** When recording started; for an added WAV, when it was added. */
  recordedAt: Timestamp;
  /** `recording` while sound is still arriving. */
  state: 'recording' | 'finished';
  durationMs: number;
  /** The stored file's sample rate. */
  sampleRate: number;
  /** For a recording; null for an added WAV. */
  settings: RecordingSettings | null;
  /** Finished at start-up with what had arrived, after StyleCode or the computer stopped mid-recording. */
  recovered: boolean;
  /** When a transcript made from it was added to the session. */
  transcribedAt: Timestamp | null;
}

// ---------------------------------------------------------------------------
// Consent (ADR-0003; fields from the Phase 0 brief, WP5 refines them)
// ---------------------------------------------------------------------------

export type ConsentMethod = { kind: 'verbal-at-start' } | { kind: 'written-before' } | { kind: 'other'; description: string };

/** The statements on the consent form (CONSENT.md, "Wording shown to the client"). */
export const CONSENT_STATEMENTS = [
  'recorded',
  'transcribed',
  'aiExtraction',
  /** Wording draft-2 on (Workspace Phase 4, decision 13): the AI may help sketch screens from the findings. Not a new yes. */
  'aiDesign',
  'processingLocal',
  'processingExternal',
  'retention',
  'canStopOrDelete',
] as const;
export type ConsentStatement = (typeof CONSENT_STATEMENTS)[number];

/**
 * What the client was told: one flag per statement shown on the form, and the
 * provider the external-AI statement named. `externalProvider` is set exactly
 * when `processingExternal` is true (Phase 1 brief, decision 2).
 */
export type ConsentTold = Record<ConsentStatement, boolean> & { externalProvider: string | null };

/** What the client agreed to. */
export interface ConsentGiven {
  audioRecording: boolean;
  transcription: boolean;
  aiLocal: boolean;
  aiExternal: boolean;
  /** The external AI provider named to the client. Required when `aiExternal` is true. */
  externalProvider: string | null;
}

export type Retention =
  { kind: 'days'; days: number } | { kind: 'until-engagement-ends' } | { kind: 'delete-after-transcription' };

export type ConsentOutcome = { kind: 'given' } | { kind: 'limited'; limits: string } | { kind: 'declined' };

/**
 * A dated change to a locked consent record. Amendments are added, never
 * edited or removed. A change can record statements the client was newly told,
 * for example by email after the meeting, with the wording version shown
 * (decision 3): `told` lists only statements now told (each `true`), and
 * `wordingVersion` is set exactly when `told` is.
 */
export type ConsentAmendment =
  | {
      id: string;
      kind: 'change';
      by: string;
      at: Timestamp;
      reason: string;
      told?: Partial<ConsentTold>;
      wordingVersion?: string;
      given?: Partial<ConsentGiven>;
      retention?: Retention;
      outcome?: ConsentOutcome;
    }
  | { id: string; kind: 'withdrawal'; by: string; at: Timestamp; reason: string };

export interface ConsentRecord {
  id: string;
  sessionId: string;
  /** Client participants of the session who were asked. */
  askedParticipantIds: string[];
  askedBy: string;
  method: ConsentMethod;
  /** The version of the wording shown on the form, so the record says exactly what the client was told. */
  wordingVersion: string;
  told: ConsentTold;
  given: ConsentGiven;
  retention: Retention;
  outcome: ConsentOutcome;
  /** "I asked for consent as recorded above". Until confirmed, the record is a draft and allows nothing. */
  confirmed: { by: string; at: Timestamp } | null;
  attachmentFileId: string | null;
  /** Set when recording starts, a transcript is imported, or consent is withdrawn. After that, changes are amendments. */
  lockedAt: Timestamp | null;
  amendments: ConsentAmendment[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// Technical constraints (Workspace Phase 5, decision 12)
// ---------------------------------------------------------------------------

/**
 * What a constraint asks, from a fixed list of types (decision 12). Places are ISO 3166-1 alpha-2 codes and groups
 * the catalogue's (`catalogue/groups`); technologies, languages, compliance and parts are the catalogue's vocabulary
 * (`src/catalogue/vocabulary.ts`), as plain strings here so the model needs no catalogue to be read. Reading and
 * saving check only their shape; adding or changing a constraint checks them against the catalogue (ADR-0010).
 */
export type ConstraintSpec =
  /** Must run on these platforms: the web, Android, iOS. */
  | { type: 'platforms'; platforms: ConstraintPlatform[] }
  /** Front ends and mobile apps work offline. */
  | { type: 'offline' }
  /** Hosting and hosted services store data in one of these countries, or a country of these groups. */
  | { type: 'data-stays-in'; countries: string[]; groups: string[] }
  /** The business works in this country: hosted services and integrations must be offered there. */
  | { type: 'works-in'; country: string }
  /**
   * Hosting and hosted services claim this compliance (decision 7's list); with `part`, only that part's options
   * (one of the service parts) must.
   */
  | { type: 'compliance'; compliance: string; part?: string }
  /** Open source only, or no strong copyleft licence. */
  | { type: 'licence'; licence: 'open-source' | 'no-strong-copyleft' }
  /** Services that can be self-hosted, or managed services only. */
  | { type: 'hosting-model'; model: 'self-hosted' | 'managed' }
  /** Front ends, mobile apps and back ends in one of the team's languages. */
  | { type: 'team-languages'; languages: string[] }
  /** The back end can work with this technology: an SDK in its language, or an HTTPS API. */
  | { type: 'integrates-with'; technology: string }
  /** This technology fills this part (an existing system, say). */
  | { type: 'must-use'; technology: string; part: string }
  /** This technology is not used, for any part. */
  | { type: 'must-not-use'; technology: string }
  /** A release in the last N months, counted back from the catalogue's date. */
  | { type: 'supported'; months: number };
export type ConstraintType = ConstraintSpec['type'];
export const CONSTRAINT_TYPES: readonly ConstraintType[] = [
  'platforms',
  'offline',
  'data-stays-in',
  'works-in',
  'compliance',
  'licence',
  'hosting-model',
  'team-languages',
  'integrates-with',
  'must-use',
  'must-not-use',
  'supported',
];
export const CONSTRAINT_PLATFORMS = ['web', 'android', 'ios'] as const;
export type ConstraintPlatform = (typeof CONSTRAINT_PLATFORMS)[number];

/** The fields of a constraint whose changes are recorded. */
export const CONSTRAINT_FIELDS = ['spec', 'findingIds'] as const;
export type ConstraintField = (typeof CONSTRAINT_FIELDS)[number];

/**
 * One change to a constraint. `by` is the consultant, or null when StyleCode unlinked a finding because the finding
 * was deleted (with its session, say). Replaying the history from the first value gives the current one.
 */
export type ConstraintChange = {
  [F in ConstraintField]: { field: F; from: Constraint[F]; to: Constraint[F]; by: string | null; at: Timestamp };
}[ConstraintField];

/**
 * A technical constraint of an engagement (decision 12), entered by the consultant, never made from a finding
 * automatically. It rests on findings in its engagement's record, or on none: then it's the consultant's own.
 */
export interface Constraint {
  id: string;
  engagementId: string;
  spec: ConstraintSpec;
  /** Findings in its engagement's record, none waiting for review. Empty: the consultant's own, or its findings were deleted. */
  findingIds: string[];
  /** The first spec and findings, and who entered them. */
  created: { spec: ConstraintSpec; findingIds: string[]; by: string };
  /** Every change since, oldest first. */
  history: ConstraintChange[];
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

// ---------------------------------------------------------------------------
// The workspace
// ---------------------------------------------------------------------------

export const WORKSPACE_FORMAT = 'stylecode-workspace';
/**
 * 1: the first version of the domain model (Phase 0).
 * 2: sessions keep their time zone; transcripts can come from `.txt` files (Workspace Phase 2).
 * 3: company facts have a status (Workspace Phase 2, decision 17).
 * 4: recordings, transcripts made from them, and the lines kept when a recording is deleted (Workspace Phase 3).
 * 5: why an AI run stopped part-way (Workspace Phase 3).
 * 6: the consent statement `aiDesign` (wording draft-2), and a company fact's engagement (Workspace Phase 4).
 * 7: an engagement's technical constraints and kept architectures, and the catalogue's version in a calculated
 *    provenance (Workspace Phase 5, decisions 12, 14 and 20).
 */
export const WORKSPACE_VERSION = 7;

/** One company and everything that belongs to it. */
export interface CompanyWorkspace {
  format: typeof WORKSPACE_FORMAT;
  version: number;
  company: Company;
  knowledge: Record<string, CompanyFact>;
  engagements: Record<string, Engagement>;
  designs: Record<string, DesignLink>;
  sessions: Record<string, Session>;
  participants: Record<string, Participant>;
  consents: Record<string, ConsentRecord>;
  transcripts: Record<string, Transcript>;
  segments: Record<string, TranscriptSegment>;
  notes: Record<string, Note>;
  files: Record<string, FileRef>;
  findings: Record<string, Finding>;
  relations: Record<string, FindingRelation>;
  /** Version 7. */
  constraints: Record<string, Constraint>;
  /**
   * Version 7: the architectures an engagement keeps (decision 19). Their shape comes with Workspace Phase 5's Slice C;
   * until then the map is always empty, and the validator refuses an entry.
   */
  architectures: Record<string, never>;
}

/** The entity maps of a workspace, by name. */
export const ENTITY_MAPS = [
  'knowledge',
  'engagements',
  'designs',
  'sessions',
  'participants',
  'consents',
  'transcripts',
  'segments',
  'notes',
  'files',
  'findings',
  'relations',
  'constraints',
  'architectures',
] as const;
export type EntityMap = (typeof ENTITY_MAPS)[number];
