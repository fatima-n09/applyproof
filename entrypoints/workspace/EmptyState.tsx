import type { Library } from '@/lib/store';

interface Props {
  library: Library;
  scope: string;
  filtered: boolean;
  onClear: () => void;
  onCreate: () => void;
}

/** Says why nothing is listed and what to do next. */
export function EmptyState({ library, scope, filtered, onClear, onCreate }: Props) {
  if (filtered) {
    return (
      <div className="empty">
        <h2>No captures match</h2>
        <p>Try fewer words, or clear the filters. This searches only what you have saved.</p>
        <button type="button" onClick={onClear}>
          Clear search and filters
        </button>
      </div>
    );
  }
  if (library.evidence.length === 0 && scope === 'all') {
    return (
      <div className="empty">
        <h2>Start with a page you are reading</h2>
        <ol>
          <li>Open an admissions or scholarship page and select the exact requirement.</li>
          <li>Click the ApplyProof toolbar icon and check the preview.</li>
          <li>Save it. The quote and its source will appear here.</li>
        </ol>
        {library.opportunities.length === 0 && (
          <button type="button" className="primary" onClick={onCreate}>
            Add your first opportunity
          </button>
        )}
      </div>
    );
  }
  if (scope === 'unfiled') {
    return (
      <div className="empty">
        <h2>Nothing is waiting to be filed</h2>
        <p>Captures you save without choosing an opportunity will appear here.</p>
      </div>
    );
  }
  const unfiled = library.evidence.filter((item) => item.opportunityIds.length === 0).length;
  return (
    <div className="empty">
      <h2>No evidence here yet</h2>
      <p>Capture a requirement from a page and file it under this opportunity in the side panel.</p>
      {unfiled > 0 ? (
        <a href="#unfiled">Choose from {unfiled} unfiled</a>
      ) : (
        library.evidence.length > 0 && <a href="#all">Choose from all evidence</a>
      )}
    </div>
  );
}
