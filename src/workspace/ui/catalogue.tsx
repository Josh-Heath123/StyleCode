import { useEffect, useState } from 'react';
import type { Catalogue, Fact, Technology } from '../../catalogue/types';

/**
 * The shipped catalogue in the app (Workspace Phase 5; ADR-0010), shared by the Technologies and Architecture pages:
 * loaded when a page first needs it, built from `catalogue/` and checked at build time. Nothing is fetched from the
 * network.
 */
export function useCatalogue(): { catalogue: Catalogue | null; error: string | null } {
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

/** A fact's sources, each a link that opens in a new tab, with its publisher: "Title (Publisher) and Title (Publisher)". */
export function SourceLinks({ technology, fact }: { technology: Technology; fact: Fact }) {
  return (
    <>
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
      })}
    </>
  );
}
