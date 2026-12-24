import { draftSchema, type Draft } from './schema';
import type { KeyValueArea } from './storage';

export const draftKey = (tabId: number): string => `draft:${tabId}`;

/** Unsaved previews, one per tab. Backed by storage.session, which is memory only. */
export function createDraftStore(area: KeyValueArea) {
  return {
    async get(tabId: number): Promise<Draft | null> {
      const key = draftKey(tabId);
      const parsed = draftSchema.safeParse((await area.get(key))[key]);
      return parsed.success ? parsed.data : null;
    },
    set: (tabId: number, draft: Draft): Promise<void> => area.set({ [draftKey(tabId)]: draft }),
    clear: (tabId: number): Promise<void> => area.remove(draftKey(tabId)),
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;
