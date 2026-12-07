import { expect, test, type Locator, type Page } from '@playwright/test';
import { CATALOGUE_TODAY, realCatalogue } from './catalogueFixture';
import { withConstraints } from './rolePlayed';

/**
 * The Architecture page, part one (Workspace Phase 5, decisions 12 and 15): an engagement's technical constraints,
 * entered by the consultant and linked to findings, and the options for each part with the rules engine's result,
 * its reasons and the facts behind them, each fact linked to its source with its date. Fits never says recommended.
 */

test.beforeEach(async ({ page }) => {
  // "Check again" depends on today's date (decision 9); the engine's results don't.
  await page.clock.setFixedTime(CATALOGUE_TODAY);
});

/** One part's list of options. */
const optionsFor = (page: Page, part: string): Locator => page.getByRole('list', { name: `Options for ${part}` });
/** An option's row, by its technology's name. */
const option = (list: Locator, name: string): Locator =>
  list.locator(':scope > li').filter({ has: list.page().locator('summary', { hasText: new RegExp(`^${name}`) }) });

test('constraints are entered, linked to findings, changed and deleted after asking, from the engagement page', async ({
  page,
}) => {
  const id = await withConstraints(page, 'karoo-freight', { constraints: false });
  await page.goto(`/#/c/${id}/e/en_1`);
  const card = page.getByRole('region', { name: 'Architecture' });
  await expect(card).toContainText('No technical constraints yet.');
  await card.getByRole('link', { name: 'Open the architecture' }).click();
  await expect(page).toHaveURL(new RegExp(`#/c/${id}/e/en_1/architecture$`));
  await expect(page.getByRole('heading', { level: 1, name: 'Architecture' })).toBeFocused();
  await expect(page.getByText('not that it’s recommended')).toBeVisible();
  await expect(page.getByText('With no constraints yet, every option fits.')).toBeVisible();

  // A constraint resting on an assumption.
  await page.getByRole('button', { name: 'Add a constraint', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Add a constraint' });
  await dialog.getByLabel('Type').selectOption({ label: 'Platforms it must run on' });
  await dialog.getByRole('checkbox', { name: 'Android', exact: true }).check();
  await dialog.getByRole('checkbox', { name: /Most drivers have their own Android phones/ }).check();
  await dialog.getByRole('button', { name: 'Add constraint' }).click();
  await expect(dialog).toBeHidden();
  const constraints = page.getByRole('list', { name: 'Constraints' }).locator(':scope > li');
  const android = constraints.filter({ hasText: 'Runs on Android' });
  const works = constraints.filter({ hasText: 'The business works in South Africa' });
  await expect(constraints).toHaveCount(1);
  await expect(android.getByRole('heading', { name: 'Runs on Android' })).toBeVisible();
  await expect(android).toContainText('Assumption');
  await expect(android).toContainText('Rests on an assumption');
  await expect(android).toContainText('Most drivers have their own Android phones');

  // The options follow at once: iOS alone doesn't run on Android.
  const mobile = optionsFor(page, 'mobile app');
  await expect(option(mobile, 'Native iOS')).toContainText('Doesn’t fit');
  await expect(option(mobile, 'Native Android')).toContainText('Fits');

  // The consultant's own.
  await page.getByRole('button', { name: 'Add a constraint', exact: true }).click();
  await dialog.getByLabel('Type').selectOption({ label: 'The business works in a country' });
  await dialog.getByLabel('Country').selectOption({ label: 'South Africa' });
  await dialog.getByRole('button', { name: 'Add constraint' }).click();
  await expect(constraints).toHaveCount(2);
  await expect(works).toContainText('The consultant’s own');

  // A compliance claim asked of one part.
  await page.getByRole('button', { name: 'Add a constraint', exact: true }).click();
  await dialog.getByLabel('Type').selectOption({ label: 'Must claim a compliance' });
  await dialog.getByLabel('Compliance').selectOption({ label: 'ISO/IEC 27001 certification' });
  await dialog.getByLabel('Asked of').selectOption({ label: 'Hosting' });
  await expect(dialog.getByText('Each option for hosting must claim it')).toBeVisible();
  await dialog.getByRole('button', { name: 'Add constraint' }).click();
  await expect(constraints.filter({ hasText: 'Hosting claims ISO/IEC 27001 certification' })).toHaveCount(1);
  await expect(option(optionsFor(page, 'hosting'), 'xneelo')).toContainText('Doesn’t fit');
  await page.getByRole('button', { name: 'Delete “Hosting claims ISO/IEC 27001 certification”' }).click();
  await page.getByRole('dialog', { name: 'Delete constraint' }).getByRole('button', { name: 'Delete constraint' }).click();

  // Changed: linked to a confirmed finding instead.
  await page.getByRole('button', { name: 'Change “Runs on Android”' }).click();
  const change = page.getByRole('dialog', { name: 'Change the constraint' });
  await change.getByRole('checkbox', { name: /Most drivers have their own Android phones/ }).uncheck();
  await change.getByRole('checkbox', { name: /must work offline for hours/ }).check();
  await change.getByRole('button', { name: 'Save' }).click();
  await expect(change).toBeHidden();
  await expect(android).toContainText('Confirmed');
  await expect(android).not.toContainText('Rests on an assumption');

  // Deleting asks first; cancelling keeps it.
  await page.getByRole('button', { name: 'Delete “The business works in South Africa”' }).click();
  const ask = page.getByRole('dialog', { name: 'Delete constraint' });
  await expect(ask).toContainText('The findings it rests on stay in the record.');
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(constraints).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete “The business works in South Africa”' }).click();
  await ask.getByRole('button', { name: 'Delete constraint' }).click();
  await expect(constraints).toHaveCount(1);
  await page.getByRole('button', { name: 'Undo Delete a constraint' }).click();
  await expect(constraints).toHaveCount(2);

  // Saved, and counted on the engagement page.
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
  await page.reload();
  await expect(constraints).toHaveCount(2);
  await page.goto(`/#/c/${id}/e/en_1`);
  await expect(page.getByRole('region', { name: 'Architecture' })).toContainText(
    '2 technical constraints, 1 not resting on a finding.',
  );
});

test('Karoo Freight’s options say why one doesn’t fit and which fact is missing where the catalogue can’t tell', async ({
  page,
}) => {
  const catalogue = realCatalogue();
  const id = await withConstraints(page, 'karoo-freight');
  await page.goto(`/#/c/${id}/e/en_1/architecture`);
  await expect(page.getByRole('list', { name: 'Constraints' }).locator(':scope > li')).toHaveCount(5);
  await expect(page.getByText(`from catalogue version ${catalogue.version}`)).toBeVisible();
  await expect(page.getByText('Against 5 constraints.')).toBeVisible();

  // Doesn't fit, opened: the rule, its reason and the fact behind it, linked to its source with its date.
  const mobile = optionsFor(page, 'mobile app');
  const ios = option(mobile, 'Native iOS');
  await ios.locator('summary').click();
  const platforms = ios.getByRole('listitem').filter({ hasText: 'Runs on Android' });
  await expect(platforms).toContainText('Doesn’t fit');
  await expect(platforms).toContainText('Its platforms don’t include Android.');
  await expect(platforms).toContainText('Rule R-PLATFORMS');
  const iosFacts = catalogue.technologies.find((t) => t.id === 'ios-native')!;
  const platformFact = iosFacts.facts.find((f) => f.kind === 'platforms')!;
  const source = iosFacts.sources[platformFact.sources[0]];
  await expect(
    platforms.getByRole('link', { name: new RegExp(source.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }),
  ).toHaveAttribute('href', source.url);
  await expect(platforms).toContainText('was checked against');

  // Can't tell, opened: the missing fact named.
  const rn = option(mobile, 'React Native');
  await expect(rn.locator('summary')).toContainText('Can’t tell');
  await rn.locator('summary').click();
  await expect(rn).toContainText('The catalogue has no “Works offline” fact for React Native, so it can’t tell.');

  // Hosting: place results aren't legal advice, and say what's missing.
  const hosting = optionsFor(page, 'hosting');
  const aws = option(hosting, 'Amazon Web Services');
  await aws.locator('summary').click();
  await expect(aws).toContainText('Not legal advice');
  await expect(aws).toContainText('The catalogue has no “Where a business can use it” fact for Amazon Web Services');
  await expect(aws.getByRole('listitem').filter({ hasText: 'Data stays in South Africa' })).toContainText('Fits');

  // Nothing says recommended or verified.
  await expect(page.getByText(/recommended(?! by)/i).filter({ hasNotText: 'not that it’s recommended' })).toHaveCount(0);
  await expect(page.getByText(/verified/i)).toHaveCount(0);
});

test('the Netherlands practice’s hosting: a group of countries from the catalogue, and a compliance claim its host says it doesn’t hold', async ({
  page,
}) => {
  const id = await withConstraints(page, 'netherlands-physio');
  await page.goto(`/#/c/${id}/e/en_1/architecture`);
  await page.getByRole('combobox', { name: 'Part' }).selectOption({ label: 'Hosting' });
  await expect(optionsFor(page, 'mobile app')).toHaveCount(0);
  const hosting = optionsFor(page, 'hosting');
  const xneelo = option(hosting, 'xneelo');
  await expect(xneelo.locator('summary')).toContainText('Doesn’t fit');
  await xneelo.locator('summary').click();
  const iso = xneelo.getByRole('listitem').filter({ hasText: 'Hosting claims ISO/IEC 27001 certification' });
  await expect(iso).toContainText('Its own pages say it doesn’t hold ISO/IEC 27001 certification.');
  await expect(iso).toContainText('Not legal advice');
  const eu = xneelo.getByRole('listitem').filter({ hasText: 'Data stays in the European Union' });
  await expect(eu).toContainText(/The 27 countries of the European Union were checked against/);
  await expect(xneelo).toContainText('The business works in the Netherlands');
  // Its ISO 27001 claim is asked of hosting alone, so its payments aren't judged by it.
  await page.getByRole('combobox', { name: 'Part' }).selectOption({ label: 'Payments' });
  const stripe = option(optionsFor(page, 'payments'), 'Stripe');
  await stripe.locator('summary').click();
  await expect(stripe).not.toContainText('ISO/IEC 27001');
});

test('a constraint naming a technology this catalogue no longer has keeps the client editable, and its options can’t tell (ADR-0010)', async ({
  page,
}) => {
  const id = await withConstraints(page, 'karoo-freight', {
    extra: [
      { id: 'cn_kf_gone', spec: { type: 'must-use', technology: 'gone-from-the-catalogue', part: 'database' }, findingIds: [] },
    ],
  });
  await page.goto(`/#/c/${id}/e/en_1/architecture`);
  const gone = page
    .getByRole('list', { name: 'Constraints' })
    .locator(':scope > li')
    .filter({ hasText: 'Uses gone-from-the-catalogue' });
  await expect(gone).toContainText('“gone-from-the-catalogue” is no longer in this catalogue');
  const postgres = option(optionsFor(page, 'database'), 'PostgreSQL');
  await expect(postgres.locator('summary')).toContainText('Can’t tell');
  await postgres.locator('summary').click();
  await expect(postgres).toContainText('“gone-from-the-catalogue” is no longer in this catalogue, so it can’t tell.');

  // Not read-only: its findings can still change, and it can't be changed to name another that isn't there.
  await page.getByRole('button', { name: 'Change “Uses gone-from-the-catalogue for database”' }).click();
  const change = page.getByRole('dialog', { name: 'Change the constraint' });
  await expect(change).toContainText('Keep it to change only its findings, or choose another.');
  await change.getByRole('checkbox', { name: /must work offline for hours/ }).check();
  await change.getByRole('button', { name: 'Save' }).click();
  await expect(change).toBeHidden();
  await expect(gone).toContainText('Confirmed');
  await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
});

test('the Architecture page works from the keyboard alone', async ({ page }) => {
  const id = await withConstraints(page, 'karoo-freight', { constraints: false });
  await page.goto(`/#/c/${id}/e/en_1/architecture`);
  await expect(page.getByRole('heading', { level: 1, name: 'Architecture' })).toBeFocused();

  // To "Add a constraint" by Tab, and through the dialog.
  const add = page.getByRole('button', { name: 'Add a constraint', exact: true });
  for (let i = 0; i < 40 && !(await add.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(add).toBeFocused();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: 'Add a constraint' });
  // The first field has focus: the first platform. Back to the type, which is chosen by typing.
  await expect(dialog.getByRole('checkbox', { name: 'Web' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByLabel('Type')).toBeFocused();
  await page.keyboard.type('Works');
  await expect(dialog.getByLabel('Type')).toHaveValue('offline');
  await page.keyboard.press('Tab');
  const finding = dialog.getByRole('checkbox', { name: /must work offline for hours/ });
  for (let i = 0; i < 5 && !(await finding.evaluate((el) => el === document.activeElement)); i++)
    await page.keyboard.press('Tab');
  await expect(finding).toBeFocused();
  await page.keyboard.press('Space');
  await expect(finding).toBeChecked();
  const submit = dialog.getByRole('button', { name: 'Add constraint' });
  for (let i = 0; i < 8 && !(await submit.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(submit).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('list', { name: 'Constraints' }).locator(':scope > li')).toHaveCount(1);

  // An option opens and closes from the keyboard.
  const summary = option(optionsFor(page, 'mobile app'), 'Native Android').locator('summary');
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(summary.locator('..')).toHaveAttribute('open', '');
  await expect(option(optionsFor(page, 'mobile app'), 'Native Android')).toContainText('It works offline.');
  await page.keyboard.press('Enter');
  await expect(summary.locator('..')).not.toHaveAttribute('open', '');

  // Escape closes the delete question, and focus goes back.
  const del = page.getByRole('button', { name: 'Delete “Works offline”' });
  await del.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Delete constraint' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Delete constraint' })).toBeHidden();
  await expect(del).toBeFocused();
});
