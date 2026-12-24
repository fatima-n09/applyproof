import { browser } from 'wxt/browser';
import { createController } from '@/lib/controller';
import { createDraftStore } from '@/lib/drafts';
import { readPageSelection } from '@/lib/page-selection';
import { openTabPanel } from '@/lib/panel';
import { createRepository } from '@/lib/repository';

export default defineBackground(() => {
  const drafts = createDraftStore(browser.storage.session);
  const controller = createController({
    drafts,
    repository: createRepository(browser.storage.local),
    newId: () => crypto.randomUUID(),
    now: () => new Date(),
    openPanel: (tabId) => openTabPanel(browser.sidePanel, tabId),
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

  browser.tabs.onRemoved.addListener((tabId) => void controller.handleTabRemoved(tabId));
});
