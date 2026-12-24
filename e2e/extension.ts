import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test as base, chromium, expect, type BrowserContext, type CDPSession, type Page, type Worker } from '@playwright/test';
import type { browser } from 'wxt/browser';

// Available where evaluate() callbacks run: inside the extension's service worker.
declare const chrome: typeof browser;

const extensionPath = resolve('.output/chrome-mv3');
const fixturePage = readFileSync(resolve('e2e/pages/scholarship.html'), 'utf8');

export interface PanelState {
  visible: boolean;
  preview: { text: string; title: string; url: string } | null;
  alerts: string[];
  savedCount: string;
  saved: string[];
}

/** Runs in the side panel. It is serialized, so it must be self-contained. */
function readPanel(): PanelState {
  const [current, saved] = document.querySelectorAll('section');
  const card = current?.querySelector('article');
  const [title, url] = card?.querySelectorAll('dl.source dd') ?? [];
  return {
    visible: document.visibilityState === 'visible',
    preview: card
      ? { text: card.querySelector('blockquote')!.textContent, title: title!.textContent, url: url!.textContent }
      : null,
    alerts: Array.from(document.querySelectorAll('[role="alert"]'), (alert) => alert.textContent),
    savedCount: saved?.querySelector('h2 + p')?.textContent ?? '',
    saved: Array.from(saved?.querySelectorAll('blockquote') ?? [], (quote) => quote.textContent),
  };
}

/** Where to click: on the card showing this quote, or in the open dialog. */
type Place = { card: string } | 'dialog';

/** Runs in the side panel. Finds the middle of the control whose text starts with `name`. */
function findControl(place: Place, name: string): { x: number; y: number } | null {
  const root =
    place === 'dialog'
      ? document.querySelector('dialog[open]')
      : Array.from(document.querySelectorAll('article')).find(
          (article) => article.querySelector('blockquote')?.textContent === place.card,
        );
  const control = Array.from(root?.querySelectorAll('button, summary, label') ?? []).find(
    (item) => item.textContent.startsWith(name) && !item.matches(':disabled, :disabled *'),
  );
  if (!control) return null;
  control.scrollIntoView({ block: 'center' });
  const box = control.getBoundingClientRect();
  return box.width === 0 ? null : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * The real Chrome side panel. Playwright does not expose it as a Page, so this talks to
 * it over the DevTools protocol.
 */
export class SidePanel {
  private lastId = 0;

  private constructor(
    private readonly cdp: CDPSession,
    private readonly sessionId: string,
  ) {}

  static async attach(cdp: CDPSession, targetId: string): Promise<SidePanel> {
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: false });
    return new SidePanel(cdp, sessionId);
  }

  private async send(method: string, params: object): Promise<unknown> {
    const id = (this.lastId += 1);
    const reply = new Promise<unknown>((done, fail) => {
      const listener = (event: { sessionId: string; message: string }) => {
        if (event.sessionId !== this.sessionId) return;
        const message = JSON.parse(event.message) as { id?: number; result?: unknown; error?: { message: string } };
        if (message.id !== id) return;
        this.cdp.off('Target.receivedMessageFromTarget', listener);
        if (message.error) fail(new Error(message.error.message));
        else done(message.result);
      };
      this.cdp.on('Target.receivedMessageFromTarget', listener);
    });
    await this.cdp.send('Target.sendMessageToTarget', {
      sessionId: this.sessionId,
      message: JSON.stringify({ id, method, params }),
    });
    return reply;
  }

  private async evaluate<Args extends unknown[], Result>(run: (...args: Args) => Result, ...args: Args): Promise<Result> {
    const expression = `(${run.toString()})(...${JSON.stringify(args)})`;
    const { result, exceptionDetails } = (await this.send('Runtime.evaluate', { expression, returnByValue: true })) as {
      result: { value: Result };
      exceptionDetails?: { text: string };
    };
    if (exceptionDetails) throw new Error(exceptionDetails.text);
    return result.value;
  }

  state(): Promise<PanelState> {
    return this.evaluate(readPanel);
  }

  /** Presses a control using real mouse input. */
  async click(name: string, place: Place): Promise<void> {
    await expect.poll(() => this.evaluate(findControl, place, name), name).not.toBeNull();
    const point = (await this.evaluate(findControl, place, name))!;
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
  }

  /** Types into the focused field. */
  async type(text: string): Promise<void> {
    await this.send('Input.insertText', { text });
  }

  async screenshot(scheme: 'light' | 'dark'): Promise<Buffer> {
    await this.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
    const { data } = (await this.send('Page.captureScreenshot', { format: 'png' })) as { data: string };
    return Buffer.from(data, 'base64');
  }
}

