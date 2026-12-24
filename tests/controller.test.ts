import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createController, NOT_STORED_MESSAGE } from '../lib/controller';
import { createDraftStore } from '../lib/drafts';
import { createRepository, STORAGE_KEY } from '../lib/repository';
import type { KeyValueArea } from '../lib/storage';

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
    await expect(controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id })).resolves.toEqual({ ok: true });
    expect(await repository.list()).toEqual([evidence]);
    expect(await drafts.get(1)).toBeNull();
  });

  it('keeps previews separate per tab', async () => {
    const { controller, capture, drafts } = setup();
    const first = await capture(1);
    const second = await capture(2);
    expect(await drafts.get(1)).toMatchObject({ evidence: { text: 'Requirement 1' } });
    expect((await controller.handleMessage({ type: 'save', tabId: 2, evidenceId: first.id })).ok).toBe(false);
    await controller.handleMessage({ type: 'discard', tabId: 2, evidenceId: second.id });
    expect(await drafts.get(1)).not.toBeNull();
    expect(await drafts.get(2)).toBeNull();
    expect(local.data.size).toBe(0);
  });

  it('cannot save a discarded or replaced preview', async () => {
    const { controller, capture } = setup();
    const old = await capture(1);
    const current = await capture(1);
    expect((await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: old.id })).ok).toBe(false);
    await controller.handleMessage({ type: 'discard', tabId: 1, evidenceId: current.id });
    expect((await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: current.id })).ok).toBe(false);
    expect(session.data.size).toBe(0);
    expect(local.data.size).toBe(0);
  });

  it('keeps the preview and reports failure when the write fails', async () => {
    const { controller, capture, drafts } = setup();
    const evidence = await capture(1);
    local.failWrites = true;
    expect(await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id })).toEqual({
      ok: false,
      error: 'Could not save. Try again.',
    });
    expect(await drafts.get(1)).not.toBeNull();
  });

  it('keeps records across a restart and deletes them', async () => {
    const first = setup();
    const a = await first.capture(1);
    await first.controller.handleMessage({ type: 'save', tabId: 1, evidenceId: a.id });
    const b = await first.capture(1);
    await first.controller.handleMessage({ type: 'save', tabId: 1, evidenceId: b.id });
    const reopened = setup();
    expect((await reopened.repository.list()).map((item) => item.id)).toEqual([b.id, a.id]);
    await reopened.controller.handleMessage({ type: 'delete', evidenceId: a.id });
    expect((await reopened.repository.list()).map((item) => item.id)).toEqual([b.id]);
  });

  it('never overwrites unreadable stored data', async () => {
    local.data.set(STORAGE_KEY, { schemaVersion: 99 });
    const { controller, capture } = setup();
    const evidence = await capture(1);
    expect((await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id })).ok).toBe(false);
    expect(local.data.get(STORAGE_KEY)).toEqual({ schemaVersion: 99 });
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
    const add = repository.add;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    vi.spyOn(repository, 'add').mockImplementation(async (evidence) => {
      await gate;
      await add(evidence);
    });
    const saving = controller.handleMessage({ type: 'save', tabId: 1, evidenceId: old.id });
    const newer = await capture(1);
    release();
    expect(await saving).toEqual({ ok: true });
    expect(await repository.list()).toEqual([old]);
    expect(await drafts.get(1)).toEqual({ kind: 'preview', evidence: newer });
  });

  it.each(['save', 'discard'] as const)('survive a %s that overlaps the newer write', async (type) => {
    const { controller, capture, drafts } = setup();
    const old = await capture(1);
    const newer = { ...old, id: '00000000-0000-4000-8000-000000000099' };
    const request = controller.handleMessage({ type, tabId: 1, evidenceId: old.id });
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
    expect(await controller.handleMessage({ type: 'save', tabId: 1, evidenceId: evidence.id })).toEqual({ ok: true });
    expect(await repository.list()).toEqual([evidence]);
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
