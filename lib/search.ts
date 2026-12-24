import type { Opportunity, SavedEvidence } from './schema';
import type { Records } from './store';
import { displayUrl, siteOf } from './url';

export interface Filters {
  query: string;
  /** 'all', 'unfiled' or an opportunity id. */
  scope: string;
  kind: '' | Opportunity['kind'];
  site: string;
  sort: 'newest' | 'oldest';
}

/** Ignores case and accents, so "resume" finds "Résumé". */
const normalize = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export const searchTerms = (query: string): string[] => normalize(query).split(/\s+/).filter(Boolean);

const matches = (haystack: string, terms: string[]): boolean => terms.every((term) => haystack.includes(term));

const opportunityText = (item: Opportunity): string => `${item.name}\n${item.organization}\n${item.notes}`;

/** Searchable text for each capture, including the opportunities it is filed under. */
export function buildIndex({ opportunities, evidence }: Records): Map<string, string> {
  const texts = new Map(opportunities.map((item) => [item.id, opportunityText(item)]));
  return new Map(
    evidence.map((item) => [
      item.id,
      normalize([item.text, item.title, displayUrl(item.url), ...item.opportunityIds.map((id) => texts.get(id) ?? '')].join('\n')),
    ]),
  );
}

export function inScope(item: SavedEvidence, scope: string): boolean {
  if (scope === 'all') return true;
  return scope === 'unfiled' ? item.opportunityIds.length === 0 : item.opportunityIds.includes(scope);
}

export function filterEvidence(records: Records, index: Map<string, string>, filters: Filters): SavedEvidence[] {
  const terms = searchTerms(filters.query);
  const kinds = new Map(records.opportunities.map((item) => [item.id, item.kind]));
  const direction = filters.sort === 'newest' ? -1 : 1;
  return records.evidence
    .filter(
      (item) =>
        inScope(item, filters.scope) &&
        (filters.kind === '' || item.opportunityIds.some((id) => kinds.get(id) === filters.kind)) &&
        (filters.site === '' || siteOf(item.url) === filters.site) &&
        matches(index.get(item.id) ?? '', terms),
    )
    .sort((a, b) => direction * a.capturedAt.localeCompare(b.capturedAt));
}

export function findOpportunities(items: Opportunity[], query: string): Opportunity[] {
  const terms = searchTerms(query);
  return terms.length === 0 ? [] : items.filter((item) => matches(normalize(opportunityText(item)), terms));
}
