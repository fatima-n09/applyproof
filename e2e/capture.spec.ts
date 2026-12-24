import type { Page } from '@playwright/test';
import type { browser } from 'wxt/browser';
import { EDITABLE_MESSAGE, UNREADABLE_MESSAGE } from '../lib/capture';
import { expect, Extension, test, type SidePanel } from './extension';

// Available where evaluate() callbacks run: inside the extension's service worker.
declare const chrome: typeof browser;

const DEADLINE = 'Applications close on 1 March.';
const REFERENCES = 'Two references are required.';
const url = 'https://scholarship.test/apply';

const previewText = (panel: SidePanel) => async () => (await panel.state()).preview?.text ?? null;
const savedTexts = (panel: SidePanel) => async () => (await panel.state()).saved;

async function capture(extension: Extension, page: Page, selector: string): Promise<SidePanel> {
  await page.locator(selector).selectText();
  return extension.clickToolbarIcon(page);
}

/** Drags with the mouse from the start of one paragraph to the end of another. */
async function drag(page: Page, from: string, to: string): Promise<void> {
  // Dragging text that is already selected would move it instead of selecting.
  await page.locator('h1').click();
  const start = (await page.locator(from).boundingBox())!;
  const end = (await page.locator(to).boundingBox())!;
  await page.mouse.move(start.x + 1, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(end.x + end.width - 1, end.y + end.height / 2, { steps: 10 });
  await page.mouse.up();
}

/** Confirms the drag really selected across the control, with no field focused. */
function selectionSpans(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((control) => {
    const range = window.getSelection()!.getRangeAt(0);
    return document.activeElement === document.body && range.intersectsNode(document.querySelector(control)!);
  }, selector);
}

test('uses production permissions, and reads a page only after the icon click', async ({ extension }) => {
  const manifest = await extension.worker.evaluate(() => chrome.runtime.getManifest());
  expect(manifest.permissions).toEqual(['activeTab', 'scripting', 'storage', 'sidePanel']);
  expect(manifest).not.toHaveProperty('host_permissions');
  expect(manifest).not.toHaveProperty('optional_host_permissions');
  expect(manifest).not.toHaveProperty('content_scripts');
  expect(manifest.content_security_policy).toMatchObject({ extension_pages: expect.stringContaining("connect-src 'none'") });

  const page = await extension.open(url);
  const tabId = await extension.tabId(page);
  expect(await extension.canRead(tabId)).toBe(false);
  await extension.clickToolbarIcon(page);
  expect(await extension.canRead(tabId)).toBe(true);
  await page.goto('https://another-site.test/');
  expect(await extension.canRead(tabId)).toBe(false);
});

test('previews the exact selection, and a new capture replaces it', async ({ extension }) => {
  const page = await extension.open(url);
  const panel = await capture(extension, page, '#deadline');
  await expect.poll(async () => (await panel.state()).preview).toEqual({ text: DEADLINE, title: 'Example Scholarship', url });

  await capture(extension, page, '#references');
  await expect.poll(previewText(panel)).toBe(REFERENCES);
  expect(await extension.stored('local')).toEqual({});

  await panel.click('Save', { card: REFERENCES });
  await expect.poll(savedTexts(panel)).toEqual([REFERENCES]);
});

test('keeps previews separate per tab', async ({ extension }) => {
  const first = await extension.open(`${url}/first`);
  const firstPanel = await capture(extension, first, '#deadline');
  await expect.poll(previewText(firstPanel)).toBe(DEADLINE);

  const second = await extension.open(`${url}/second`);
  await second.bringToFront();
  await expect.poll(async () => (await firstPanel.state()).visible).toBe(false);
  const visiblePreviews = async () =>
    (await extension.panelStates()).filter((state) => state.visible && state.preview !== null);
  expect(await visiblePreviews()).toEqual([]);

  const secondPanel = await capture(extension, second, '#references');
  await expect.poll(previewText(secondPanel)).toBe(REFERENCES);
  await secondPanel.click('Discard', { card: REFERENCES });
  await expect.poll(previewText(secondPanel)).toBeNull();

  await first.bringToFront();
  await expect.poll(async () => (await firstPanel.state()).visible).toBe(true);
  expect(await previewText(firstPanel)()).toBe(DEADLINE);
});

test('saves, discards and deletes', async ({ extension }) => {
  const page = await extension.open(url);
  const panel = await capture(extension, page, '#deadline');
  await panel.click('Discard', { card: DEADLINE });
  await expect.poll(previewText(panel)).toBeNull();
  expect(await extension.stored('local')).toEqual({});

  await capture(extension, page, '#deadline');
  await panel.click('Save', { card: DEADLINE });
  await expect.poll(savedTexts(panel)).toEqual([DEADLINE]);
  await expect.poll(previewText(panel)).toBeNull();

  await capture(extension, page, '#references');
  await panel.click('Save', { card: REFERENCES });
  await expect.poll(savedTexts(panel)).toEqual([REFERENCES, DEADLINE]);

  await panel.click('Delete', { card: DEADLINE });
  await panel.click('Cancel', 'dialog');
  expect(await savedTexts(panel)()).toEqual([REFERENCES, DEADLINE]);
  await panel.click('Delete', { card: DEADLINE });
  await panel.click('Delete capture', 'dialog');
  await expect.poll(savedTexts(panel)).toEqual([REFERENCES]);
  expect((await panel.state()).savedCount).toBe('1 saved');
});

test.describe('form fields and editable areas', () => {
  async function expectRefused(extension: Extension, page: Page, select: () => Promise<void>) {
    // Start from a valid preview, so a message left from an earlier case cannot pass.
    const panel = await capture(extension, page, '#deadline');
    await expect.poll(async () => panel.state()).toMatchObject({ preview: { text: DEADLINE }, alerts: [] });
    await select();
    await extension.clickToolbarIcon(page);
    await expect.poll(async () => panel.state()).toMatchObject({ preview: null, alerts: [EDITABLE_MESSAGE], saved: [] });
    expect(JSON.stringify(await extension.stored('session'))).not.toContain('PRIVATE');
  }

  for (const field of ['#input', '#textarea', '#editable']) {
    test(`refuses text selected inside ${field}`, async ({ extension }) => {
      const page = await extension.open(url);
      await expectRefused(extension, page, async () => {
        await page.locator(field).click();
        await page.keyboard.press('ControlOrMeta+A');
      });
    });
  }

  for (const [control, from, to] of [
    ['#input', '#references', '#language'],
    ['#textarea', '#language', '#fee'],
    ['#select', '#fee', '#interview'],
    ['#editable', '#interview', '#award'],
  ] as const) {
    test(`refuses a drag across ${control}`, async ({ extension }) => {
      const page = await extension.open(url);
      await expectRefused(extension, page, async () => {
        await drag(page, from, to);
        expect(await selectionSpans(page, control)).toBe(true);
      });
    });
  }

  test('still accepts a drag across a checkbox', async ({ extension }) => {
    const page = await extension.open(url);
    await drag(page, '#award', '#contact');
    expect(await selectionSpans(page, '#checkbox')).toBe(true);
    const panel = await extension.clickToolbarIcon(page);
    await expect.poll(previewText(panel)).toMatch(/^Awards are announced in June\.\s+Contact the admissions office\.$/);
  });
});

test('refuses empty selections, HTTP pages and restricted pages', async ({ extension }) => {
  const alerts = (panel: SidePanel) => async () => (await panel.state()).alerts;

  const empty = await extension.clickToolbarIcon(await extension.open(url));
  await expect.poll(alerts(empty)).toEqual([expect.stringContaining('No text is selected')]);

  const httpPage = await extension.open('http://scholarship.test/apply');
  expect(httpPage.url()).toMatch(/^http:/);
  await expect.poll(alerts(await capture(extension, httpPage, '#deadline'))).toEqual(['Only HTTPS pages can be captured.']);

  const restricted = await extension.clickToolbarIcon(await extension.open('chrome://version/'));
  await expect.poll(alerts(restricted)).toEqual([UNREADABLE_MESSAGE]);
  expect(await extension.stored('local')).toEqual({});
});

test('keeps saved records after a browser restart, but not unsaved previews', async ({ profile }) => {
  const before = await Extension.launch(profile);
  try {
    const page = await before.open(url);
    const panel = await capture(before, page, '#deadline');
    await panel.click('Save', { card: DEADLINE });
    await expect.poll(savedTexts(panel)).toEqual([DEADLINE]);
    await capture(before, page, '#references');
    await expect.poll(previewText(panel)).toBe(REFERENCES);
  } finally {
    await before.close();
  }

  const after = await Extension.launch(profile);
  try {
    expect(await after.stored('session')).toEqual({});
    const panel = await after.clickToolbarIcon(await after.open(url));
    await expect.poll(savedTexts(panel)).toEqual([DEADLINE]);
    expect(await previewText(panel)()).toBeNull();
  } finally {
    await after.close();
  }
});
