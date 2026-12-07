import { expect, test } from '@playwright/test';
import { CATALOGUE_TODAY, realCatalogue, useFixtureCatalogue } from './catalogueFixture';

/**
 * The Technologies page (Workspace Phase 5, decisions 9 and 11): beside Clients, read-only, the technologies by part
 * with a filter, and each fact with its source link and date, "check again" where it's due. It needs no client.
 */

test.beforeEach(async ({ page }) => {
  // "Check again" depends on today's date (decision 9), so the tests' clock is fixed.
  await page.clock.setFixedTime(CATALOGUE_TODAY);
});

test('the real catalogue opens from the top bar, by part, with a filter, and no client open', async ({ page }) => {
  const catalogue = realCatalogue();
  await page.goto('/#/');
  await page.getByRole('navigation', { name: 'StyleCode' }).getByRole('link', { name: 'Technologies' }).click();
  await expect(page).toHaveURL(/#\/technologies$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Technologies' })).toBeFocused();
  await expect(page).toHaveTitle('StyleCode · Technologies');
  await expect(page.getByRole('link', { name: 'Technologies' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText(`Catalogue version ${catalogue.version}`)).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'technologies' })).toHaveText(
    `${catalogue.technologies.length} technologies`,
  );

  // The parts, payments to email together under Integrations (decision 6).
  for (const heading of ['Web front end', 'Mobile app', 'Back end', 'Database', 'Hosting', 'Authentication', 'Integrations'])
    await expect(page.getByRole('heading', { level: 2, name: heading })).toBeVisible();
  for (const part of ['Payments', 'Accounting', 'Messaging', 'Email'])
    await expect(page.getByRole('heading', { level: 3, name: part })).toBeVisible();

  // Every real fact was read in the last 12 months.
  await expect(page.getByText('No fact is due. Every fact was checked in the last 12 months.')).toBeVisible();

  // The filter: a part, then a name.
  await page.getByLabel('Part').selectOption({ label: 'Payments' });
  const payments = catalogue.technologies.filter((t) => t.parts.includes('payments'));
  await expect(page.getByRole('status').filter({ hasText: 'technologies' })).toHaveText(
    `${payments.length} of ${catalogue.technologies.length} technologies`,
  );
  await expect(page.getByRole('link', { name: /^Stripe/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^React\b/ })).toHaveCount(0);
  await page.getByLabel('Name').fill('pay');
  await expect(page.getByRole('link', { name: /^Paystack/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Stripe/ })).toHaveCount(0);
  await page.getByLabel('Name').fill('nothing like this');
  await expect(page.getByText('No technology matches these filters.')).toBeVisible();
});

