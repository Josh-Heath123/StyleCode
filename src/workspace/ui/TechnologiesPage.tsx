import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  COMPLIANCE_LABEL,
  KIND_LABEL,
  LEGAL_KINDS,
  PART_GROUPS,
  PART_LABEL,
  regionsByCountry,
  regionsSummary,
  technologiesIn,
  valueInWords,
} from '../../catalogue/describe';
import { dueFacts, isDue } from '../../catalogue/due';
import type { Catalogue, Fact, Technology } from '../../catalogue/types';
import { PARTS, type Part } from '../../catalogue/vocabulary';
import { today } from '../time';
import { count, formatDay, Page, WorkspaceHeader } from './chrome';

/**
 * The Technologies page (Workspace Phase 5, decisions 9 and 11; ADR-0010): the catalogue shipped with StyleCode,
 * read-only and the same for every client. It lists technologies by part, with a filter, and each technology's facts
 * with their sources and the day they were read. A fact read more than 12 months ago shows "check again", worked out
 * on this computer's clock. Nothing here is AI's, and nothing here is a client's.
 */

/** The catalogue, loaded when the page opens: it is built from `catalogue/` and checked at build time. */
function useCatalogue(): { catalogue: Catalogue | null; error: string | null } {
  const [state, setState] = useState<{ catalogue: Catalogue | null; error: string | null }>({ catalogue: null, error: null });
  useEffect(() => {
    let alive = true;
    import('virtual:stylecode-catalogue').then(
      (module) => alive && setState({ catalogue: module.default, error: null }),
      (failure: Error) => alive && setState({ catalogue: null, error: failure.message }),
    );
    return () => {
      alive = false;
    };
  }, []);
  return state;
}

export function TechnologiesPage({ technologyId }: { technologyId: string | null }) {
  const { catalogue, error } = useCatalogue();
  const day = today();
  let body: ReactNode;
  if (error)
    body = (
      <Page title="Technologies">
        <p className="ws-error" role="alert">
          The catalogue couldn’t be loaded. {error}
        </p>
      </Page>
    );
  else if (!catalogue)
    body = (
      <Page title="Technologies">
        <p className="ws-muted" role="status">
          Loading the catalogue…
        </p>
      </Page>
    );
  else if (technologyId === null) body = <TechnologyList catalogue={catalogue} today={day} />;
  else {
    const technology = catalogue.technologies.find((t) => t.id === technologyId);
    body = technology ? (
      <TechnologyView catalogue={catalogue} technology={technology} today={day} />
    ) : (
      <Page title="Not in the catalogue" crumbs={[{ label: 'Technologies', href: '#/technologies' }, { label: technologyId }]}>
        <p className="ws-muted">
          The catalogue has no technology called “{technologyId}”. <a href="#/technologies">See every technology</a>
        </p>
      </Page>
    );
  }
  return (
    <>
      <WorkspaceHeader current="technologies" />
      {body}
    </>
  );
}

function catalogueLine(catalogue: Catalogue): string {
  return `Catalogue version ${catalogue.version}, of ${formatDay(catalogue.date)}.`;
}

