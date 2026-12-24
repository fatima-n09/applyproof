import type { Evidence, Opportunity, SavedEvidence } from '../lib/schema';

/** Invented records shared by the unit and browser tests. */
export const uuid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export const opportunity = (n: number, over: Partial<Opportunity> = {}): Opportunity => ({
  id: uuid(n),
  name: `Opportunity ${n}`,
  kind: 'university',
  organization: '',
  url: '',
  deadline: '',
  notes: '',
  createdAt: '2026-12-01T10:00:00.000Z',
  updatedAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

export const evidence = (n: number, over: Partial<SavedEvidence> = {}): SavedEvidence => ({
  id: uuid(n),
  text: `Requirement ${n}`,
  url: `https://example.edu/page-${n}?course=${n}#entry`,
  title: `Page ${n}`,
  capturedAt: new Date(Date.UTC(2026, 11, 1, 10, n)).toISOString(),
  opportunityIds: [],
  ...over,
});

/** The same record as version 1 stored it. */
export function versionOne({ id, text, url, title, capturedAt }: SavedEvidence): Evidence {
  return { id, text, url, title, capturedAt };
}

export const FIELDS = { name: 'Award', kind: 'scholarship', organization: '', url: '', deadline: '', notes: '' } as const;
