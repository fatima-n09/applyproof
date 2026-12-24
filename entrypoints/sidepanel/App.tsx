import { useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import { createDraftStore, draftKey } from '@/lib/drafts';
import { createRepository, STORAGE_KEY } from '@/lib/repository';
import type { Draft, Evidence, Message, Reply } from '@/lib/schema';
import { EvidenceCard } from './EvidenceCard';

const drafts = createDraftStore(browser.storage.session);
const repository = createRepository(browser.storage.local);

// Set by the background when it opens the panel for a tab.
const tabParam = new URLSearchParams(window.location.search).get('tabId');
const tabId = tabParam === null ? null : Number(tabParam);

export default function App() {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [records, setRecords] = useState<Evidence[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setDraft(tabId === null ? null : await drafts.get(tabId));
      setRecords(await repository.list());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load records.');
    }
  }, []);

  useEffect(() => {
    const onChanged = (changes: Record<string, { newValue?: unknown }>) => {
      const draftChange = tabId === null ? undefined : changes[draftKey(tabId)];
      // A fresh capture makes any earlier error out of date.
      if (draftChange?.newValue !== undefined) setError('');
      if (STORAGE_KEY in changes || draftChange) void load();
    };
    browser.storage.onChanged.addListener(onChanged);
    void load();
    return () => browser.storage.onChanged.removeListener(onChanged);
  }, [load]);

  async function send(message: Message) {
    setBusy(true);
    setError('');
    try {
      const reply: Reply = await browser.runtime.sendMessage(message);
      if (!reply.ok) setError(reply.error);
    } catch {
      setError('ApplyProof did not respond. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main>
      <h1>ApplyProof</h1>
      {error && <p role="alert">{error}</p>}

      <section aria-live="polite">
        {draft?.kind === 'preview' && tabId !== null ? (
          <>
            <h2>Preview, not saved yet</h2>
            <EvidenceCard evidence={draft.evidence}>
              <button disabled={busy} onClick={() => void send({ type: 'save', tabId, evidenceId: draft.evidence.id })}>
                Save
              </button>
              <button disabled={busy} onClick={() => void send({ type: 'discard', tabId, evidenceId: draft.evidence.id })}>
                Discard
              </button>
            </EvidenceCard>
          </>
        ) : draft?.kind === 'error' ? (
          <p role="alert">{draft.message}</p>
        ) : (
          <p>Select text on an HTTPS page, then click the ApplyProof toolbar icon.</p>
        )}
      </section>

      <section>
        <h2>Saved evidence ({records.length})</h2>
        {records.map((record) => (
          <EvidenceCard key={record.id} evidence={record}>
            <button disabled={busy} onClick={() => void send({ type: 'delete', evidenceId: record.id })}>
              Delete
            </button>
          </EvidenceCard>
        ))}
      </section>
    </main>
  );
}
