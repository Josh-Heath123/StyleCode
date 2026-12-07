import { useMemo, useState, type ReactNode } from 'react';
import { Icon } from '../../ui/Icon';
import { COMPLIANCE_LABEL, KIND_LABEL, LANGUAGE, PART_GROUPS, PART_LABEL, countryName } from '../../catalogue/describe';
import { isDue } from '../../catalogue/due';
import type { Catalogue, Technology } from '../../catalogue/types';
import { COMPLIANCE, LANGUAGES, SERVICE_PARTS, type Part } from '../../catalogue/vocabulary';
import { evaluate, RULES, unknownNames, type Check, type OptionResult, type Verdict } from '../../engine/engine';
import { checkInWords, constraintInWords, LEGAL_RULES, unknownNamesInWords, VERDICT_LABEL } from '../../engine/words';
import { addConstraint, constraintsOf, editConstraint, removeConstraint, standing } from '../model/constraints';
import { isInRecord } from '../model/findings';
import { STATUS_LABEL } from '../model/labels';
import {
  CONSTRAINT_PLATFORMS,
  CONSTRAINT_TYPES,
  type CompanyWorkspace,
  type Constraint,
  type ConstraintPlatform,
  type ConstraintSpec,
  type ConstraintType,
  type Engagement,
  type Finding,
} from '../model/types';
import { get, ok } from '../model/util';
import { today } from '../time';
import { useCatalogue, SourceLinks } from './catalogue';
import { ClientFrame, Missing, type ClientView } from './ClientFrame';
import { count, formatDay, Page } from './chrome';
import { DeleteDialog, DialogField, FormDialog, nameFor, NameField } from './fields';
import { now, step } from './steps';
import { useConsultant } from './useConsultant';

/**
 * An engagement's architecture, part one (Workspace Phase 5, decision 15): its technical constraints, which the
 * consultant enters and links to findings (decision 12), and, for each part of a system, the catalogue's options
 * with the rules engine's result for each (decision 13): fits, doesn't fit or can't tell, its reasons, and the facts
 * behind them, each linked to its source with the day it was read. Nothing here is the AI's, so nothing is orange.
 */
export function ArchitecturePage({ companyId, engagementId }: { companyId: string; engagementId: string }) {
  const { catalogue, error } = useCatalogue();
  return (
    <ClientFrame companyId={companyId}>
      {(view) => {
        const engagement = get(view.workspace.engagements, engagementId);
        if (!engagement) return <Missing view={view} what="engagement" />;
        return <ArchitectureView view={view} engagement={engagement} catalogue={catalogue} error={error} />;
      }}
    </ClientFrame>
  );
}

const TYPE_LABEL: Record<ConstraintType, string> = {
  platforms: 'Platforms it must run on',
  offline: 'Works offline',
  'data-stays-in': 'Data stays in named countries',
  'works-in': 'The business works in a country',
  compliance: 'Must claim a compliance',
  licence: 'Licence',
  'hosting-model': 'Self-hosted or managed',
  'team-languages': 'The team’s languages',
  'integrates-with': 'Must work with a technology',
  'must-use': 'Must use a technology for a part',
  'must-not-use': 'Must not use a technology',
  supported: 'Still supported',
};

const PLATFORM_LABEL: Record<(typeof CONSTRAINT_PLATFORMS)[number], string> = { web: 'Web', android: 'Android', ios: 'iOS' };

const VERDICT_ICON: Record<Verdict, 'check' | 'x' | 'help'> = { fits: 'check', 'doesnt-fit': 'x', 'cant-tell': 'help' };

function VerdictMark({ verdict }: { verdict: Verdict }) {
  return (
    <span className={`ar-verdict is-${verdict}`}>
      <Icon name={VERDICT_ICON[verdict]} size={14} /> {VERDICT_LABEL[verdict]}
    </span>
  );
}

