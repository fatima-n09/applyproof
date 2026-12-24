import { useState, type ReactNode } from 'react';
import { formatTime } from '@/lib/dates';
import type { Evidence } from '@/lib/schema';
import { displayUrl, siteOf } from '@/lib/url';
import { SourceLink } from './SourceLink';

const LONG_QUOTE = 420;

interface Props {
  evidence: Evidence;
  /** Shows everything that will be saved, for checking against the page. */
  full?: boolean;
  /** Shown at the start of the card, such as a selection checkbox. */
  lead?: ReactNode;
  children: ReactNode;
}

/** Captured content is rendered only as text, never as HTML. */
export function EvidenceCard({ evidence, full = false, lead, children }: Props) {
  const [expanded, setExpanded] = useState(false);
  const long = !full && evidence.text.length > LONG_QUOTE;

  return (
    <article className="card">
      {lead}
      <blockquote className={long && !expanded ? 'clamped' : undefined}>{evidence.text}</blockquote>
      {long && (
        <button type="button" className="quiet" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
          {expanded ? 'Show less' : 'Show full quote'}
        </button>
      )}
      {full ? (
        <dl className="source">
          <dt>Page title</dt>
          <dd>{evidence.title}</dd>
          <dt>Source URL</dt>
          <dd>{displayUrl(evidence.url)}</dd>
          <dt>Captured</dt>
          <dd>
            <time dateTime={evidence.capturedAt}>{formatTime(evidence.capturedAt)}</time>
          </dd>
        </dl>
      ) : (
        <div className="source">
          <p className="source-title">{evidence.title}</p>
          <p>
            {siteOf(evidence.url)} · <time dateTime={evidence.capturedAt}>{formatTime(evidence.capturedAt)}</time>
          </p>
          <p>
            <SourceLink url={evidence.url}>Open source page</SourceLink>
          </p>
        </div>
      )}
      {children}
    </article>
  );
}