test('a real technology shows each fact with its source and date, and place and compliance facts say they aren’t legal advice', async ({
  page,
}) => {
  const xneelo = realCatalogue().technologies.find((t) => t.id === 'xneelo')!;
  await page.goto('/#/technologies/xneelo');
  await expect(page.getByRole('heading', { level: 1, name: 'xneelo' })).toBeFocused();
  await expect(page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Technologies' })).toBeVisible();
  const facts = page.getByRole('list', { name: 'Facts about xneelo' }).locator(':scope > li');
  await expect(facts).toHaveCount(xneelo.facts.length);

  // Compliance in words: what it says it doesn't hold, and that anything else is unknown (decision 29).
  const compliance = facts.filter({ has: page.getByRole('heading', { name: 'Compliance' }) });
  await expect(compliance.getByText('Its own pages say it doesn’t hold:')).toBeVisible();
  await expect(compliance.getByRole('listitem')).toHaveText(['ISO/IEC 27001 certification', 'SOC 2 Type II report']);
  await expect(compliance.getByText('Anything not listed here can’t be told from the catalogue.')).toBeVisible();
  await expect(compliance.getByText(/^Not legal advice/)).toBeVisible();
  const source = compliance.getByRole('link', { name: /Security Statement - xneelo/ });
  await expect(source).toHaveAttribute('href', xneelo.sources.security.url);
  await expect(
    compliance.getByText(/^Checked against Security Statement - xneelo \(opens in a new tab\) \(xneelo\) on /),
  ).toBeVisible();

  // Where it stores data carries the line too; a fact that isn't about place or compliance doesn't.
  const regions = facts.filter({ has: page.getByRole('heading', { name: 'Where it stores data' }) });
  await expect(regions.getByText(/^Not legal advice/)).toBeVisible();
  await expect(regions.getByText('South Africa:')).toBeVisible();
  const offering = facts.filter({ has: page.getByRole('heading', { name: 'Open source or paid' }) });
  await expect(offering.getByText('Paid service')).toBeVisible();
  await expect(offering.getByText(/^Not legal advice/)).toHaveCount(0);
  // The page never says a fact is verified (decision 8).
  await expect(page.getByText(/verified/i)).toHaveCount(0);
  await expect(page.getByText('Check again')).toHaveCount(0);
});

test('a fact read more than 12 months ago is listed to check again, and says so on its technology (fixture)', async ({
  page,
}) => {
  await useFixtureCatalogue(page);
  await page.goto('/#/technologies');
  await expect(page.getByText('Catalogue version 7')).toBeVisible();
  const due = page.getByRole('region', { name: 'To check again' });
  await expect(due.getByText('1 fact was read more than 12 months ago.', { exact: false })).toBeVisible();
  await expect(due.getByRole('listitem')).toHaveText(/^Harbour Cloud: where it stores data, checked on /);
  await expect(page.getByRole('link', { name: /^Harbour Cloud.*1 fact to check again/ })).toBeVisible();

  // Only those with a fact to check again.
  await page.getByLabel('Only those with a fact to check again').check();
  await expect(page.getByRole('link', { name: /^Quayside API/ })).toHaveCount(0);
  await expect(page.getByRole('status').filter({ hasText: 'technologies' })).toHaveText('1 of 2 technologies');

  await due.getByRole('link', { name: 'Harbour Cloud' }).click();
  await expect(page).toHaveURL(/#\/technologies\/harbour-cloud$/);
  const facts = page.getByRole('list', { name: 'Facts about Harbour Cloud' }).locator(':scope > li');
  const regions = facts.filter({ has: page.getByRole('heading', { name: 'Where it stores data' }) });
  await expect(regions.getByText('Check again', { exact: true })).toBeVisible();
  await expect(regions.getByText(/That was more than 12 months ago, so it may have changed: check it again\./)).toBeVisible();
  // The others were read within the year.
  await expect(page.getByText('Check again', { exact: true })).toHaveCount(1);

  // Compliance: held and not held, in words, not by colour alone.
  const compliance = facts.filter({ has: page.getByRole('heading', { name: 'Compliance' }) });
  await expect(compliance.getByText('Its own pages claim:')).toBeVisible();
  await expect(compliance.getByText('Its own pages say it doesn’t hold:')).toBeVisible();
  await expect(compliance.getByRole('listitem')).toHaveText(['ISO/IEC 27001 certification', 'SOC 2 Type II report']);

  // Two sources for one fact, and everywhere except a country.
  await expect(facts.filter({ has: page.getByRole('heading', { name: 'Managed service' }) }).getByRole('link')).toHaveCount(2);
  await expect(
    facts
      .filter({ has: page.getByRole('heading', { name: 'Where a business can use it' }) })
      .getByText('Everywhere except Germany'),
  ).toBeVisible();

  // A technology another requires links to it.
  await page.goto('/#/technologies/quayside-api');
  await expect(page.getByRole('heading', { level: 1, name: 'Quayside API' })).toBeFocused();
  await page.getByRole('link', { name: 'Harbour Cloud' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Harbour Cloud' })).toBeFocused();
});

test('an unknown technology says so and leads back to the list', async ({ page }) => {
  await page.goto('/#/technologies/not-a-technology');
  await expect(page.getByRole('heading', { level: 1, name: 'Not in the catalogue' })).toBeVisible();
  await page.getByRole('link', { name: 'See every technology' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Technologies' })).toBeVisible();
});

test('the Technologies page works from the keyboard alone', async ({ page }) => {
  await useFixtureCatalogue(page);
  await page.goto('/#/technologies');
  const heading = page.getByRole('heading', { level: 1, name: 'Technologies' });
  await expect(heading).toBeFocused();

  // From the heading, Tab reaches the due technology's link, then the filters, then the list.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('region', { name: 'To check again' }).getByRole('link', { name: 'Harbour Cloud' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Part')).toBeFocused();
  await page.keyboard.press('ArrowDown'); // Web front end: nothing in the fixture.
  await page.keyboard.press('ArrowDown'); // Mobile app
  await page.keyboard.press('ArrowDown'); // Back end
  await expect(page.getByLabel('Part')).toHaveValue('back-end');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Name')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Only those with a fact to check again')).toBeFocused();
  await page.keyboard.press('Tab');
  const quayside = page.getByRole('link', { name: /^Quayside API/ });
  await expect(quayside).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Quayside API' })).toBeFocused();
  await page.goBack();
  await expect(heading).toBeVisible();
});