/** "2 fit, 3 can't tell, 1 doesn't fit". */
function verdictSummary(options: readonly OptionResult[]): string {
  const n = (v: Verdict) => options.filter((o) => o.verdict === v).length;
  return [
    `${n('fits')} ${n('fits') === 1 ? 'fits' : 'fit'}`,
    `${n('cant-tell')} can’t tell`,
    `${n('doesnt-fit')} ${n('doesnt-fit') === 1 ? 'doesn’t fit' : 'don’t fit'}`,
  ].join(', ');
}

function ArchitectureView({
  view,
  engagement,
  catalogue,
  error,
}: {
  view: ClientView;
  engagement: Engagement;
  catalogue: Catalogue | null;
  error: string | null;
}) {
  const { workspace, readOnly, session, notices } = view;
  const companyHref = `#/c/${session.companyId}`;
  const [dialog, setDialog] = useState<{ kind: 'add' } | { kind: 'edit' | 'delete'; constraint: Constraint } | null>(null);
  const constraints = constraintsOf(workspace, engagement.id);

  return (
    <>
      <Page
        title="Architecture"
        crumbs={[
          { label: 'Clients', href: '#/' },
          { label: workspace.company.name, href: companyHref },
          { label: engagement.name, href: `${companyHref}/e/${engagement.id}` },
          { label: 'Architecture' },
        ]}
        lede="The engagement’s technical constraints, and for each part of a system what in the catalogue fits them. “Fits” means it fits the constraints entered here and the catalogue as it was checked, not that it’s recommended."
        notices={notices}
      >
        {error && (
          <p className="ws-error" role="alert">
            The catalogue couldn’t be loaded. {error}
          </p>
        )}
        {!catalogue && !error && (
          <p className="ws-muted" role="status">
            Loading the catalogue…
          </p>
        )}
        {catalogue && (
          <>
            <section className="ws-card" aria-labelledby="constraints-title">
              <div className="ws-card-head">
                <h2 id="constraints-title">Constraints</h2>
                {!readOnly && constraints.length > 0 && (
                  <button type="button" className="button primary" onClick={() => setDialog({ kind: 'add' })}>
                    <Icon name="plus" size={14} /> Add a constraint
                  </button>
                )}
              </div>
              {constraints.length === 0 ? (
                <div className="ws-empty is-small">
                  <p>
                    No constraints yet. Add each technical constraint you’ve heard, linked to the findings it comes from, or as
                    your own.
                  </p>
                  {!readOnly && (
                    <button type="button" className="button primary" onClick={() => setDialog({ kind: 'add' })}>
                      <Icon name="plus" size={14} /> Add a constraint
                    </button>
                  )}
                </div>
              ) : (
                <ul className="ar-constraints" aria-label="Constraints">
                  {constraints.map((c) => (
                    <ConstraintCard
                      key={c.id}
                      workspace={workspace}
                      constraint={c}
                      catalogue={catalogue}
                      readOnly={readOnly}
                      onEdit={() => setDialog({ kind: 'edit', constraint: c })}
                      onDelete={() => setDialog({ kind: 'delete', constraint: c })}
                    />
                  ))}
                </ul>
              )}
            </section>
            <Options catalogue={catalogue} constraints={constraints} />
          </>
        )}
      </Page>
      {catalogue && (dialog?.kind === 'add' || dialog?.kind === 'edit') && (
        <ConstraintDialog
          view={view}
          engagement={engagement}
          catalogue={catalogue}
          editing={dialog.kind === 'edit' ? dialog.constraint : null}
          onClose={() => setDialog(null)}
        />
      )}
      {catalogue && dialog?.kind === 'delete' && (
        <DeleteDialog
          title="Delete constraint"
          what={
            <p>
              “{constraintInWords(dialog.constraint.spec, catalogue)}” will be deleted. The findings it rests on stay in the
              record. Undo brings it back.
            </p>
          }
          onClose={() => setDialog(null)}
          onDelete={() => {
            const problem = step(session, 'Delete a constraint', (ws) => removeConstraint(ws, dialog.constraint.id));
            if (problem) throw new Error(problem);
            setDialog(null);
          }}
        />
      )}
    </>
  );
}

