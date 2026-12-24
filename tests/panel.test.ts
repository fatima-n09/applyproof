import { afterEach, describe, expect, it, vi } from 'vitest';
import { createController } from '../lib/controller';
import { createDraftStore } from '../lib/drafts';
import { openTabPanel, type SidePanelApi } from '../lib/panel';
import { createRepository } from '../lib/repository';

const ok = () => Promise.resolve();
const fail = () => Promise.reject(new Error('No tab with id: 1'));

function memoryArea() {
  const data: Record<string, unknown> = {};
  return {
    get: async (key: string) => (key in data ? { [key]: data[key] } : {}),
    set: async (items: Record<string, unknown>) => void Object.assign(data, items),
    remove: async (key: string) => void delete data[key],
  };
}

afterEach(() => vi.restoreAllMocks());

// Vitest also fails the run on any unhandled rejection.
describe('side panel failures', () => {
  it.each<[string, SidePanelApi]>([
    ['setOptions', { setOptions: fail, open: ok }],
    ['open', { setOptions: ok, open: fail }],
    ['both calls', { setOptions: fail, open: fail }],
  ])('keeps the capture when %s rejects', async (_name, sidePanel) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const drafts = createDraftStore(memoryArea());
    const controller = createController({
      drafts,
      repository: createRepository(memoryArea()),
      newId: () => '00000000-0000-4000-8000-000000000001',
      now: () => new Date('2026-12-24T10:00:00.000Z'),
      openPanel: (tabId) => openTabPanel(sidePanel, tabId),
      async readSelection() {
        // Slow enough that a rejection without a handler would be reported.
        await new Promise((resolve) => setTimeout(resolve, 10));
        return { kind: 'selection', text: 'Requirement', url: 'https://example.edu', title: 'T' };
      },
    });

    await expect(controller.handleActionClick(1)).resolves.toBeUndefined();
    expect(await drafts.get(1)).toMatchObject({ kind: 'preview' });
    expect(warn).toHaveBeenCalledOnce();
  });

  it('calls both side panel methods before yielding', () => {
    const setOptions = vi.fn(ok);
    const open = vi.fn(ok);
    void openTabPanel({ setOptions, open }, 7);
    expect(setOptions).toHaveBeenCalledWith({ tabId: 7, path: 'sidepanel.html?tabId=7', enabled: true });
    expect(open).toHaveBeenCalledWith({ tabId: 7 });
  });
});
