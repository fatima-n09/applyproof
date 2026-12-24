import { toDraft, UNREADABLE_MESSAGE } from './capture';
import type { DraftStore } from './drafts';
import { UserError } from './errors';
import type { Repository } from './repository';
import { messageSchema, type Draft, type Message, type Reply } from './schema';

export const NOT_STORED_MESSAGE = 'Could not prepare the preview. Click the ApplyProof icon to try again.';

const ACTIONS: Record<Message['type'], string> = {
  save: 'save',
  discard: 'discard',
  delete: 'delete',
  link: 'file the capture',
  unlink: 'remove the capture from the opportunity',
  createOpportunity: 'create the opportunity',
  updateOpportunity: 'save the opportunity',
  deleteOpportunity: 'delete the opportunity',
};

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

  async function save(message: Extract<Message, { type: 'save' }>): Promise<Reply> {
    const draft = await deps.drafts.get(message.tabId);
    // Save only the exact capture that was previewed.
    if (draft?.kind !== 'preview' || draft.evidence.id !== message.evidenceId) {
      return { ok: false, error: 'This preview is no longer current. Capture the text again.' };
    }
    await deps.repository.addEvidence(draft.evidence, message.opportunityIds);
    // The record is saved, so a failed cleanup is not reported as a failed save.
    await attempt(
      deps.drafts.clearIfCurrent(message.tabId, message.evidenceId),
      'ApplyProof saved the record but could not clear its preview.',
    );
    return { ok: true };
  }

  async function run(message: Message): Promise<Reply> {
    switch (message.type) {
      case 'save':
        return save(message);
      case 'discard':
        await deps.drafts.clearIfCurrent(message.tabId, message.evidenceId);
        return { ok: true };
      case 'delete':
        await deps.repository.removeEvidence(message.evidenceId);
        return { ok: true };
      case 'link':
        await deps.repository.link(message.evidenceIds, message.opportunityId);
        return { ok: true };
      case 'unlink':
        await deps.repository.unlink(message.evidenceIds, message.opportunityId);
        return { ok: true };
      case 'createOpportunity': {
        const id = deps.newId();
        await deps.repository.createOpportunity(id, message.fields, deps.now());
        return { ok: true, id };
      }
      case 'updateOpportunity':
        await deps.repository.updateOpportunity(message.opportunityId, message.expectedUpdatedAt, message.fields, deps.now());
        return { ok: true };
      case 'deleteOpportunity':
        await deps.repository.removeOpportunity(message.opportunityId);
        return { ok: true };
    }
  }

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
      try {
        return await run(parsed.data);
      } catch (cause) {
        const error = cause instanceof UserError ? cause.message : `Could not ${ACTIONS[parsed.data.type]}. Try again.`;
        return { ok: false, error };
      }
    },
  };
}
