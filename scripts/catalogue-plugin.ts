/**
 * The catalogue in the app (Workspace Phase 5, WP4; ADR-0010): a Vite plugin that reads `catalogue/` at build time,
 * checks it with the same rules as `npm run check:catalogue`, and serves the checked catalogue as the module
 * `virtual:stylecode-catalogue`. A catalogue that fails its check fails the build (and shows the problems in the dev
 * server), so the app never shows an unchecked fact. Nothing is fetched at run time.
 */
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';
import type { Catalogue } from '../src/catalogue/types.ts';
import { latestToday, validateCatalogue } from '../src/catalogue/validate.ts';
import { readCatalogueFiles } from './catalogue-files.ts';

export const CATALOGUE_MODULE = 'virtual:stylecode-catalogue';
const RESOLVED = `\0${CATALOGUE_MODULE}`;

/** The checked catalogue in `root`, or an error listing every problem. The workspace server checks constraints with it. */
export function loadCatalogue(root: string, today = latestToday()): Catalogue {
  const { files, problems } = readCatalogueFiles(root);
  const result = validateCatalogue(files, today);
  const all = [...problems, ...(result.ok ? [] : result.problems)];
  if (all.length > 0 || !result.ok)
    throw new Error(`The catalogue in ${root} has ${all.length} problem(s):\n${all.map((p) => `  ${p}`).join('\n')}`);
  return result.catalogue;
}

/** The module's code for the catalogue in `root`, or an error listing every problem. */
export function catalogueModule(root: string, today = latestToday()): string {
  return `export default ${JSON.stringify(loadCatalogue(root, today))};\n`;
}

export function stylecodeCatalogue(): Plugin {
  let root = resolve('catalogue');
  return {
    name: 'stylecode-catalogue',
    configResolved(config) {
      root = resolve(config.root, 'catalogue');
    },
    resolveId(id) {
      return id === CATALOGUE_MODULE ? RESOLVED : null;
    },
    load(id) {
      if (id !== RESOLVED) return null;
      const { files } = readCatalogueFiles(root);
      this.addWatchFile(join(root, 'CATALOGUE.json'));
      this.addWatchFile(join(root, 'countries.json'));
      for (const name of Object.keys(files.technologies)) this.addWatchFile(join(root, 'technologies', name));
      for (const name of Object.keys(files.groups)) this.addWatchFile(join(root, 'groups', name));
      return catalogueModule(root);
    },
  };
}
