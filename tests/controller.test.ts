import { beforeEach, describe, expect, it } from 'vitest';
import { createController } from '../lib/controller';
import { createDraftStore } from '../lib/drafts';
import { createRepository, STORAGE_KEY } from '../lib/repository';
import type { KeyValueArea } from '../lib/storage';

function memoryArea() {
  const data = new Map<string, unknown>();
  const area = {
    data,
    failWrites: false,
    async get(key: string) {
      return data.has(key) ? { [key]: structuredClone(data.get(key)) } : {};
    },
    async set(items: Record<string, unknown>) {
      if (area.failWrites) throw new Error('quota');
      for (const [key, value] of Object.entries(items)) data.set(key, structuredClone(value));
    },
    async remove(key: string) {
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
