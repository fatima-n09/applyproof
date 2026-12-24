import { UserError } from './errors';
import {
  evidenceSchema,
  opportunityFieldsSchema,
  SCHEMA_VERSION,
  type Evidence,
  type Opportunity,
  type OpportunityFields,
} from './schema';
import type { KeyValueArea } from './storage';
import { readStore, storedSchema, type Library, type Records } from './store';

export const STORAGE_KEY = 'applyproof';

const MISSING_OPPORTUNITY = 'That opportunity no longer exists.';
const MISSING_EVIDENCE = 'That capture no longer exists.';
const STALE_EDIT = 'This opportunity was changed in another window. Close this form and open it again to see the latest version.';

export function createRepository(area: KeyValueArea) {
  // Writes are queued so two quick actions cannot overwrite each other.
  let queue: Promise<unknown> = Promise.resolve();

  async function read(): Promise<Library> {
    return readStore((await area.get(STORAGE_KEY))[STORAGE_KEY]);
  }

  /** Every change is one write of one key, so it happens completely or not at all. */
  function update(change: (current: Records) => Records): Promise<void> {
    const next = queue.then(async () => {
      const { problem, ...current } = await read();
      // Refuse to continue, so unreadable data is never overwritten.
      if (problem !== null) throw new UserError(problem);
      const store = storedSchema.parse({ schemaVersion: SCHEMA_VERSION, ...change(current) });
      await area.set({ [STORAGE_KEY]: store });
    });
    queue = next.catch(() => undefined);
    return next;
  }

  function requireOpportunities({ opportunities }: Records, ids: string[]): void {
    if (!ids.every((id) => opportunities.some((item) => item.id === id))) throw new UserError(MISSING_OPPORTUNITY);
  }

  function requireEvidence({ evidence }: Records, ids: string[]): void {
    const known = new Set(evidence.map((item) => item.id));
    if (!ids.every((id) => known.has(id))) throw new UserError(MISSING_EVIDENCE);
  }

  return {
    read,

    addEvidence(captured: Evidence, opportunityIds: string[]): Promise<void> {
      const valid = evidenceSchema.parse(captured);
      return update((current) => {
        requireOpportunities(current, opportunityIds);
        // Saving the same capture again adds links and keeps the ones it has.
        const existing = current.evidence.find((item) => item.id === valid.id);
        const links = [...new Set([...(existing?.opportunityIds ?? []), ...opportunityIds])];
        const others = current.evidence.filter((item) => item.id !== valid.id);
        return { ...current, evidence: [{ ...(existing ?? valid), opportunityIds: links }, ...others] };
      });
    },

    removeEvidence(id: string): Promise<void> {
      return update((current) => ({ ...current, evidence: current.evidence.filter((item) => item.id !== id) }));
    },

    link(evidenceIds: string[], opportunityId: string): Promise<void> {
      return update((current) => {
        requireOpportunities(current, [opportunityId]);
        requireEvidence(current, evidenceIds);
        return {
          ...current,
          evidence: current.evidence.map((item) =>
            evidenceIds.includes(item.id) && !item.opportunityIds.includes(opportunityId)
              ? { ...item, opportunityIds: [...item.opportunityIds, opportunityId] }
              : item,
          ),
        };
      });
    },

    unlink(evidenceIds: string[], opportunityId: string): Promise<void> {
      return update((current) => {
        requireEvidence(current, evidenceIds);
        return {
          ...current,
          evidence: current.evidence.map((item) =>
            evidenceIds.includes(item.id)
              ? { ...item, opportunityIds: item.opportunityIds.filter((id) => id !== opportunityId) }
              : item,
          ),
        };
      });
    },

    createOpportunity(id: string, fields: OpportunityFields, now: Date): Promise<void> {
      const valid = opportunityFieldsSchema.parse(fields);
      const time = now.toISOString();
      return update((current) => ({
        ...current,
        opportunities: [...current.opportunities, { ...valid, id, createdAt: time, updatedAt: time }],
      }));
    },

    updateOpportunity(id: string, expectedUpdatedAt: string, fields: OpportunityFields, now: Date): Promise<void> {
      const valid = opportunityFieldsSchema.parse(fields);
      return update((current) => {
        requireOpportunities(current, [id]);
        const edit = (item: Opportunity): Opportunity => {
          if (item.updatedAt !== expectedUpdatedAt) throw new UserError(STALE_EDIT);
          // Always later than before, so two edits can never share a version.
          const time = Math.max(now.getTime(), Date.parse(item.updatedAt) + 1);
          return { ...item, ...valid, updatedAt: new Date(time).toISOString() };
        };
        return { ...current, opportunities: current.opportunities.map((item) => (item.id === id ? edit(item) : item)) };
      });
    },

    /** Removes the opportunity and only its own links. Evidence and other links stay. */
    removeOpportunity(id: string): Promise<void> {
      return update((current) => ({
        opportunities: current.opportunities.filter((item) => item.id !== id),
        evidence: current.evidence.map((item) =>
          item.opportunityIds.includes(id)
            ? { ...item, opportunityIds: item.opportunityIds.filter((linked) => linked !== id) }
            : item,
        ),
      }));
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