/** Bundled Chromium running the production build, unmodified. */
export class Extension {
  private constructor(
    readonly context: BrowserContext,
    readonly worker: Worker,
    private readonly cdp: CDPSession,
    private readonly id: string,
  ) {}

  static async launch(profile: string): Promise<Extension> {
    if (!existsSync(join(extensionPath, 'manifest.json'))) throw new Error('Run `npm run build` first.');
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
    });
    // Every web request gets the fixture page, so nothing reaches the network.
    await context.route(/^https?:/, (route) => route.fulfill({ contentType: 'text/html', body: fixturePage }));
    const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
    const cdp = await context.browser()!.newBrowserCDPSession();
    return new Extension(context, worker, cdp, new URL(worker.url()).host);
  }

  async open(url: string): Promise<Page> {
    const page = await this.context.newPage();
    await page.goto(url);
    return page;
  }

  /** One of the extension's own pages, in a normal tab. */
  openOwnPage(path: string): Promise<Page> {
    return this.open(`chrome-extension://${this.id}/${path}`);
  }

  /** Puts records in place before a test. It does not go through the extension. */
  async seed(store: object): Promise<void> {
    await this.worker.evaluate((applyproof) => chrome.storage.local.set({ applyproof }), store);
  }

  async tabId(page: Page): Promise<number> {
    await page.bringToFront();
    return this.worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      return tab!.id!;
    });
  }

  /**
   * Runs the toolbar action the way Chrome does: it grants activeTab for this tab and
   * fires action.onClicked with a user gesture. Give each open page its own URL.
   */
  async clickToolbarIcon(page: Page): Promise<SidePanel> {
    const tabId = await this.tabId(page);
    const { targetInfos } = await this.cdp.send('Target.getTargets', { filter: [{ type: 'tab' }] });
    const tabs = targetInfos.filter((target) => target.url === page.url());
    expect(tabs, 'one tab with this URL').toHaveLength(1);
    await this.cdp.send('Extensions.triggerAction', { id: this.id, targetId: tabs[0]!.targetId });

    const find = async () => (await this.panelTargets()).find((target) => target.url.endsWith(`?tabId=${tabId}`));
    await expect.poll(find, 'side panel for this tab').toBeTruthy();
    return SidePanel.attach(this.cdp, (await find())!.targetId);
  }

  private async panelTargets() {
    const { targetInfos } = await this.cdp.send('Target.getTargets', { filter: [{ type: 'page' }] });
    return targetInfos.filter((target) => target.url.startsWith(`chrome-extension://${this.id}/sidepanel.html`));
  }

  /** What every panel currently shows, whichever tab it belongs to. */
  async panelStates(): Promise<PanelState[]> {
    const panels = await Promise.all((await this.panelTargets()).map((target) => SidePanel.attach(this.cdp, target.targetId)));
    return Promise.all(panels.map((panel) => panel.state()));
  }

  stored(area: 'local' | 'session'): Promise<Record<string, unknown>> {
    return this.worker.evaluate((name) => chrome.storage[name].get(), area);
  }

  /** Whether Chrome lets the extension read this page right now. */
  canRead(tabId: number): Promise<boolean> {
    return this.worker.evaluate(async (target) => {
      try {
        await chrome.scripting.executeScript({ target: { tabId: target }, func: () => document.title });
        return true;
      } catch {
        return false;
      }
    }, tabId);
  }

  close(): Promise<void> {
    return this.context.close();
  }
}

export const test = base.extend<{ profile: string; extension: Extension }>({
  // A new temporary profile for each test. Never a personal one.
  // eslint-disable-next-line no-empty-pattern
  profile: async ({}, use) => {
    const profile = mkdtempSync(join(tmpdir(), 'applyproof-e2e-'));
    await use(profile);
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  },
  extension: async ({ profile }, use) => {
    const extension = await Extension.launch(profile);
    await use(extension);
    await extension.close();
  },
});

export { expect };
