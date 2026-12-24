import type { ReactNode } from 'react';
import type { Evidence } from '@/lib/schema';

/** Captured page content is rendered only as text, never as HTML or a live link. */
export function EvidenceCard({ evidence, children }: { evidence: Evidence; children: ReactNode }) {
  return (
    <article className="card">
      <blockquote>{evidence.text}</blockquote>
      <dl>
        <dt>Page title</dt>
        <dd>{evidence.title}</dd>
        <dt>Source URL</dt>
        <dd>{evidence.url}</dd>
        <dt>Captured</dt>
        <dd>
          <time dateTime={evidence.capturedAt}>{new Date(evidence.capturedAt).toLocaleString()}</time>
        </dd>
      </dl>
      <div className="actions">{children}</div>
    </article>
  );
}
