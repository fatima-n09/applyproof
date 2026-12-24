// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';

type Listener = (changes: Record<string, { newValue?: unknown; oldValue?: unknown }>) => void;

const mock = vi.hoisted(() => ({ session: {} as Record<string, unknown>, listeners: new Set<Listener>() }));

vi.mock('wxt/browser', () => ({
  browser: {
    storage: {
      session: { get: async (key: string) => ({ [key]: mock.session[key] }) },
      local: { get: async () => ({}) },
      onChanged: {
        addListener: (listener: Listener) => mock.listeners.add(listener),
        removeListener: (listener: Listener) => mock.listeners.delete(listener),
      },
    },
    runtime: { sendMessage: async () => ({ ok: false, error: 'This preview is no longer current.' }) },
  },
}));

const preview = (id: string, text: string) => ({
  kind: 'preview',
  evidence: { id, text, url: 'https://example.edu', title: 'T', capturedAt: '2026-12-24T10:00:00.000Z' },
});

async function change(key: string, value: { newValue?: unknown; oldValue?: unknown }) {
  await act(async () => mock.listeners.forEach((listener) => listener({ [key]: value })));
}

it('drops an old error when a fresh capture arrives', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  window.history.replaceState(null, '', '?tabId=1');
  mock.session['draft:1'] = preview('00000000-0000-4000-8000-000000000001', 'Old text');
  const { default: App } = await import('../entrypoints/sidepanel/App');
  const container = document.body.appendChild(document.createElement('div'));
  const root = createRoot(container);
  await act(async () => root.render(<App />));

  const save = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Save')!;
  await act(async () => save.click());
  const alert = () => container.querySelector('[role="alert"]')?.textContent;
  expect(alert()).toBe('This preview is no longer current.');

  // Unrelated changes and another tab's capture leave the error in place.
  await change('applyproof', { newValue: {} });
  await change('draft:2', { newValue: preview('00000000-0000-4000-8000-000000000003', 'Other tab') });
  expect(alert()).toBe('This preview is no longer current.');

  mock.session['draft:1'] = preview('00000000-0000-4000-8000-000000000002', 'New text');
  await change('draft:1', { newValue: mock.session['draft:1'] });
  expect(alert()).toBeUndefined();
  expect(container.textContent).toContain('New text');
  await act(async () => root.unmount());
});
