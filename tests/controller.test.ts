import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createController, NOT_STORED_MESSAGE } from '../lib/controller';
import { createDraftStore } from '../lib/drafts';
import { createRepository, STORAGE_KEY, type Repository } from '../lib/repository';
import type { KeyValueArea } from '../lib/storage';
import { versionOne } from './records';

/** Saved captures without their links, for comparing with what was previewed. */
async function savedIn(repository: Repository) {
  return (await repository.read()).evidence.map(versionOne);
}

function memoryArea() {
  const data = new Map<string, unknown>();
  const area = {
    data,
    failWrites: false,
    failRemoves: false,
    async get(key: string) {
      return data.has(key) ? { [key]: structuredClone(data.get(key)) } : {};
    },
    async set(items: Record<string, unknown>) {
      if (area.failWrites) throw new Error('quota');
      for (const [key, value] of Object.entries(items)) data.set(key, structuredClone(value));
    },
    async remove(key: string) {
      if (area.failRemoves) throw new Error('unavailable');
      data.delete(key);
    },
  } satisfies KeyValueArea & Record<string, unknown>;
  return area;
}

let local: ReturnType<typeof memoryArea>;
let session: ReturnType<typeof memoryArea>;
let calls: string[];
let text: string;
let counter: number;

function setup() {
  const drafts = createDraftStore(session);
  const repository = createRepository(local);
  const controller = createController({
    drafts,
    repository,
    newId: () => `00000000-0000-4000-8000-${String((counter += 1)).padStart(12, '0')}`,
    now: () => new Date('2026-12-24T10:00:00.000Z'),
    async openPanel() {
      calls.push('open');
    },
    async readSelection(tabId) {
      calls.push('read');
      return { kind: 'selection', text: `${text} ${tabId}`, url: 'https://example.edu', title: 'T' };
    },
  });
  async function capture(tabId: number) {
    await controller.handleActionClick(tabId);
    const draft = await drafts.get(tabId);
    if (draft?.kind !== 'preview') throw new Error('no preview');
    return draft.evidence;
  }
  return { controller, drafts, repository, capture };
}

afterEach(() => vi.restoreAllMocks());

beforeEach(() => {
  local = memoryArea();
  session = memoryArea();
  calls = [];
  text = 'Requirement';
  counter = 0;
});

