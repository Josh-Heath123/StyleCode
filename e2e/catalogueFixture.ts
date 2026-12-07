import type { Page } from '@playwright/test';
import { catalogueModule } from '../scripts/catalogue-plugin.ts';
import { readCatalogueFiles } from '../scripts/catalogue-files.ts';
import { latestToday, validateCatalogue } from '../src/catalogue/validate.ts';
import type { Catalogue } from '../src/catalogue/types.ts';

/**
 * The catalogue in browser tests (Workspace Phase 5, WP4). The app reads the catalogue as one module built from
 * `catalogue/` (scripts/catalogue-plugin.ts). A test that needs facts of its own, such as one read more than a year
 * ago, serves the module built from `e2e/fixtures/catalogue/` in its place, checked by the same rules. Nothing in the
 * app changes for it.
 */

/** Serve the fixture catalogue to this page instead of the real one. */
export async function useFixtureCatalogue(page: Page): Promise<void> {
  const body = catalogueModule('e2e/fixtures/catalogue');
  await page.route(/virtual:stylecode-catalogue/, (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body }),
  );
}

/** The real catalogue, as the app builds it. */
export function realCatalogue(): Catalogue {
  const result = validateCatalogue(readCatalogueFiles('catalogue').files, latestToday());
  if (!result.ok) throw new Error(result.problems.join('\n'));
  return result.catalogue;
}

/** The day the tests' clock shows: every real fact was read in the 12 months before it, and the fixture's old one wasn't. */
export const CATALOGUE_TODAY = new Date('2026-12-07T10:00:00');
