import { browser } from 'wxt/browser';
import { createController } from '@/lib/controller';
import { createDraftStore } from '@/lib/drafts';
import { readPageSelection } from '@/lib/page-selection';
import { createRepository } from '@/lib/repository';

export default defineBackground(() => {
  const drafts = createDraftStore(browser.storage.session);
  const controller = createController({
    drafts,
    repository: createRepository(browser.storage.local),
    newId: () => crypto.randomUUID(),
    now: () => new Date(),
    openPanel(tabId) {
      // A tab-specific panel, so one tab's preview is never shown on another.
      // Neither call is awaited first: open() needs the click's user gesture.
      void browser.sidePanel.setOptions({ tabId, path: `sidepanel.html?tabId=${tabId}`, enabled: true });
      return browser.sidePanel.open({ tabId });
    },
    async readSelection(tabId) {
      const [injection] = await browser.scripting.executeScript({ target: { tabId }, func: readPageSelection });
      return injection?.result;
    },
  });

  browser.action.onClicked.addListener((tab) => {
    if (tab.id !== undefined) void controller.handleActionClick(tab.id);
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Only ApplyProof's own pages may ask for changes.
    if (sender.id !== browser.runtime.id || !sender.url?.startsWith(browser.runtime.getURL('/'))) return false;
    void controller.handleMessage(message).then(sendResponse);
    return true;
  });

  browser.tabs.onRemoved.addListener((tabId) => void drafts.clear(tabId));
});