describe('controller', () => {
  it('opens the panel before reading the page', async () => {
    const { capture } = setup();
    await capture(1);
    expect(calls).toEqual(['open', 'read']);
  });

  it('writes nothing to local storage until Save', async () => {
    const { controller, capture, repository, drafts } = setup();
    const evidence = await capture(1);
    expect(local.data.size).toBe(0);
    await expect(controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id, opportunityIds: [] })).resolves.toEqual({ ok: true });
    expect(await savedIn(repository)).toEqual([evidence]);
    expect(await drafts.get(1)).toBeNull();
  });

  it('keeps previews separate per tab', async () => {
    const { controller, capture, drafts } = setup();
    const first = await capture(1);
    const second = await capture(2);
    expect(await drafts.get(1)).toMatchObject({ evidence: { text: 'Requirement 1' } });
    expect((await controller.handleMessage({ type: 'save', tabId: 2, evidenceId: first.id, opportunityIds: [] })).ok).toBe(false);
    await controller.handleMessage({ type: 'discard', tabId: 2, evidenceId: second.id });
    expect(await drafts.get(1)).not.toBeNull();
    expect(await drafts.get(2)).toBeNull();
    expect(local.data.size).toBe(0);
  });

  it('cannot save a discarded or replaced preview', async () => {
    const { controller, capture } = setup();
    const old = await capture(1);
    const current = await capture(1);
    expect((await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: old.id, opportunityIds: [] })).ok).toBe(false);
    await controller.handleMessage({ type: 'discard', tabId: 1, evidenceId: current.id });
    expect((await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: current.id, opportunityIds: [] })).ok).toBe(false);
    expect(session.data.size).toBe(0);
    expect(local.data.size).toBe(0);
  });

  it('keeps the preview and reports failure when the write fails', async () => {
    const { controller, capture, drafts } = setup();
    const evidence = await capture(1);
    local.failWrites = true;
    expect(await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id, opportunityIds: [] })).toEqual({
      ok: false,
      error: 'Could not save. Try again.',
    });
    expect(await drafts.get(1)).not.toBeNull();
  });

  it('keeps records across a restart and deletes them', async () => {
    const first = setup();
    const a = await first.capture(1);
    await first.controller.handleMessage({ type: 'save', tabId: 1, evidenceId: a.id, opportunityIds: [] });
    const b = await first.capture(1);
    await first.controller.handleMessage({ type: 'save', tabId: 1, evidenceId: b.id, opportunityIds: [] });
    const reopened = setup();
    expect((await savedIn(reopened.repository)).map((item) => item.id)).toEqual([b.id, a.id]);
    await reopened.controller.handleMessage({ type: 'delete', evidenceId: a.id });
    expect((await savedIn(reopened.repository)).map((item) => item.id)).toEqual([b.id]);
  });

  it('never overwrites unreadable stored data', async () => {
    local.data.set(STORAGE_KEY, { schemaVersion: 99 });
    const { controller, capture } = setup();
    const evidence = await capture(1);
    expect((await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id, opportunityIds: [] })).ok).toBe(false);
    expect(local.data.get(STORAGE_KEY)).toEqual({ schemaVersion: 99 });
  });

  it('files a saved capture, and keeps the preview if an opportunity is gone', async () => {
    const { controller, capture, repository, drafts } = setup();
    const fields = { name: 'Award', kind: 'scholarship', organization: '', url: '', deadline: '', notes: '' };
    const created = await controller.handleMessage({ type: 'createOpportunity', fields });
    if (!created.ok) throw new Error(created.error);
    const evidence = await capture(1);
    const missing = '00000000-0000-4000-8000-00000000dead';
    expect(
      await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id, opportunityIds: [missing] }),
    ).toEqual({ ok: false, error: 'That opportunity no longer exists.' });
    expect(await drafts.get(1)).toMatchObject({ kind: 'preview' });
    await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id, opportunityIds: [created.id] });
    expect((await repository.read()).evidence).toEqual([{ ...evidence, opportunityIds: [created.id] }]);
  });

  it.each([
    ['captured text', { type: 'link', evidenceIds: [], opportunityId: '00000000-0000-4000-8000-000000000001', text: 'x' }],
    ['repeated opportunities', {
      type: 'save',
      tabId: 1,
      evidenceId: '00000000-0000-4000-8000-000000000001',
      opportunityIds: ['00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000002'],
    }],
  ])('refuses a message with %s', async (_name, message) => {
    expect(await setup().controller.handleMessage(message)).toEqual({ ok: false, error: 'Unknown request.' });
  });

  it('rejects unknown messages', async () => {
    const { controller } = setup();
    expect((await controller.handleMessage({ type: 'wipe' })).ok).toBe(false);
  });
});

describe('newer previews', () => {
  it('survive a save of an older preview that is still writing', async () => {
    const { controller, capture, repository, drafts } = setup();
    const old = await capture(1);
    const add = repository.addEvidence;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(repository, 'addEvidence').mockImplementation(async (...args) => {
      await gate;
      await add(...args);
    });
    const saving = controller.handleMessage({ type: 'save', tabId: 1, evidenceId: old.id, opportunityIds: [] });
    const newer = await capture(1);
    release();
    expect(await saving).toEqual({ ok: true });
    expect(await savedIn(repository)).toEqual([old]);
    expect(await drafts.get(1)).toEqual({ kind: 'preview', evidence: newer });
  });

  it.each(['save', 'discard'] as const)('survive a %s that overlaps the newer write', async (type) => {
    const { controller, capture, drafts } = setup();
    const old = await capture(1);
    const newer = { ...old, id: '00000000-0000-4000-8000-000000000099' };
    const request = controller.handleMessage({
      type,
      tabId: 1,
      evidenceId: old.id,
      ...(type === 'save' && { opportunityIds: [] }),
    });
    const writing = drafts.set(1, { kind: 'preview', evidence: newer });
    await Promise.all([request, writing]);
    expect(await drafts.get(1)).toEqual({ kind: 'preview', evidence: newer });
  });
});

