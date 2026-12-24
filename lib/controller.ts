import { toDraft, UNREADABLE_MESSAGE } from './capture';
import type { DraftStore } from './drafts';
import type { Repository } from './repository';
import { messageSchema, type Draft, type Reply } from './schema';

export const NOT_STORED_MESSAGE = 'Could not prepare the preview. Click the ApplyProof icon to try again.';

export interface ControllerDeps {
  openPanel(tabId: number): Promise<void>;
  readSelection(tabId: number): Promise<unknown>;
  drafts: DraftStore;
  repository: Repository;
  newId(): string;
  now(): Date;
}

export function createController(deps: ControllerDeps) {
  // Session storage can fail. Warnings are fixed strings, so no page content is logged.
  async function attempt(change: Promise<void>, warning: string): Promise<boolean> {
    try {
      await change;
      return true;
    } catch {
      console.warn(warning);
      return false;
    }
  }

  const clearDraft = (tabId: number) =>
    attempt(deps.drafts.clear(tabId), 'ApplyProof could not clear a preview.');

  // The newest capture request per tab. Only that request may write its result.
  const latestCapture = new Map<number, number>();
  let lastRequestId = 0;

  return {
    async handleActionClick(tabId: number): Promise<void> {
      // Must be called before any await, while the user gesture is still valid.
      // The rejection handler is attached now; the capture continues if the panel fails.
      const opened = deps.openPanel(tabId).catch(() => {
        console.warn('ApplyProof could not open the side panel.');
      });
      const requestId = (lastRequestId += 1);
      latestCapture.set(tabId, requestId);
      // Checked right before each write; draft writes keep the order they are requested in.
      const isLatest = () => latestCapture.get(tabId) === requestId;

      await clearDraft(tabId);
      let draft: Draft;
      try {
        draft = toDraft(await deps.readSelection(tabId), deps.newId(), deps.now());
      } catch {
        draft = { kind: 'error', message: UNREADABLE_MESSAGE };
      }
      if (
        isLatest() &&
        !(await attempt(deps.drafts.set(tabId, draft), 'ApplyProof could not store a preview.')) &&
        isLatest()
      ) {
        const notice: Draft = { kind: 'error', message: NOT_STORED_MESSAGE };
        await attempt(deps.drafts.set(tabId, notice), 'ApplyProof could not store an error message.');
      }
      await opened;
    },

    async handleTabRemoved(tabId: number): Promise<void> {
      // A capture still running for this tab must not write after the cleanup.
      latestCapture.delete(tabId);
      await clearDraft(tabId);
    },

    async handleMessage(raw: unknown): Promise<Reply> {
      const parsed = messageSchema.safeParse(raw);
      if (!parsed.success) return { ok: false, error: 'Unknown request.' };
      const message = parsed.data;
      try {
        if (message.type === 'delete') {
          await deps.repository.remove(message.evidenceId);
          return { ok: true };
        }
        if (message.type === 'save') {
          const draft = await deps.drafts.get(message.tabId);
          // Save only the exact capture that was previewed.
          if (draft?.kind !== 'preview' || draft.evidence.id !== message.evidenceId) {
            return { ok: false, error: 'This preview is no longer current. Capture the text again.' };
          }
          await deps.repository.add(draft.evidence);
          // The record is saved, so a failed cleanup is not reported as a failed save.
          await attempt(
            deps.drafts.clearIfCurrent(message.tabId, message.evidenceId),
            'ApplyProof saved the record but could not clear its preview.',
          );
          return { ok: true };
        }
        await deps.drafts.clearIfCurrent(message.tabId, message.evidenceId);
        return { ok: true };
      } catch {
        const action = message.type === 'save' ? 'save' : message.type === 'delete' ? 'delete' : 'discard';
        return { ok: false, error: `Could not ${action}. Try again.` };
      }
    },
  };
}
