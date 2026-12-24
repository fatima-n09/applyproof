import { toDraft, UNREADABLE_MESSAGE } from './capture';
import type { DraftStore } from './drafts';
import type { Repository } from './repository';
import { messageSchema, type Draft, type Reply } from './schema';

export interface ControllerDeps {
  openPanel(tabId: number): Promise<void>;
  readSelection(tabId: number): Promise<unknown>;
  drafts: DraftStore;
  repository: Repository;
  newId(): string;
  now(): Date;
}

export function createController(deps: ControllerDeps) {
  return {
    async handleActionClick(tabId: number): Promise<void> {
      // Must be called before any await, while the user gesture is still valid.
      // The rejection handler is attached now; the capture continues if the panel fails.
      const opened = deps.openPanel(tabId).catch(() => {
        console.warn('ApplyProof could not open the side panel.');
      });
      let draft: Draft;
      try {
        await deps.drafts.clear(tabId);
        draft = toDraft(await deps.readSelection(tabId), deps.newId(), deps.now());
      } catch {
        draft = { kind: 'error', message: UNREADABLE_MESSAGE };
      }
      await deps.drafts.set(tabId, draft);
      await opened;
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
        const draft = await deps.drafts.get(message.tabId);
        const draftId = draft?.kind === 'preview' ? draft.evidence.id : undefined;
        if (message.type === 'save') {
          // Save only the exact capture that was previewed.
          if (draft?.kind !== 'preview' || draftId !== message.evidenceId) {
            return { ok: false, error: 'This preview is no longer current. Capture the text again.' };
          }
          await deps.repository.add(draft.evidence);
          await deps.drafts.clear(message.tabId);
          return { ok: true };
        }
        if (draftId === message.evidenceId) await deps.drafts.clear(message.tabId);
        return { ok: true };
      } catch {
        const action = message.type === 'save' ? 'save' : message.type === 'delete' ? 'delete' : 'discard';
        return { ok: false, error: `Could not ${action}. Try again.` };
      }
    },
  };
}
