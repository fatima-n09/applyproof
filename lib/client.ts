import { browser } from 'wxt/browser';
import type { Message, Reply } from './schema';

/** Asks the background to make a change. Pages never write to storage themselves. */
export async function send(message: Message): Promise<Reply> {
  try {
    return await browser.runtime.sendMessage(message);
  } catch {
    return { ok: false, error: 'ApplyProof did not respond. Try again.' };
  }
}

/** Shows the workspace tab, reusing one that is already open. */
export async function openWorkspace(): Promise<void> {
  const url = browser.runtime.getURL('/workspace.html');
  const contexts = await browser.runtime.getContexts({ contextTypes: ['TAB'] });
  const open = contexts.find((context) => context.documentUrl?.startsWith(url));
  if (open) {
    await browser.tabs.update(open.tabId, { active: true });
    await browser.windows.update(open.windowId, { focused: true });
  } else {
    await browser.tabs.create({ url });
  }
}