describe('session storage failures', () => {
  const quiet = () => vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  it('does not reject when the preview cannot be stored', async () => {
    const warn = quiet();
    session.failWrites = true;
    const { controller, drafts } = setup();
    await expect(controller.handleActionClick(1)).resolves.toBeUndefined();
    expect(await drafts.get(1)).toBeNull();
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('shows a message when only the preview write fails', async () => {
    quiet();
    const { controller, drafts } = setup();
    vi.spyOn(session, 'set').mockRejectedValueOnce(new Error('quota'));
    await controller.handleActionClick(1);
    expect(await drafts.get(1)).toEqual({ kind: 'error', message: NOT_STORED_MESSAGE });
  });

  it('still captures when the old preview cannot be cleared', async () => {
    quiet();
    session.failRemoves = true;
    const { capture } = setup();
    await expect(capture(1)).resolves.toMatchObject({ text: 'Requirement 1' });
  });

  it('reports a saved record as saved when its preview cannot be cleared', async () => {
    quiet();
    const { controller, capture, repository } = setup();
    const evidence = await capture(1);
    session.failRemoves = true;
    expect(await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id, opportunityIds: [] })).toEqual({ ok: true });
    expect(await savedIn(repository)).toEqual([evidence]);
  });

  it('does not reject when tab-close cleanup fails', async () => {
    const warn = quiet();
    const { controller, capture } = setup();
    await capture(1);
    session.failRemoves = true;
    await expect(controller.handleTabRemoved(1)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
  });

  it('removes the preview when its tab closes', async () => {
    const { controller, capture, drafts } = setup();
    await capture(1);
    await controller.handleTabRemoved(1);
    expect(await drafts.get(1)).toBeNull();
  });
});

describe('rapid icon clicks', () => {
  // Each page read stays pending until the test settles it, so the finishing order is fixed.
  function deferredSetup() {
    const reads: { resolve(text: string): void; reject(): void }[] = [];
    const drafts = createDraftStore(session);
    const controller = createController({
      drafts,
      repository: createRepository(local),
      newId: () => `00000000-0000-4000-8000-${String((counter += 1)).padStart(12, '0')}`,
      now: () => new Date('2026-12-24T10:00:00.000Z'),
      openPanel: async () => {},
      readSelection: () =>
        new Promise((resolve, reject) => {
          reads.push({
            resolve: (value) => resolve({ kind: 'selection', text: value, url: 'https://example.edu', title: 'T' }),
            reject: () => reject(new Error('gone')),
          });
        }),
    });
    async function click(tabId: number) {
      const count = reads.length;
      const done = controller.handleActionClick(tabId);
      await vi.waitFor(() => expect(reads).toHaveLength(count + 1));
      return { done, read: reads[count]! };
    }
    return { controller, drafts, click };
  }

  it('keeps the newer preview when the older read finishes last', async () => {
    const { drafts, click } = deferredSetup();
    const older = await click(1);
    const newer = await click(1);
    newer.read.resolve('newer');
    await newer.done;
    older.read.resolve('older');
    await older.done;
    expect(await drafts.get(1)).toMatchObject({ evidence: { text: 'newer' } });
  });

  it('never shows the older preview when its read finishes first', async () => {
    const { drafts, click } = deferredSetup();
    const older = await click(1);
    const newer = await click(1);
    older.read.resolve('older');
    await older.done;
    expect(await drafts.get(1)).toBeNull();
    newer.read.resolve('newer');
    await newer.done;
    expect(await drafts.get(1)).toMatchObject({ evidence: { text: 'newer' } });
  });

  it('ignores a late failure from the older read', async () => {
    const { drafts, click } = deferredSetup();
    const older = await click(1);
    const newer = await click(1);
    newer.read.resolve('newer');
    await newer.done;
    older.read.reject();
    await older.done;
    expect(await drafts.get(1)).toMatchObject({ kind: 'preview' });
  });

  it('does not replace a newer preview after an older write fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { drafts, click } = deferredSetup();
    const older = await click(1);
    let fail = () => {};
    const write = vi.spyOn(session, 'set').mockImplementationOnce(
      () => new Promise<void>((_resolve, reject) => (fail = () => reject(new Error('quota')))),
    );
    older.read.resolve('older');
    await vi.waitFor(() => expect(write).toHaveBeenCalledOnce());
    // The second click is queued behind the pending write, so release it before waiting.
    const clicking = click(1);
    fail();
    const newer = await clicking;
    await older.done;
    expect(write).toHaveBeenCalledOnce(); // no error notice from the outdated request
    newer.read.resolve('newer');
    await newer.done;
    expect(await drafts.get(1)).toMatchObject({ evidence: { text: 'newer' } });
  });

  it('tracks each tab separately', async () => {
    const { drafts, click } = deferredSetup();
    const first = await click(1);
    const second = await click(2);
    second.read.resolve('two');
    first.read.resolve('one');
    await Promise.all([first.done, second.done]);
    expect(await drafts.get(1)).toMatchObject({ evidence: { text: 'one' } });
    expect(await drafts.get(2)).toMatchObject({ evidence: { text: 'two' } });
  });

  it('writes nothing for a tab that closed during the read', async () => {
    const { controller, click } = deferredSetup();
    const pending = await click(1);
    await controller.handleTabRemoved(1);
    pending.read.resolve('late');
    await pending.done;
    expect(session.data.size).toBe(0);
  });
});