function StandingBadge({ workspace, constraint }: { workspace: CompanyWorkspace; constraint: Constraint }) {
  const s = standing(workspace, constraint);
  if (s.kind === 'own') return <span className="ws-badge">The consultant’s own</span>;
  if (s.kind === 'findings-deleted') return <span className="ws-badge ar-standing-gone">Its findings were deleted</span>;
  return (
    <>
      <span className="ws-badge is-status" data-status={s.weakest}>
        {STATUS_LABEL[s.weakest]}
      </span>
      {s.restsOnAssumption && <span className="ws-badge ar-assumption">Rests on an assumption</span>}
    </>
  );
}

function ConstraintCard({
  workspace,
  constraint,
  catalogue,
  readOnly,
  onEdit,
  onDelete,
}: {
  workspace: CompanyWorkspace;
  constraint: Constraint;
  catalogue: Catalogue;
  readOnly: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const words = constraintInWords(constraint.spec, catalogue);
  const findings = constraint.findingIds.flatMap((id) => {
    const f = get(workspace.findings, id);
    return f ? [f] : [];
  });
  const s = standing(workspace, constraint);
  const unknown = unknownNames(constraint.spec, catalogue);
  return (
    <li className="ar-constraint" id={`constraint-${constraint.id}`}>
      <div className="ar-constraint-head">
        <h3>{words}</h3>
        <span className="ar-badges">
          <StandingBadge workspace={workspace} constraint={constraint} />
        </span>
      </div>
      {unknown.length > 0 && (
        <p className="ws-help">
          {unknownNamesInWords(unknown)}, so the options it applies to can’t tell. Change it to name another.
        </p>
      )}
      {findings.length > 0 ? (
        <div>
          <p className="ws-help">Rests on:</p>
          <ul className="ar-findings">
            {findings.map((f) => (
              <li key={f.id}>
                {f.statement} <span className="ws-muted">({STATUS_LABEL[f.status]})</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="ws-help">
          {s.kind === 'findings-deleted'
            ? 'The findings it rested on were deleted. Link another, or keep it as your own.'
            : 'Entered by the consultant, not linked to a finding.'}
        </p>
      )}
      {!readOnly && (
        <div className="ws-actions">
          <button type="button" className="button" onClick={onEdit} aria-label={`Change “${words}”`}>
            Change
          </button>
          <button type="button" className="button danger" onClick={onDelete} aria-label={`Delete “${words}”`}>
            Delete…
          </button>
        </div>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// The options by part
// ---------------------------------------------------------------------------

function Options({ catalogue, constraints }: { catalogue: Catalogue; constraints: Constraint[] }) {
  const [part, setPart] = useState<Part | ''>('');
  const evaluation = useMemo(
    () =>
      evaluate(
        catalogue,
        constraints.map((c) => ({ id: c.id, spec: c.spec })),
      ),
    [catalogue, constraints],
  );
  const byPart = new Map(evaluation.parts.map((p) => [p.part, p.options]));
  const specOf = new Map(constraints.map((c) => [c.id, c.spec]));
  const techOf = new Map(catalogue.technologies.map((t) => [t.id, t]));
  const { provenance } = evaluation;
  const groups = PART_GROUPS.map((g) => ({ ...g, parts: g.parts.filter((p) => !part || p === part) })).filter(
    (g) => g.parts.length > 0,
  );

  return (
    <section className="ar-options" aria-labelledby="options-title">
      <h2 id="options-title">Options by part</h2>
      <p className="ws-help">
        Calculated by the {provenance.engine} {provenance.engineVersion} from catalogue version {provenance.catalogueVersion}, of{' '}
        {formatDay(evaluation.catalogueDate)}.{' '}
        {constraints.length === 0
          ? 'With no constraints yet, every option fits.'
          : `Against ${count(constraints.length, 'constraint')}.`}
      </p>
      <div className="ws-filters" role="group" aria-label="Show the options">
        <label className="ws-inline">
          Part
          <select className="ws-input ws-select" value={part} onChange={(e) => setPart(e.target.value as Part | '')}>
            <option value="">All parts</option>
            {PART_GROUPS.flatMap((g) => g.parts).map((p) => (
              <option key={p} value={p}>
                {PART_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {groups.map((g) => {
        const grouped = g.parts.length > 1 || g.title !== PART_LABEL[g.parts[0]];
        const sections = g.parts.map((p) => (
          <PartOptions
            key={p}
            part={p}
            level={grouped ? 4 : 3}
            options={byPart.get(p) ?? []}
            specOf={specOf}
            techOf={techOf}
            catalogue={catalogue}
          />
        ));
        return grouped ? (
          <section key={g.title} className="ar-group" aria-label={g.title}>
            <h3 className="ar-group-title">{g.title}</h3>
            {sections}
          </section>
        ) : (
          sections
        );
      })}
    </section>
  );
}

function PartOptions({
  part,
  level,
  options,
  specOf,
  techOf,
  catalogue,
}: {
  part: Part;
  level: 3 | 4;
  options: OptionResult[];
  specOf: Map<string, ConstraintSpec>;
  techOf: Map<string, Technology>;
  catalogue: Catalogue;
}) {
  const Heading = level === 3 ? 'h3' : 'h4';
  const id = `part-${part}`;
  return (
    <section className="ar-part" aria-labelledby={id}>
      <div className="ar-part-head">
        <Heading id={id} className="ar-part-title">
          {PART_LABEL[part]}
        </Heading>
        <span className="ws-muted">{verdictSummary(options)}</span>
      </div>
      <ul className="ar-option-list" aria-label={`Options for ${PART_LABEL[part].toLowerCase()}`}>
        {options.map((o) => {
          const tech = techOf.get(o.technology);
          return tech ? (
            <OptionRow key={o.technology} option={o} tech={tech} specOf={specOf} techOf={techOf} catalogue={catalogue} />
          ) : null;
        })}
      </ul>
    </section>
  );
}

function OptionRow({
  option,
  tech,
  specOf,
  techOf,
  catalogue,
}: {
  option: OptionResult;
  tech: Technology;
  specOf: Map<string, ConstraintSpec>;
  techOf: Map<string, Technology>;
  catalogue: Catalogue;
}) {
  return (
    <li className={`ar-option is-${option.verdict}`}>
      <details>
        <summary>
          <span className="ar-option-name">{tech.name}</span>
          <VerdictMark verdict={option.verdict} />
        </summary>
        <div className="ar-option-body">
          {option.checks.length === 0 ? (
            <p className="ws-help">No constraint applies to it.</p>
          ) : (
            <ul className="ar-checks">
              {option.checks.map((c) => {
                const spec = specOf.get(c.constraintId);
                return spec ? (
                  <CheckItem key={c.constraintId} check={c} spec={spec} techOf={techOf} catalogue={catalogue} />
                ) : null;
              })}
            </ul>
          )}
          <p className="ws-help">
            <a href={`#/technologies/${tech.id}`}>Every fact about {tech.name}</a>
          </p>
        </div>
      </details>
    </li>
  );
}

const RULE_DESCRIPTION = new Map<string, string>(RULES.map((r) => [r.id, r.description]));

function CheckItem({
  check,
  spec,
  techOf,
  catalogue,
}: {
  check: Check;
  spec: ConstraintSpec;
  techOf: Map<string, Technology>;
  catalogue: Catalogue;
}) {
  const day = today();
  const facts = check.facts.flatMap((ref) => {
    const t = techOf.get(ref.technology);
    const fact = t?.facts.find((f) => f.kind === ref.kind);
    return t && fact ? [{ tech: t, fact }] : [];
  });
  const groups = check.groups.flatMap((id) => {
    const g = catalogue.groups.find((x) => x.id === id);
    return g ? [g] : [];
  });
  return (
    <li className="ar-check">
      <p className="ar-check-head">
        <span className="ar-check-constraint">{constraintInWords(spec, catalogue)}</span>
        <VerdictMark verdict={check.verdict} />
      </p>
      <p>{checkInWords(check, spec, catalogue, formatDay)}</p>
      {facts.length > 0 && (
        <ul className="ar-facts" aria-label="The facts it used">
          {facts.map(({ tech, fact }) => (
            <li key={`${tech.id}-${fact.kind}`}>
              The “{KIND_LABEL[fact.kind]}” fact for {tech.name} was checked against <SourceLinks technology={tech} fact={fact} />{' '}
              on {formatDay(fact.checkedOn)}.{fact.note && <> Its note: {fact.note}</>}
              {isDue(fact.checkedOn, day) && (
                <>
                  {' '}
                  <span className="ws-badge tc-due-badge">Check again</span> That was more than 12 months ago.
                </>
              )}
            </li>
          ))}
          {groups.map((g) => (
            <li key={g.id}>
              The {g.members.length} countries of the {g.name} were checked against{' '}
              {g.sources.map((s, i) => (
                <span key={s.url}>
                  {i > 0 && ' and '}
                  <a href={s.url} target="_blank" rel="noopener noreferrer">
                    {s.title}
                    <span className="visually-hidden"> (opens in a new tab)</span>
                  </a>{' '}
                  ({s.publisher})
                </span>
              ))}{' '}
              on {formatDay(g.checkedOn)}.
            </li>
          ))}
        </ul>
      )}
      <p className="ws-help ar-rule">
        Rule {check.rule}: {RULE_DESCRIPTION.get(check.rule)}
      </p>
      {LEGAL_RULES.has(check.rule) && (
        <p className="ws-help tc-legal">Not legal advice: this is what the sources said on the days they were read.</p>
      )}
    </li>
  );
}

// ---------------------------------------------------------------------------
// Adding and changing a constraint
// ---------------------------------------------------------------------------

interface Draft {
  type: ConstraintType;
  platforms: string[];
  countries: string[];
  groups: string[];
  country: string;
  compliance: string;
  /** The part a compliance claim is asked of; empty for every service. */
  compliancePart: string;
  licence: 'open-source' | 'no-strong-copyleft';
  model: 'self-hosted' | 'managed';
  languages: string[];
  technology: string;
  part: string;
  months: string;
}

function draftOf(spec: ConstraintSpec | null, catalogue: Catalogue): Draft {
  const first = catalogue.technologies[0];
  const d: Draft = {
    type: spec?.type ?? 'platforms',
    platforms: [],
    countries: [],
    groups: [],
    country: '',
    compliance: COMPLIANCE[0],
    compliancePart: '',
    licence: 'open-source',
    model: 'managed',
    languages: [],
    technology: first?.id ?? '',
    part: first?.parts[0] ?? '',
    months: '12',
  };
  if (!spec) return d;
  switch (spec.type) {
    case 'platforms':
      return { ...d, platforms: spec.platforms };
    case 'data-stays-in':
      return { ...d, countries: spec.countries, groups: spec.groups };
    case 'works-in':
      return { ...d, country: spec.country };
    case 'compliance':
      return { ...d, compliance: spec.compliance, compliancePart: spec.part ?? '' };
    case 'licence':
      return { ...d, licence: spec.licence };
    case 'hosting-model':
      return { ...d, model: spec.model };
    case 'team-languages':
      return { ...d, languages: spec.languages };
    case 'integrates-with':
    case 'must-not-use':
      return { ...d, technology: spec.technology };
    case 'must-use':
      return { ...d, technology: spec.technology, part: spec.part };
    case 'supported':
      return { ...d, months: String(spec.months) };
    default:
      return d;
  }
}

function specOf(d: Draft): ConstraintSpec {
  switch (d.type) {
    case 'platforms':
      return {
        type: 'platforms',
        platforms: d.platforms as ConstraintPlatform[],
      };
    case 'offline':
      return { type: 'offline' };
    case 'data-stays-in':
      return { type: 'data-stays-in', countries: d.countries, groups: d.groups };
    case 'works-in':
      return { type: 'works-in', country: d.country };
    case 'compliance':
      return d.compliancePart
        ? { type: 'compliance', compliance: d.compliance, part: d.compliancePart }
        : { type: 'compliance', compliance: d.compliance };
    case 'licence':
      return { type: 'licence', licence: d.licence };
    case 'hosting-model':
      return { type: 'hosting-model', model: d.model };
    case 'team-languages':
      return { type: 'team-languages', languages: d.languages };
    case 'integrates-with':
      return { type: 'integrates-with', technology: d.technology };
    case 'must-use':
      return { type: 'must-use', technology: d.technology, part: d.part };
    case 'must-not-use':
      return { type: 'must-not-use', technology: d.technology };
    case 'supported':
      return { type: 'supported', months: Number(d.months) };
  }
}

const toggle = (list: string[], value: string, on: boolean) =>
  on ? [...list.filter((x) => x !== value), value] : list.filter((x) => x !== value);

function ConstraintDialog({
  view,
  engagement,
  catalogue,
  editing,
  onClose,
}: {
  view: ClientView;
  engagement: Engagement;
  catalogue: Catalogue;
  editing: Constraint | null;
  onClose: () => void;
}) {
  const consultant = useConsultant();
  const [typedName, setTypedName] = useState('');
  const [draft, setDraft] = useState<Draft>(() => draftOf(editing?.spec ?? null, catalogue));
  const [findingIds, setFindingIds] = useState<string[]>(editing?.findingIds ?? []);
  const [error, setError] = useState<string | null>(null);
  const set = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }));
  const { workspace, session } = view;
  const record: Finding[] = Object.values(workspace.findings)
    .filter((f) => f.engagementId === engagement.id && isInRecord(f))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  const waiting = Object.values(workspace.findings).filter((f) => f.engagementId === engagement.id && !isInRecord(f)).length;
  const countries = useMemo(
    () =>
      catalogue.countries.codes
        .map((code) => ({ code, name: countryName(code) }))
        .sort((a, b) => a.name.localeCompare(b.name, 'en')),
    [catalogue],
  );
  const technologies = useMemo(() => [...catalogue.technologies].sort((a, b) => a.name.localeCompare(b.name, 'en')), [catalogue]);
  const chosen = catalogue.technologies.find((t) => t.id === draft.technology);

  const technologySelect = (label: string) => (
    <DialogField label={label}>
      {(id) => (
        <select
          id={id}
          className="ws-input ws-select"
          value={draft.technology}
          onChange={(e) => {
            const t = catalogue.technologies.find((x) => x.id === e.target.value);
            set({ technology: e.target.value, part: t?.parts.includes(draft.part as Part) ? draft.part : (t?.parts[0] ?? '') });
          }}
        >
          {!chosen && <option value={draft.technology}>{draft.technology} (no longer in this catalogue)</option>}
          {technologies.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
      )}
    </DialogField>
  );

  let fields: ReactNode = null;
  switch (draft.type) {
    case 'platforms':
      fields = (
        <fieldset className="ws-field ws-fieldset">
          <legend className="ws-label">It must run on</legend>
          {CONSTRAINT_PLATFORMS.map((p) => (
            <label key={p} className="ws-choice">
              <input
                type="checkbox"
                checked={draft.platforms.includes(p)}
                onChange={(e) => set({ platforms: toggle(draft.platforms, p, e.target.checked) })}
              />
              <span>{PLATFORM_LABEL[p]}</span>
            </label>
          ))}
        </fieldset>
      );
      break;
    case 'offline':
      fields = <p className="ws-help">Web front ends and mobile apps must keep working without the internet.</p>;
      break;
    case 'data-stays-in':
      fields = (
        <>
          <fieldset className="ws-field ws-fieldset">
            <legend className="ws-label">Groups of countries</legend>
            {draft.groups
              .filter((id) => !catalogue.groups.some((g) => g.id === id))
              .map((id) => (
                <label key={id} className="ws-choice">
                  <input type="checkbox" checked onChange={() => set({ groups: toggle(draft.groups, id, false) })} />
                  <span>{id} (no longer in this catalogue)</span>
                </label>
              ))}
            {catalogue.groups.map((g) => (
              <label key={g.id} className="ws-choice">
                <input
                  type="checkbox"
                  checked={draft.groups.includes(g.id)}
                  onChange={(e) => set({ groups: toggle(draft.groups, g.id, e.target.checked) })}
                />
                <span>
                  The {g.name} ({count(g.members.length, 'country', 'countries')})
                </span>
              </label>
            ))}
          </fieldset>
          <DialogField label="Add a country">
            {(id) => (
              <select
                id={id}
                className="ws-input ws-select"
                value=""
                onChange={(e) => e.target.value && set({ countries: toggle(draft.countries, e.target.value, true) })}
              >
                <option value="">Choose a country</option>
                {countries
                  .filter((c) => !draft.countries.includes(c.code))
                  .map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
              </select>
            )}
          </DialogField>
          {draft.countries.length > 0 && (
            <ul className="ar-chosen" aria-label="Countries chosen">
              {draft.countries.map((code) => (
                <li key={code}>
                  {countryName(code)}{' '}
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remove ${countryName(code)}`}
                    onClick={() => set({ countries: toggle(draft.countries, code, false) })}
                  >
                    <Icon name="x" size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="ws-help">Hosting and services the vendor runs need a region in one of them.</p>
        </>
      );
      break;
    case 'works-in':
      fields = (
        <DialogField label="Country">
          {(id) => (
            <select
              id={id}
              className="ws-input ws-select"
              value={draft.country}
              onChange={(e) => set({ country: e.target.value })}
            >
              <option value="">Choose a country</option>
              {draft.country && !catalogue.countries.codes.includes(draft.country as never) && (
                <option value={draft.country}>{draft.country} (no longer in this catalogue)</option>
              )}
              {countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </DialogField>
      );
      break;
    case 'compliance':
      fields = (
        <DialogField label="Compliance">
          {(id) => (
            <select
              id={id}
              className="ws-input ws-select"
              value={draft.compliance}
              onChange={(e) => set({ compliance: e.target.value })}
            >
              {COMPLIANCE.map((c) => (
                <option key={c} value={c}>
                  {COMPLIANCE_LABEL[c]}
                </option>
              ))}
            </select>
          )}
        </DialogField>
      );
      fields = (
        <>
          {fields}
          <DialogField label="Asked of">
            {(id) => (
              <select
                id={id}
                className="ws-input ws-select"
                value={draft.compliancePart}
                onChange={(e) => set({ compliancePart: e.target.value })}
              >
                <option value="">Every service</option>
                {SERVICE_PARTS.map((p) => (
                  <option key={p} value={p}>
                    {PART_LABEL[p]}
                  </option>
                ))}
              </select>
            )}
          </DialogField>
          <p className="ws-help">
            {draft.compliancePart
              ? `Each option for ${PART_LABEL[draft.compliancePart as Part].toLowerCase()} must claim it, as the vendor runs it.`
              : 'Hosting, and each service the vendor runs, must claim it.'}
          </p>
        </>
      );
      break;
    case 'licence':
      fields = (
        <DialogField label="Licence">
          {(id) => (
            <select
              id={id}
              className="ws-input ws-select"
              value={draft.licence}
              onChange={(e) => set({ licence: e.target.value as Draft['licence'] })}
            >
              <option value="open-source">Open source only</option>
              <option value="no-strong-copyleft">No strong copyleft licence</option>
            </select>
          )}
        </DialogField>
      );
      break;
    case 'hosting-model':
      fields = (
        <DialogField label="Hosting">
          {(id) => (
            <select
              id={id}
              className="ws-input ws-select"
              value={draft.model}
              onChange={(e) => set({ model: e.target.value as Draft['model'] })}
            >
              <option value="managed">Managed services only</option>
              <option value="self-hosted">Self-hosted only</option>
            </select>
          )}
        </DialogField>
      );
      break;
    case 'team-languages':
      fields = (
        <fieldset className="ws-field ws-fieldset">
          <legend className="ws-label">The team knows</legend>
          <div className="ar-choices">
            {LANGUAGES.map((l) => (
              <label key={l} className="ws-choice">
                <input
                  type="checkbox"
                  checked={draft.languages.includes(l)}
                  onChange={(e) => set({ languages: toggle(draft.languages, l, e.target.checked) })}
                />
                <span>{LANGUAGE[l]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      );
      break;
    case 'integrates-with':
      fields = technologySelect('It must work with');
      break;
    case 'must-not-use':
      fields = technologySelect('It must not use');
      break;
    case 'must-use':
      fields = (
        <>
          {technologySelect('It must use')}
          <DialogField label="For">
            {(id) => (
              <select id={id} className="ws-input ws-select" value={draft.part} onChange={(e) => set({ part: e.target.value })}>
                {(chosen?.parts ?? []).map((p) => (
                  <option key={p} value={p}>
                    {PART_LABEL[p]}
                  </option>
                ))}
              </select>
            )}
          </DialogField>
        </>
      );
      break;
    case 'supported':
      fields = (
        <DialogField label="A release in the last (months)">
          {(id) => (
            <input
              id={id}
              className="ws-input"
              type="number"
              min={1}
              max={120}
              step={1}
              value={draft.months}
              onChange={(e) => set({ months: e.target.value })}
            />
          )}
        </DialogField>
      );
      break;
  }

  return (
    <FormDialog
      title={editing ? 'Change the constraint' : 'Add a constraint'}
      submitLabel={editing ? 'Save' : 'Add constraint'}
      error={error}
      onClose={onClose}
      onSubmit={async () => {
        const name = await nameFor(consultant, typedName);
        if (!name) return setError('Give your name, so the constraint says who entered it.');
        const spec = specOf(draft);
        const problem = editing
          ? step(session, 'Change a constraint', (ws) =>
              editConstraint(ws, editing.id, { spec, findingIds }, name, now(), catalogue),
            )
          : step(session, 'Add a constraint', (ws) => {
              const added = addConstraint(ws, { engagementId: engagement.id, spec, findingIds }, name, now(), catalogue);
              return added.ok ? ok(added.value.workspace) : added;
            });
        if (problem) return setError(problem);
        onClose();
      }}
    >
      <NameField consultant={consultant} value={typedName} onChange={setTypedName} />
      {editing && unknownNames(editing.spec, catalogue).length > 0 && (
        <p className="ws-help">
          {unknownNamesInWords(unknownNames(editing.spec, catalogue))}. Keep it to change only its findings, or choose another.
        </p>
      )}
      <DialogField label="Type">
        {(id) => (
          <select
            id={id}
            className="ws-input ws-select"
            value={draft.type}
            onChange={(e) => set({ type: e.target.value as ConstraintType })}
          >
            {CONSTRAINT_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABEL[t]}
              </option>
            ))}
          </select>
        )}
      </DialogField>
      {fields}
      <fieldset className="ws-field ws-fieldset">
        <legend className="ws-label">It rests on these findings</legend>
        {record.length === 0 ? (
          <p className="ws-help">The engagement’s record has no findings yet, so this will be your own.</p>
        ) : (
          <div className="ar-choices is-column">
            {record.map((f) => (
              <label key={f.id} className="ws-choice">
                <input
                  type="checkbox"
                  checked={findingIds.includes(f.id)}
                  onChange={(e) => setFindingIds((ids) => toggle(ids, f.id, e.target.checked))}
                />
                <span>
                  {f.statement} <span className="ws-muted">({STATUS_LABEL[f.status]})</span>
                </span>
              </label>
            ))}
          </div>
        )}
        <p className="ws-help">
          Tick none for a constraint of your own.
          {waiting > 0 && ` ${count(waiting, 'finding')} waiting for review can’t be linked until accepted.`}
        </p>
      </fieldset>
    </FormDialog>
  );
}
