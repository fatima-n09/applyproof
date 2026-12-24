import { draftSchema, type Draft } from './schema';
import type { KeyValueArea } from './storage';

export const draftKey = (tabId: number): string => `draft:${tabId}`;

/** Unsaved previews, one per tab. Backed by storage.session, which is memory only. */
export function createDraftStore(area: KeyValueArea) {
  // Changes run one at a time, so a newer capture cannot land between a check and a clear.
  let queue: Promise<unknown> = Promise.resolve();

  function enqueue(change: () => Promise<void>): Promise<void> {
    const next = queue.then(change);
    queue = next.catch(() => undefined);
    return next;
  }

  async function get(tabId: number): Promise<Draft | null> {
    const key = draftKey(tabId);
    const parsed = draftSchema.safeParse((await area.get(key))[key]);
    return parsed.success ? parsed.data : null;
  }

  return {
    get,
    set: (tabId: number, draft: Draft) => enqueue(() => area.set({ [draftKey(tabId)]: draft })),
    clear: (tabId: number) => enqueue(() => area.remove(draftKey(tabId))),
    /** Clears only if the tab still holds this preview (no id: holds no preview). */
    clearIfCurrent: (tabId: number, evidenceId: string | undefined) =>
      enqueue(async () => {
        const draft = await get(tabId);
        const currentId = draft?.kind === 'preview' ? draft.evidence.id : undefined;
        if (currentId === evidenceId) await area.remove(draftKey(tabId));
      }),
  };
}

export type DraftStore = ReturnType<typeof createDraftStore>;
