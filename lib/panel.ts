/** The part of chrome.sidePanel that ApplyProof uses. */
export interface SidePanelApi {
  setOptions(options: { tabId: number; path: string; enabled: boolean }): Promise<void>;
  open(options: { tabId: number }): Promise<void>;
}

/** Opens a tab-specific panel, so one tab's preview is never shown on another. */
export async function openTabPanel(sidePanel: SidePanelApi, tabId: number): Promise<void> {
  // Neither call is awaited first: open() needs the click's user gesture.
  // Promise.all watches both, so a rejection from either one reaches the caller.
  await Promise.all([
    sidePanel.setOptions({ tabId, path: `sidepanel.html?tabId=${tabId}`, enabled: true }),
    sidePanel.open({ tabId }),
  ]);
}
