import { useEffect, useMemo, useRef, useState } from 'react';
import { EvidenceCard } from '@/components/EvidenceCard';
import { ConfirmDialog } from '@/components/Modal';
import { OpportunityForm } from '@/components/OpportunityForm';
import { OpportunityPicker } from '@/components/OpportunityPicker';
import { useLibrary } from '@/components/useLibrary';
import { send } from '@/lib/client';
import { localDate, sortOpportunities } from '@/lib/dates';
import type { Message, Opportunity, SavedEvidence } from '@/lib/schema';
import { buildIndex, filterEvidence, findOpportunities, inScope, type Filters } from '@/lib/search';
import type { Records } from '@/lib/store';
import { siteOf } from '@/lib/url';
import { EmptyState } from './EmptyState';
import { OpportunityHeader } from './OpportunityHeader';
import { Sidebar } from './Sidebar';

type Dialog =
  | { type: 'create' }
  | { type: 'edit'; opportunity: Opportunity }
  | { type: 'deleteOpportunity'; opportunity: Opportunity }
  | { type: 'deleteEvidence'; evidence: SavedEvidence };

const NO_RECORDS: Records = { opportunities: [], evidence: [] };
const NO_FILTERS = { query: '', kind: '', site: '' } as const;
const captures = (count: number) => `${count} ${count === 1 ? 'capture' : 'captures'}`;