function TechnologyList({ catalogue, today }: { catalogue: Catalogue; today: string }) {
  const [part, setPart] = useState<Part | ''>('');
  const [name, setName] = useState('');
  const [onlyDue, setOnlyDue] = useState(false);
  const due = useMemo(() => dueFacts(catalogue, today), [catalogue, today]);
  const dueCount = (t: Technology) => t.facts.filter((f) => isDue(f.checkedOn, today)).length;

  const query = name.trim().toLowerCase();
  const matches = (t: Technology) =>
    (part === '' || t.parts.includes(part)) &&
    (query === '' || t.name.toLowerCase().includes(query)) &&
    (!onlyDue || dueCount(t) > 0);
  const shown = catalogue.technologies.filter(matches).length;
  const total = catalogue.technologies.length;

  return (
    <Page
      title="Technologies"
      lede="What each technology’s own pages said, and the day they were read. The catalogue is the same for every client and can’t be changed here: it comes with StyleCode."
    >
      <p className="ws-muted tc-version">{catalogueLine(catalogue)}</p>

      <section className="ws-card tc-due" aria-labelledby="due-title">
        <h2 id="due-title">To check again</h2>
        {due.length === 0 ? (
          <p className="ws-muted">No fact is due. Every fact was checked in the last 12 months.</p>
        ) : (
          <>
            <p className="ws-help">
              {due.length === 1
                ? '1 fact was read more than 12 months ago. Its source may have changed since.'
                : `${due.length} facts were read more than 12 months ago. Their sources may have changed since.`}
            </p>
            <ul className="tc-due-list">
              {due.map(({ technology, fact }) => (
                <li key={`${technology.id}/${fact.kind}`}>
                  <a href={`#/technologies/${technology.id}`}>{technology.name}</a>: {KIND_LABEL[fact.kind].toLowerCase()},
                  checked on {formatDay(fact.checkedOn)}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <div className="ws-filters" role="group" aria-label="Filter the technologies">
        <label className="ws-inline">
          Part
          <select className="ws-input ws-select" value={part} onChange={(e) => setPart(e.target.value as Part | '')}>
            <option value="">All parts</option>
            {PARTS.map((p) => (
              <option key={p} value={p}>
                {PART_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="ws-inline">
          Name
          <input
            type="search"
            className="ws-input tc-search"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Any"
          />
        </label>
        <label className="ws-inline">
          <input type="checkbox" checked={onlyDue} onChange={(e) => setOnlyDue(e.target.checked)} />
          Only those with a fact to check again
        </label>
        <span className="ws-muted" role="status">
          {shown === total
            ? count(total, 'technology', 'technologies')
            : `${shown} of ${count(total, 'technology', 'technologies')}`}
        </span>
      </div>
      {shown === 0 && <p className="ws-muted">No technology matches these filters.</p>}

      {PART_GROUPS.map((group) => {
        const parts = group.parts.filter((p) => technologiesIn(catalogue.technologies, [p]).some(matches));
        if (parts.length === 0) return null;
        const id = `part-${group.parts[0]}`;
        return (
          <section key={group.title} className="ws-group" aria-labelledby={id}>
            <h2 id={id}>{group.title}</h2>
            {parts.map((p) => {
              const list = technologiesIn(catalogue.technologies, [p]).filter(matches);
              return (
                <div key={p} className="tc-part">
                  {group.parts.length > 1 && <h3 className="tc-part-title">{PART_LABEL[p]}</h3>}
                  <ul className="ws-list">
                    {list.map((t) => {
                      const n = dueCount(t);
                      return (
                        <li key={t.id}>
                          <a className="ws-row" href={`#/technologies/${t.id}`}>
                            <span className="ws-row-main">
                              <span className="ws-row-title">{t.name}</span>
                              <span className="ws-row-sub">{t.about}</span>
                            </span>
                            {n > 0 && <span className="ws-badge tc-due-badge">{count(n, 'fact')} to check again</span>}
                            <span className="ws-row-meta">{count(t.facts.length, 'fact')}</span>
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        );
      })}
    </Page>
  );
}

function TechnologyView({ catalogue, technology, today }: { catalogue: Catalogue; technology: Technology; today: string }) {
  const nameOf = (id: string) => catalogue.technologies.find((t) => t.id === id)?.name ?? id;
  return (
    <Page
      title={technology.name}
      crumbs={[{ label: 'Technologies', href: '#/technologies' }, { label: technology.name }]}
      lede={technology.about}
    >
      <p className="ws-muted tc-version">
        {technology.parts.length === 1 ? 'Part' : 'Parts'}: {technology.parts.map((p) => PART_LABEL[p]).join(', ')}.{' '}
        {catalogueLine(catalogue)}
      </p>
      {technology.facts.length === 0 ? (
        <p className="ws-muted">The catalogue has no facts about {technology.name} yet.</p>
      ) : (
        <ul className="tc-facts" aria-label={`Facts about ${technology.name}`}>
          {technology.facts.map((fact) => (
            <FactCard key={fact.kind} technology={technology} fact={fact} today={today} nameOf={nameOf} />
          ))}
        </ul>
      )}
    </Page>
  );
}

function FactCard({
  technology,
  fact,
  today,
  nameOf,
}: {
  technology: Technology;
  fact: Fact;
  today: string;
  nameOf: (id: string) => string;
}) {
  const due = isDue(fact.checkedOn, today);
  const headingId = `fact-${fact.kind}`;
  return (
    <li className={`tc-fact${due ? ' is-due' : ''}`}>
      <div className="tc-fact-head">
        <h2 id={headingId}>{KIND_LABEL[fact.kind]}</h2>
        {due && <span className="ws-badge tc-due-badge">Check again</span>}
      </div>
      <FactValue fact={fact} nameOf={nameOf} />
      {fact.note && <p className="tc-note">{fact.note}</p>}
      {LEGAL_KINDS.has(fact.kind) && (
        <p className="ws-help tc-legal">Not legal advice: this is what the source said on the day it was read.</p>
      )}
      <p className="tc-source">
        Checked against{' '}
        {fact.sources.map((key, i) => {
          const source = technology.sources[key];
          return (
            <span key={key}>
              {i > 0 && (i === fact.sources.length - 1 ? ' and ' : ', ')}
              <a href={source.url} target="_blank" rel="noopener noreferrer">
                {source.title}
                <span className="visually-hidden"> (opens in a new tab)</span>
              </a>{' '}
              ({source.publisher})
            </span>
          );
        })}{' '}
        on {formatDay(fact.checkedOn)}.{due && <> That was more than 12 months ago, so it may have changed: check it again.</>}
      </p>
    </li>
  );
}

function FactValue({ fact, nameOf }: { fact: Fact; nameOf: (id: string) => string }) {
  switch (fact.kind) {
    case 'compliance':
      return (
        <div className="tc-value">
          {fact.value.held.length > 0 && (
            <>
              <p className="tc-claims-title">Its own pages claim:</p>
              <ul className="tc-claims">
                {fact.value.held.map((c) => (
                  <li key={c}>{COMPLIANCE_LABEL[c]}</li>
                ))}
              </ul>
            </>
          )}
          {fact.value.notHeld.length > 0 && (
            <>
              <p className="tc-claims-title">Its own pages say it doesn’t hold:</p>
              <ul className="tc-claims">
                {fact.value.notHeld.map((c) => (
                  <li key={c}>{COMPLIANCE_LABEL[c]}</li>
                ))}
              </ul>
            </>
          )}
          <p className="ws-help">Anything not listed here can’t be told from the catalogue.</p>
        </div>
      );
    case 'regions': {
      const byCountry = regionsByCountry(fact.value);
      const list = (
        <ul className="tc-regions">
          {byCountry.map((c) => (
            <li key={c.country}>
              {c.regions.length ? (
                <>
                  <span className="tc-country">{c.country}:</span> {c.regions.join(', ')}
                </>
              ) : (
                <span className="tc-country">{c.country}</span>
              )}
            </li>
          ))}
        </ul>
      );
      return (
        <div className="tc-value">
          {fact.value.length <= 6 ? (
            list
          ) : (
            <details className="tc-more">
              <summary>{regionsSummary(fact.value)}</summary>
              {list}
            </details>
          )}
        </div>
      );
    }
    case 'host-databases':
      return (
        <p className="tc-value">
          <Linked ids={fact.value} nameOf={nameOf} />
        </p>
      );
    case 'requires':
      return (
        <p className="tc-value">
          {fact.value.map((r, i) => (
            <span key={i}>
              {i > 0 && (i === fact.value.length - 1 ? ' and ' : ', ')}
              {'technology' in r ? (
                <a href={`#/technologies/${r.technology}`}>{nameOf(r.technology)}</a>
              ) : (
                `a ${PART_LABEL[r.part].toLowerCase()}`
              )}
            </span>
          ))}
        </p>
      );
    default:
      return <p className="tc-value">{valueInWords(fact, { nameOf, day: formatDay })}</p>;
  }
}

function Linked({ ids, nameOf }: { ids: string[]; nameOf: (id: string) => string }) {
  return (
    <>
      {ids.map((id, i) => (
        <span key={id}>
          {i > 0 && (i === ids.length - 1 ? ' and ' : ', ')}
          <a href={`#/technologies/${id}`}>{nameOf(id)}</a>
        </span>
      ))}
    </>
  );
}
