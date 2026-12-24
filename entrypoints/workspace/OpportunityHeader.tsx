import type { RefObject } from 'react';
import { SourceLink } from '@/components/SourceLink';
import { formatDate, timeLeft } from '@/lib/dates';
import type { Opportunity } from '@/lib/schema';
import { siteOf } from '@/lib/url';

interface Props {
  opportunity: Opportunity;
  today: string;
  heading: RefObject<HTMLHeadingElement | null>;
  disabled: boolean;
  onEdit: () => void;
  onDelete: () => void;
}

export function OpportunityHeader({ opportunity, today, heading, disabled, onEdit, onDelete }: Props) {
  const { name, kind, organization, url, deadline, notes } = opportunity;
  return (
    <div className="view-head">
      <div className="view-title">
        <h1 ref={heading} tabIndex={-1}>
          {name}
        </h1>
        <div className="actions">
          <button type="button" disabled={disabled} onClick={onEdit}>
            Edit
          </button>
          <button type="button" disabled={disabled} onClick={onDelete}>
            Delete opportunity
          </button>
        </div>
      </div>
      <dl className="facts">
        <div>
          <dt>Type</dt>
          <dd>{kind === 'university' ? 'University' : 'Scholarship'}</dd>
        </div>
        {organization && (
          <div>
            <dt>Organization</dt>
            <dd>{organization}</dd>
          </div>
        )}
        {deadline && (
          <div>
            <dt>Deadline you entered</dt>
            <dd>
              {formatDate(deadline)}, {timeLeft(deadline, today)}
            </dd>
          </div>
        )}
        {url && (
          <div>
            <dt>Link you added</dt>
            <dd>
              {siteOf(url)} · <SourceLink url={url}>Open link</SourceLink>
            </dd>
          </div>
        )}
      </dl>
      {notes && (
        <section className="my-notes" aria-labelledby="notes-heading">
          <h2 id="notes-heading">Your notes</h2>
          <p>{notes}</p>
        </section>
      )}
    </div>
  );
}