/** The address after # names the view, so Back, Forward and reload work. */
function useScope(): string {
  const read = () => window.location.hash.slice(1) || 'all';
  const [scope, setScope] = useState(read);
  useEffect(() => {
    const update = () => setScope(read());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return scope;
}

export default function App() {
  const library = useLibrary();
  const requested = useScope();
  const [filters, setFilters] = useState<Omit<Filters, 'scope'>>({ ...NO_FILTERS, sort: 'newest' });
  const [picked, setPicked] = useState<string[]>([]);
  const [target, setTarget] = useState('');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  // The view whose heading takes focus once a dialog has closed and that view is showing.
  const [focusOn, setFocusOn] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);

  const records = library ?? NO_RECORDS;
  const index = useMemo(() => buildIndex(records), [records]);

  // Messages and selections belong to the view they were made in.
  useEffect(() => {
    setPicked([]);
    setError('');
    setNotice('');
  }, [requested]);

  const today = localDate(new Date());
  const opportunities = sortOpportunities(records.opportunities, today);
  const opportunity = opportunities.find((item) => item.id === requested);
  const scope = opportunity ? opportunity.id : requested === 'unfiled' ? 'unfiled' : 'all';

  useEffect(() => {
    if (focusOn !== scope) return;
    heading.current?.focus();
    setFocusOn(null);
  }, [focusOn, scope]);

  if (!library) return null;

  const inView = library.evidence.filter((item) => inScope(item, scope));
  const sites = [...new Set(inView.map((item) => siteOf(item.url)))].sort();
  // A filter that this view does not offer must not hide records.
  const active: Filters = {
    ...filters,
    scope,
    kind: scope === 'all' ? filters.kind : '',
    site: sites.includes(filters.site) ? filters.site : '',
  };
  const results = filterEvidence(library, index, active);
  const filtered = active.query.trim() !== '' || active.kind !== '' || active.site !== '';
  const found = scope === 'all' ? findOpportunities(opportunities, active.query) : [];
  const selected = results.filter((item) => picked.includes(item.id)).map((item) => item.id);
  const locked = library.problem !== null;

  async function run(message: Message, done: string): Promise<string | null> {
    setError('');
    setNotice('');
    const reply = await send(message);
    if (!reply.ok) return reply.error;
    setNotice(done);
    return null;
  }

  async function change(message: Message, done: string): Promise<boolean> {
    const failure = await run(message, done);
    if (failure) setError(failure);
    return failure === null;
  }

  async function changeSelected(type: 'link' | 'unlink', opportunityId: string, done: string) {
    if (!(await change({ type, evidenceIds: selected, opportunityId }, done))) return;
    setPicked([]);
    setTarget('');
    heading.current?.focus();
  }

  const nameOf = (id: string) => opportunities.find((item) => item.id === id)?.name ?? '';

  return (
    <>
      <Sidebar
        records={library}
        opportunities={opportunities}
        scope={scope}
        today={today}
        disabled={locked}
        onCreate={() => setDialog({ type: 'create' })}
      />

      <main>
        {library.problem && <p role="alert">{library.problem}</p>}
        {error && <p role="alert">{error}</p>}

        {opportunity ? (
          <OpportunityHeader
            opportunity={opportunity}
            today={today}
            heading={heading}
            disabled={locked}
            onEdit={() => setDialog({ type: 'edit', opportunity })}
            onDelete={() => setDialog({ type: 'deleteOpportunity', opportunity })}
          />
        ) : (
          <div className="view-head">
            <h1 ref={heading} tabIndex={-1}>
              {scope === 'unfiled' ? 'Unfiled' : 'All evidence'}
            </h1>
          </div>
        )}

        {inView.length > 0 && (
          <div className="toolbar" role="search">
            <label className="search">
              Search
              <input
                type="search"
                autoComplete="off"
                value={filters.query}
                onChange={(event) => setFilters({ ...filters, query: event.target.value })}
              />
            </label>
            {scope === 'all' && opportunities.length > 0 && (
              <label>
                Type
                <select
                  value={active.kind}
                  onChange={(event) => setFilters({ ...filters, kind: event.target.value as Filters['kind'] })}
                >
                  <option value="">Any</option>
                  <option value="university">University</option>
                  <option value="scholarship">Scholarship</option>
                </select>
              </label>
            )}
            <label>
              Site
              <select value={active.site} onChange={(event) => setFilters({ ...filters, site: event.target.value })}>
                <option value="">Any</option>
                {sites.map((site) => (
                  <option key={site}>{site}</option>
                ))}
              </select>
            </label>
            <label>
              Sort
              <select
                value={filters.sort}
                onChange={(event) => setFilters({ ...filters, sort: event.target.value as Filters['sort'] })}
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </label>
          </div>
        )}

        <p role="status" className="note">
          {notice && `${notice} `}
          {inView.length > 0 && (filtered ? `${results.length} of ${captures(inView.length)}` : captures(inView.length))}
        </p>

        {found.length > 0 && (
          <section className="found" aria-labelledby="found-heading">
            <h2 id="found-heading">Matching opportunities</h2>
            <ul>
              {found.map((item) => (
                <li key={item.id}>
                  <a href={`#${item.id}`}>{item.name}</a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {selected.length > 0 && (
          <div className="selection" role="group" aria-label="Selected captures">
            <strong>{selected.length} selected</strong>
            {opportunities.length > 0 && (
              <>
                <select aria-label="Opportunity to add to" value={target} onChange={(event) => setTarget(event.target.value)}>
                  <option value="">Choose opportunity</option>
                  {opportunities.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="primary"
                  disabled={!target || locked}
                  onClick={() =>
                    void changeSelected('link', target, `Added ${captures(selected.length)} to ${nameOf(target)}.`)
                  }
                >
                  Add
                </button>
              </>
            )}
            {opportunity && (
              <button
                type="button"
                disabled={locked}
                onClick={() =>
                  void changeSelected('unlink', opportunity.id, `Removed ${captures(selected.length)} from ${opportunity.name}.`)
                }
              >
                Remove from this opportunity
              </button>
            )}
            <button type="button" className="quiet" onClick={() => setPicked([])}>
              Clear selection
            </button>
          </div>
        )}

        {results.length > 0 ? (
          <ul className="cards" aria-label="Captures">
            {results.map((item) => (
              <li key={item.id}>
                <EvidenceCard
                  evidence={item}
                  lead={
                    <label className="select-card">
                      <input
                        type="checkbox"
                        checked={selected.includes(item.id)}
                        onChange={(event) =>
                          setPicked(event.target.checked ? [...selected, item.id] : selected.filter((id) => id !== item.id))
                        }
                      />
                      Select<span className="visually-hidden"> capture from {item.title}</span>
                    </label>
                  }
                >
                  <div className="card-foot">
                    <OpportunityPicker
                      opportunities={opportunities}
                      selected={item.opportunityIds}
                      disabled={locked}
                      onToggle={(id, checked) =>
                        change(
                          { type: checked ? 'link' : 'unlink', evidenceIds: [item.id], opportunityId: id },
                          checked ? `Added to ${nameOf(id)}.` : `Removed from ${nameOf(id)}.`,
                        )
                      }
                    />
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => setDialog({ type: 'deleteEvidence', evidence: item })}
                    >
                      Delete<span className="visually-hidden"> capture from {item.title}</span>
                    </button>
                  </div>
                </EvidenceCard>
              </li>
            ))}
          </ul>
        ) : (
          !locked && (
            <EmptyState
              library={library}
              scope={scope}
              filtered={inView.length > 0}
              onClear={() => {
                setFilters({ ...filters, ...NO_FILTERS });
                heading.current?.focus();
              }}
              onCreate={() => setDialog({ type: 'create' })}
            />
          )
        )}
      </main>

      {dialog?.type === 'create' && (
        <OpportunityForm
          title="New opportunity"
          onClose={() => setDialog(null)}
          onSubmit={async (fields) => {
            const reply = await send({ type: 'createOpportunity', fields });
            if (!reply.ok) return reply.error;
            setDialog(null);
            if (reply.id) window.location.hash = reply.id;
            return null;
          }}
        />
      )}
      {dialog?.type === 'edit' && (
        <OpportunityForm
          title="Edit opportunity"
          initial={dialog.opportunity}
          onClose={() => setDialog(null)}
          onSubmit={async (fields) => {
            const { id, updatedAt } = dialog.opportunity;
            const message = { type: 'updateOpportunity', opportunityId: id, expectedUpdatedAt: updatedAt, fields } as const;
            const failure = await run(message, 'Opportunity saved.');
            if (failure === null) setDialog(null);
            return failure;
          }}
        />
      )}
      {dialog?.type === 'deleteOpportunity' && (
        <ConfirmDialog
          title={`Delete ${dialog.opportunity.name}?`}
          action="Delete opportunity"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const failure = await run({ type: 'deleteOpportunity', opportunityId: dialog.opportunity.id }, '');
            if (failure) return failure;
            setDialog(null);
            window.location.hash = 'all';
            setFocusOn('all');
            return null;
          }}
        >
          <DeletionSummary records={library} opportunity={dialog.opportunity} />
        </ConfirmDialog>
      )}
      {dialog?.type === 'deleteEvidence' && (
        <ConfirmDialog
          title="Delete this capture?"
          action="Delete capture"
          onClose={() => setDialog(null)}
          onConfirm={async () => {
            const failure = await run({ type: 'delete', evidenceId: dialog.evidence.id }, 'Capture deleted.');
            if (failure) return failure;
            setDialog(null);
            setFocusOn(scope);
            return null;
          }}
        >
          <p>It is removed from this device and from every opportunity. This cannot be undone.</p>
        </ConfirmDialog>
      )}
    </>
  );
}

/** Says exactly what happens to the evidence before an opportunity is deleted. */
function DeletionSummary({ records, opportunity }: { records: Records; opportunity: Opportunity }) {
  const linked = records.evidence.filter((item) => item.opportunityIds.includes(opportunity.id));
  const unfiled = linked.filter((item) => item.opportunityIds.length === 1).length;
  const shared = linked.length - unfiled;
  return (
    <>
      <p>Its details and notes are deleted. This cannot be undone.</p>
      {linked.length > 0 && (
        <p>
          All evidence is kept:{' '}
          {[
            unfiled > 0 && `${captures(unfiled)} will move to Unfiled`,
            shared > 0 && `${captures(shared)} will stay in other opportunities`,
          ]
            .filter(Boolean)
            .join(', and ')}
          .
        </p>
      )}
    </>
  );
}
