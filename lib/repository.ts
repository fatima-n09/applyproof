import { SCHEMA_VERSION, evidenceSchema, storedSchema, type Evidence } from './schema';
import type { KeyValueArea } from './storage';

export const STORAGE_KEY = 'applyproof';

export function createRepository(area: KeyValueArea) {
  // Writes are queued so two quick actions cannot overwrite each other.
  let queue: Promise<unknown> = Promise.resolve();

  async function list(): Promise<Evidence[]> {
    const stored = (await area.get(STORAGE_KEY))[STORAGE_KEY];
    if (stored === undefined) return [];
    const parsed = storedSchema.safeParse(stored);
    // Refuse to continue, so unreadable data is never overwritten.
    if (!parsed.success) throw new Error('Saved records could not be read. Nothing was changed.');
    return parsed.data.evidence;
  }

  function update(change: (current: Evidence[]) => Evidence[]): Promise<void> {
    const next = queue.then(async () => {
      const evidence = change(await list());
      await area.set({ [STORAGE_KEY]: { schemaVersion: SCHEMA_VERSION, evidence } });
    });
    queue = next.catch(() => undefined);
    return next;
  }

  return {
    list,
    add(evidence: Evidence): Promise<void> {
      const valid = evidenceSchema.parse(evidence);
      return update((current) => [valid, ...current.filter((item) => item.id !== valid.id)]);
    },
    remove(id: string): Promise<void> {
      return update((current) => current.filter((item) => item.id !== id));
    },
  };
}

export type Repository = ReturnType<typeof createRepository>;
