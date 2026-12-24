import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import { EvidenceCard } from '@/components/EvidenceCard';
import { Mark } from '@/components/Mark';
import { ConfirmDialog } from '@/components/Modal';
import { OpportunityForm } from '@/components/OpportunityForm';
import { OpportunityPicker } from '@/components/OpportunityPicker';
import { useLibrary } from '@/components/useLibrary';
import { openWorkspace, send } from '@/lib/client';
import { localDate, sortOpportunities } from '@/lib/dates';
import { createDraftStore, draftKey } from '@/lib/drafts';
import type { Draft, Message, SavedEvidence } from '@/lib/schema';
import { sensitiveParameter } from '@/lib/url';

const RECENT = 5;
const drafts = createDraftStore(browser.storage.session);

// Set by the background when it opens the panel for a tab.
const tabParam = new URLSearchParams(window.location.search).get('tabId');
const tabId = tabParam === null ? null : Number(tabParam);

export default function App() {
  const library = useLibrary();
  const [draft, setDraft] = useState<Draft | null>(null);
  // Kept while the panel stays open, so several quotes can be filed in the same place.
  const [chosen, setChosen] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<SavedEvidence | null>(null);
  const [deletions, setDeletions] = useState(0);
  const captureHeading = useRef<HTMLHeadingElement>(null);
  const recentHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (tabId === null) return;
    let latest = 0;
    const load = async () => {
      const request = (latest += 1);
      try {
        const next = await drafts.get(tabId);
        if (request === latest) setDraft(next);
      } catch {
        setError('Could not load the preview. Click the ApplyProof icon to try again.');
      }
    };
    const onChanged = (changes: Record<string, { newValue?: unknown }>) => {
      const change = changes[draftKey(tabId)];
      if (!change) return;
      // A fresh capture makes any earlier message out of date.
      if (change.newValue !== undefined) {
        setError('');
        setNotice('');
      }
      void load();
    };
    browser.storage.onChanged.addListener(onChanged);
    void load();
    return () => {
      latest = -1;
      browser.storage.onChanged.removeListener(onChanged);
    };
  }, []);

  // Runs once the dialog has closed; until then the page behind it cannot take focus.
  useEffect(() => {
    if (deletions > 0) recentHeading.current?.focus();
  }, [deletions]);

  if (!library) return null;
  const opportunities = sortOpportunities(library.opportunities, localDate(new Date()));
  const names = new Map(opportunities.map((item) => [item.id, item.name]));
  const filed = chosen.filter((id) => names.has(id));
  const risky = draft?.kind === 'preview' ? sensitiveParameter(draft.evidence.url) : null;

  async function run(message: Message, done: string): Promise<string | null> {
    setBusy(true);
    setError('');
    setNotice('');
    const reply = await send(message);
    setBusy(false);
    if (!reply.ok) return reply.error;
    setNotice(done);
    return null;
  }

  /** For Save and Discard, whose buttons disappear when they succeed. */
  async function finish(message: Message, done: string) {
    const failure = await run(message, done);
    if (failure) setError(failure);
    else captureHeading.current?.focus();
  }

  return (
    <>
      <header>
        <h1 className="brand">
          <Mark /> ApplyProof
        </h1>
        <button
          type="button"
          onClick={() => void openWorkspace().catch(() => setError('Could not open the workspace. Try again.'))}
        >
          Open workspace
        </button>
      </header>

      <main>
        {library.problem && <p role="alert">{library.problem}</p>}
        {error && <p role="alert">{error}</p>}
        <p role="status" className="visually-hidden">
          {notice}
        </p>

        <section aria-labelledby="capture-heading">
          <h2 id="capture-heading" ref={captureHeading} tabIndex={-1}>
            {draft?.kind === 'preview' ? 'New capture, not saved yet' : 'Capture'}
          </h2>
          {draft?.kind === 'preview' && tabId !== null ? (
            <EvidenceCard evidence={draft.evidence} full>
              {risky && (
                <p className="caution">
                  This address includes “{risky}”, which may give access to a private page. The whole address is saved on
                  this device.
                </p>
              )}
              <OpportunityPicker
                opportunities={opportunities}
                selected={filed}
                disabled={busy}
                onToggle={(id, checked) => setChosen(checked ? [...filed, id] : filed.filter((item) => item !== id))}
                onCreate={() => setCreating(true)}
              />
              <div className="actions">
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    void finish(
                      { type: 'save', tabId, evidenceId: draft.evidence.id, opportunityIds: filed },
                      'Capture saved.',
                    )
                  }
                >
                  Save
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void finish({ type: 'discard', tabId, evidenceId: draft.evidence.id }, 'Capture discarded.')
                  }
                >
                  Discard
                </button>
              </div>
            </EvidenceCard>
          ) : draft?.kind === 'error' ? (
            <p role="alert">{draft.message}</p>
          ) : (
            <div className="empty">
              <p>Select a requirement on an HTTPS page, then click the ApplyProof toolbar icon.</p>
              <p className="note">You check the exact words here before anything is saved.</p>
            </div>
          )}
        </section>

        <section aria-labelledby="recent-heading">
          <div className="section-head">
            <h2 id="recent-heading" ref={recentHeading} tabIndex={-1}>
              Recent captures
            </h2>
            <p className="note">{library.evidence.length} saved</p>
          </div>
          {library.evidence.length === 0 && <p className="note">Captures you save will appear here.</p>}
          {library.evidence.slice(0, RECENT).map((item) => (
            <EvidenceCard key={item.id} evidence={item}>
              <p className="note">Filed under {item.opportunityIds.map((id) => names.get(id)).join(', ') || 'Unfiled'}</p>
              <button type="button" onClick={() => setDeleting(item)}>
                Delete<span className="visually-hidden"> capture from {item.title}</span>
              </button>
            </EvidenceCard>
          ))}
          {library.evidence.length > RECENT && <p className="note">Open the workspace to see every capture.</p>}
        </section>
      </main>

      {creating && (
        <OpportunityForm
          title="New opportunity"
          onClose={() => setCreating(false)}
          onSubmit={async (fields) => {
            const reply = await send({ type: 'createOpportunity', fields });
            if (!reply.ok) return reply.error;
            if (reply.id) setChosen([...filed, reply.id]);
            setCreating(false);
            return null;
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title="Delete this capture?"
          action="Delete capture"
          onClose={() => setDeleting(null)}
          onConfirm={async () => {
            const failure = await run({ type: 'delete', evidenceId: deleting.id }, 'Capture deleted.');
            if (failure) return failure;
            setDeleting(null);
            setDeletions(deletions + 1);
            return null;
          }}
        >
          <p>It is removed from this device and from every opportunity. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </>
  );
}
