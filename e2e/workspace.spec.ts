import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { evidence, opportunity, uuid, versionOne } from '../tests/records';
import { expect, Extension, test } from './extension';

const north = opportunity(8, { name: 'Northfield University', deadline: '2099-01-15', notes: 'Ask Dr. Lee.' });
const award = opportunity(9, { name: 'Harlow Award', kind: 'scholarship', url: 'https://harlow.test/apply?year=2099' });
const records = [
  evidence(1, { text: 'Two references are required.', opportunityIds: [north.id] }),
  evidence(2, { text: 'An English test is required.', opportunityIds: [north.id, award.id] }),
  evidence(3, { text: 'Applications close in January.', url: 'https://other.test/dates' }),
];
const store = { schemaVersion: 2, opportunities: [north, award], evidence: records };

const quotes = (page: Page) => page.getByRole('list', { name: 'Captures' }).locator('blockquote');
const card = (page: Page, text: string) => page.getByRole('article').filter({ hasText: text });
const nav = (page: Page, name: string) => page.getByRole('navigation').getByRole('link', { name });
const saved = async (extension: Extension) =>
  ((await extension.stored('local')).applyproof as typeof store | undefined) ?? { opportunities: [], evidence: [] };

test('creates and edits an opportunity, checking what was typed', async ({ extension }) => {
  const page = await extension.openOwnPage('workspace.html');
  await page.getByRole('button', { name: 'Add your first opportunity' }).click();
  const form = page.getByRole('dialog', { name: 'New opportunity' });
  await form.getByLabel('Link').fill('http://northfield.test');
  await form.getByRole('button', { name: 'Save opportunity' }).click();
  await expect(form.getByLabel('Name')).toBeFocused();
  await expect(form.getByLabel('Name')).toHaveAccessibleDescription('Enter a name.');
  await expect(form.getByLabel('Link')).toHaveAccessibleDescription('Enter a full address that starts with https://');
  expect((await saved(extension)).opportunities).toEqual([]);

  await form.getByLabel('Name').fill('Northfield University');
  await form.getByLabel('Link').fill('https://northfield.test/apply');
  await form.getByLabel('Deadline').fill('2099-01-15');
  await form.getByRole('button', { name: 'Save opportunity' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Northfield University');
  await expect(page.getByText('Deadline you entered')).toBeVisible();
  await expect(page.getByText('Link you added')).toBeVisible();

  await page.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Name').fill('Northfield, MSc Ecology');
  await page.getByLabel('Scholarship').check();
  await page.getByRole('button', { name: 'Save opportunity' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Northfield, MSc Ecology');
  expect((await saved(extension)).opportunities).toMatchObject([
    { name: 'Northfield, MSc Ecology', kind: 'scholarship', url: 'https://northfield.test/apply', deadline: '2099-01-15' },
  ]);
});

test('files a new capture under several opportunities, and an open workspace follows', async ({ extension }) => {
  await extension.seed({ ...store, evidence: [] });
  const source = await extension.open('https://scholarship.test/apply?token=abc');
  await source.locator('#deadline').selectText();
  const panel = await extension.clickToolbarIcon(source);
  const quote = 'Applications close on 1 March.';
  const [workspace] = await Promise.all([
    extension.context.waitForEvent('page'),
    extension.openOwnPage('workspace.html'),
  ]);
  await source.bringToFront();

  await panel.click('Filed under', { card: quote });
  await panel.click('Northfield University', { card: quote });
  await panel.click('New opportunity', { card: quote });
  await panel.type('Created in the panel');
  await panel.click('Save opportunity', 'dialog');
  await expect(nav(workspace, 'Created in the panel')).toBeVisible();
  await panel.click('Save', { card: quote });

  await expect(quotes(workspace)).toHaveText([quote]);
  const { opportunities, evidence: captures } = await saved(extension);
  const created = opportunities.find((item) => item.name === 'Created in the panel')!;
  expect(captures).toMatchObject([
    { text: quote, url: 'https://scholarship.test/apply?token=abc', opportunityIds: [north.id, created.id] },
  ]);
});

test('reuses one workspace tab', async ({ extension }) => {
  const panel = await extension.openOwnPage('sidepanel.html');
  const [workspace] = await Promise.all([
    extension.context.waitForEvent('page'),
    panel.getByRole('button', { name: 'Open workspace' }).click(),
  ]);
  await expect(workspace.getByRole('heading', { name: 'Start with a page you are reading' })).toBeVisible();
  const tabs = extension.context.pages().length;
  await panel.bringToFront();
  await panel.getByRole('button', { name: 'Open workspace' }).click();
  await expect.poll(() => workspace.evaluate(() => document.visibilityState)).toBe('visible');
  expect(extension.context.pages()).toHaveLength(tabs);
});

test('moves focus to the list after deleting in the side panel', async ({ extension }) => {
  await extension.seed(store);
  const panel = await extension.openOwnPage('sidepanel.html');
  await card(panel, 'Two references').getByRole('button', { name: 'Delete' }).click();
  await panel.getByRole('button', { name: 'Delete capture', exact: true }).click();
  await expect(panel.getByText('2 saved')).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Recent captures' })).toBeFocused();
});

test('opens version 1 records with nothing lost', async ({ extension }) => {
  const old = records.map(versionOne);
  await extension.seed({ schemaVersion: 1, evidence: old });
  const page = await extension.openOwnPage('workspace.html#unfiled');
  await expect(quotes(page)).toHaveCount(3);
  expect(await saved(extension)).toEqual({ schemaVersion: 1, evidence: old });

  await page.getByRole('button', { name: 'New opportunity' }).click();
  await page.getByLabel('Name').fill('First');
  await page.getByRole('button', { name: 'Save opportunity' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('First');
  expect(await saved(extension)).toMatchObject({
    schemaVersion: 2,
    evidence: old.map((item) => ({ ...item, opportunityIds: [] })),
  });
});

test('deleting an opportunity keeps its evidence and other links', async ({ extension }) => {
  await extension.seed(store);
  const page = await extension.openOwnPage(`workspace.html#${north.id}`);
  await expect(quotes(page)).toHaveCount(2);
  await page.getByRole('button', { name: 'Delete opportunity' }).click();
  const dialog = page.getByRole('dialog', { name: 'Delete Northfield University?' });
  await expect(dialog).toContainText(
    'All evidence is kept: 1 capture will move to Unfiled, and 1 capture will stay in other opportunities.',
  );
  await dialog.getByRole('button', { name: 'Delete opportunity' }).click();

  await expect(nav(page, 'Northfield University')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'All evidence' })).toBeFocused();
  await expect(quotes(page)).toHaveCount(3);
  await nav(page, 'Unfiled').click();
  await expect(quotes(page)).toHaveText(['Applications close in January.', 'Two references are required.']);
  await nav(page, 'Harlow Award').click();
  await expect(quotes(page)).toHaveText(['An English test is required.']);
  const after = await saved(extension);
  expect(after.evidence.map(versionOne)).toEqual(records.map(versionOne));
});

test('adds and removes links for several captures at once', async ({ extension }) => {
  await extension.seed(store);
  const page = await extension.openOwnPage('workspace.html');
  await card(page, 'Two references').getByRole('checkbox', { name: 'Select' }).check();
  await card(page, 'Applications close').getByRole('checkbox', { name: 'Select' }).check();
  await page.getByLabel('Opportunity to add to').selectOption('Harlow Award');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Added 2 captures to Harlow Award.');
  await nav(page, 'Harlow Award').click();
  await expect(quotes(page)).toHaveCount(3);

  await card(page, 'Two references').getByRole('checkbox', { name: 'Select' }).check();
  await page.getByRole('button', { name: 'Remove from this opportunity' }).click();
  await expect(quotes(page)).toHaveCount(2);
  const links = Object.fromEntries((await saved(extension)).evidence.map((item) => [item.id, item.opportunityIds]));
  expect(links).toEqual({ [uuid(1)]: [north.id], [uuid(2)]: [north.id, award.id], [uuid(3)]: [award.id] });
});

test('keeps opportunities and links after a browser restart', async ({ profile }) => {
  const before = await Extension.launch(profile);
  try {
    await before.seed(store);
    const page = await before.openOwnPage('workspace.html');
    await card(page, 'Applications close').getByText('Filed under').click();
    await card(page, 'Applications close').getByLabel('Harlow Award').check();
    await expect(page.getByRole('status')).toContainText('Added to Harlow Award.');
  } finally {
    await before.close();
  }
  const after = await Extension.launch(profile);
  try {
    const page = await after.openOwnPage(`workspace.html#${award.id}`);
    await expect(quotes(page)).toHaveText(['Applications close in January.', 'An English test is required.']);
    await nav(page, 'Northfield University').click();
    await expect(page.getByText('Ask Dr. Lee.')).toBeVisible();
  } finally {
    await after.close();
  }
});

test('searches and filters, and says when nothing matches', async ({ extension }) => {
  await extension.seed(store);
  const page = await extension.openOwnPage('workspace.html');
  const search = page.getByLabel('Search');
  await search.fill('REQUIRED reference');
  await expect(quotes(page)).toHaveText(['Two references are required.']);
  await expect(page.getByRole('status')).toHaveText('1 of 3 captures');
  await search.fill('harlow');
  await expect(quotes(page)).toHaveText(['An English test is required.']);
  await expect(page.getByRole('region', { name: 'Matching opportunities' }).getByRole('link')).toHaveText(['Harlow Award']);

  await search.fill('visa');
  await expect(page.getByRole('heading', { name: 'No captures match' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search and filters' }).click();
  await expect(quotes(page)).toHaveCount(3);

  await page.getByLabel('Site').selectOption('example.edu');
  await page.getByLabel('Type').selectOption('University');
  await page.getByLabel('Sort').selectOption('Oldest first');
  await expect(quotes(page)).toHaveText(['Two references are required.', 'An English test is required.']);
});

test('opens the exact source, but never an address with sign-in details', async ({ extension }) => {
  const secret = evidence(4, { text: 'Old capture.', url: 'https://ana:hunter2@example.edu/private' });
  await extension.seed({ ...store, evidence: [...records, secret] });
  const page = await extension.openOwnPage('workspace.html');
  const [source] = await Promise.all([
    extension.context.waitForEvent('page'),
    card(page, 'Two references').getByRole('link', { name: 'Open source' }).click(),
  ]);
  await source.waitForLoadState();
  expect(source.url()).toBe(records[0]!.url);
  expect(await source.evaluate(() => [window.opener, document.referrer])).toEqual([null, '']);

  await expect(card(page, 'Old capture.').getByRole('link')).toHaveCount(0);
  await expect(card(page, 'Old capture.')).toContainText('Link turned off');
  expect(await page.content()).not.toContain('hunter2');
  await expect(page.locator('body')).not.toContainText(/official/i);
  expect((await saved(extension)).evidence).toContainEqual(secret);
});

test('refuses an edit made in an out-of-date window', async ({ extension }) => {
  await extension.seed(store);
  const first = await extension.openOwnPage(`workspace.html#${north.id}`);
  await first.getByRole('button', { name: 'Edit' }).click();
  const second = await extension.openOwnPage(`workspace.html#${north.id}`);
  await second.getByRole('button', { name: 'Edit' }).click();
  await second.getByRole('dialog').getByLabel('Name').fill('Newer name');
  await second.getByRole('button', { name: 'Save opportunity' }).click();
  await expect(second.getByRole('heading', { level: 1 })).toHaveText('Newer name');

  await first.bringToFront();
  await first.getByRole('dialog').getByLabel('Name').fill('Older name');
  await first.getByRole('button', { name: 'Save opportunity' }).click();
  await expect(first.getByRole('alert')).toContainText('changed in another window');
  expect((await saved(extension)).opportunities[0]!.name).toBe('Newer name');
});

test('shows readable records when some are damaged, and changes nothing', async ({ extension }) => {
  const damaged = { ...store, evidence: [records[0], { id: 'broken' }] };
  await extension.seed(damaged);
  const page = await extension.openOwnPage('workspace.html');
  await expect(quotes(page)).toHaveCount(1);
  await expect(page.getByRole('alert')).toContainText('1 saved item could not be read.');
  await expect(page.getByRole('button', { name: 'New opportunity' })).toBeDisabled();
  await expect(card(page, 'Two references').getByRole('button', { name: 'Delete' })).toBeDisabled();
  expect(await saved(extension)).toEqual(damaged);
});

test('works with the keyboard alone', async ({ extension }) => {
  await extension.seed(store);
  const page = await extension.openOwnPage('workspace.html');
  const { keyboard } = page;
  const tabTo = async (name: string) => {
    for (let presses = 0; presses < 60; presses += 1) {
      await keyboard.press('Tab');
      const text = await page.evaluate(() => {
        const element = document.activeElement as HTMLElement;
        return (element as HTMLInputElement).labels?.[0]?.textContent ?? element.textContent;
      });
      if (text.trim().startsWith(name)) return;
    }
    throw new Error(`Tab never reached ${name}`);
  };

  // Escape closes the form and returns to the button that opened it.
  await tabTo('New');
  await keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByLabel('Name')).toBeFocused();
  await keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'New opportunity' })).toBeFocused();

  await keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByLabel('Name')).toBeFocused();
  await keyboard.type('Typed by keyboard');
  await keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Typed by keyboard');

  // File the first capture, then close the list and stay in place.
  await nav(page, 'All evidence').focus();
  await keyboard.press('Enter');
  await tabTo('Filed under');
  await keyboard.press('Enter');
  await tabTo('Typed by keyboard');
  await keyboard.press('Space');
  await expect(page.getByRole('status')).toContainText('Added to Typed by keyboard.');
  await keyboard.press('Escape');
  await expect(page.locator('summary').first()).toBeFocused();
  await expect(page.locator('details[open]')).toHaveCount(0);

  // Enter on a fresh confirmation cancels; deleting takes a deliberate move.
  await tabTo('Delete');
  await keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Cancel' })).toBeFocused();
  await keyboard.press('Enter');
  await expect(quotes(page)).toHaveCount(3);
  await keyboard.press('Enter');
  await tabTo('Delete capture');
  await keyboard.press('Enter');
  await expect(quotes(page)).toHaveCount(2);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has no detectable accessibility problems in ${colorScheme} mode`, async ({ extension }) => {
    const check = async (page: Page, state: string) => {
      const { violations, passes } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((node) => node.html) })), state).toEqual([]);
      // Proves the contrast rule really ran on this page.
      expect(passes.map(({ id }) => id), state).toContain('color-contrast');
    };
    const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

    const page = await extension.openOwnPage('workspace.html');
    await page.emulateMedia({ colorScheme });
    await expect(page.getByRole('heading', { name: 'Start with a page you are reading' })).toBeVisible();
    await check(page, 'empty workspace');

    await extension.seed({ ...store, evidence: [...records, evidence(5, { title: 'x'.repeat(300), text: 'y'.repeat(900) })] });
    await expect(quotes(page)).toHaveCount(4);
    await page.getByRole('checkbox', { name: 'Select' }).first().check();
    await page.locator('summary').first().click();
    await check(page, 'evidence list');
    await nav(page, 'Harlow Award').click();
    await check(page, 'opportunity');
    await page.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Name').fill('');
    await page.getByRole('button', { name: 'Save opportunity' }).click();
    await check(page, 'form with an error');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Delete opportunity' }).click();
    await check(page, 'confirmation');
    await page.keyboard.press('Escape');
    // 320 CSS pixels is a 1280 pixel window at 400% zoom.
    await page.setViewportSize({ width: 320, height: 640 });
    await nav(page, 'All evidence').click();
    expect(await fits(page)).toBe(true);
    await check(page, 'narrow workspace');

    const source = await extension.open('https://scholarship.test/apply?token=abc');
    await source.locator('#deadline').selectText();
    await extension.clickToolbarIcon(source);
    const panel = await extension.openOwnPage(`sidepanel.html?tabId=${await extension.tabId(source)}`);
    await panel.emulateMedia({ colorScheme });
    await panel.setViewportSize({ width: 320, height: 640 });
    await expect(panel.getByText('This address includes “token”')).toBeVisible();
    await panel.locator('summary').click();
    await check(panel, 'side panel');
    expect(await fits(panel)).toBe(true);
  });
}
