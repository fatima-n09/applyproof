import { beforeEach, describe, expect, it } from 'vitest';
import { createRepository, STORAGE_KEY } from '../lib/repository';
import { opportunityFieldsSchema } from '../lib/schema';
import { UNREADABLE_STORE } from '../lib/store';
import { evidence, FIELDS, opportunity, uuid, versionOne } from './records';

let stored: unknown;
let writes: number;
let failWrites: boolean;
const now = new Date('2026-12-24T10:00:00.000Z');

const repository = createRepository({
  get: async () => (stored === undefined ? {} : { [STORAGE_KEY]: structuredClone(stored) }),
  set: async (items) => {
    if (failWrites) throw new Error('quota');
    writes += 1;
    stored = structuredClone(items[STORAGE_KEY]);
  },
  remove: async () => {
    stored = undefined;
  },
});

const store = (opportunities: unknown[], records: unknown[]) => ({ schemaVersion: 2, opportunities, evidence: records });
const linksOf = async (n: number) => (await repository.read()).evidence.find((item) => item.id === uuid(n))?.opportunityIds;

beforeEach(() => {
  stored = undefined;
  writes = 0;
  failWrites = false;
});

describe('migration from version 1', () => {
  const old = [
    evidence(1, { text: '  exact\n spacing ', title: '<b>T</b>' }),
    evidence(2, { url: 'https://ana:hunter2@example.edu/?token=abc#access_token=1' }),
  ].map(versionOne);

  it('reads every record unchanged and Unfiled, without writing', async () => {
    stored = { schemaVersion: 1, evidence: old };
    expect(await repository.read()).toEqual({
      opportunities: [],
      evidence: old.map((item) => ({ ...item, opportunityIds: [] })),
      problem: null,
    });
    expect(writes).toBe(0);
  });

  it('writes version 2 once, on the first change', async () => {
    stored = { schemaVersion: 1, evidence: old };
    await repository.createOpportunity(uuid(9), FIELDS, now);
    expect(writes).toBe(1);
    expect(stored).toMatchObject({ schemaVersion: 2, evidence: old.map((item) => ({ ...item, opportunityIds: [] })) });
  });

  it('keeps version 1 when the write fails', async () => {
    stored = { schemaVersion: 1, evidence: old };
    failWrites = true;
    await expect(repository.createOpportunity(uuid(9), FIELDS, now)).rejects.toThrow('quota');
    expect(stored).toEqual({ schemaVersion: 1, evidence: old });
  });
});

describe('damaged data', () => {
  it.each([
    ['a bad record', store([opportunity(9)], [evidence(1), { id: 'bad' }]), [uuid(1)], '1 saved item could not be read.'],
    ['a bad version 1 record', { schemaVersion: 1, evidence: [versionOne(evidence(1)), 7] }, [uuid(1)], '1 saved item'],
    ['a link to nothing', store([], [evidence(1, { opportunityIds: [uuid(9)] })]), [uuid(1)], 'Some links'],
    ['a repeated link', store([opportunity(9)], [evidence(1, { opportunityIds: [uuid(9), uuid(9)] })]), [uuid(1)], 'Some links'],
    ['a repeated record', store([], [evidence(1), evidence(1)]), [uuid(1)], '1 saved item'],
    ['a newer version', { schemaVersion: 3, evidence: [] }, [], UNREADABLE_STORE],
  ])('shows what is readable and refuses changes: %s', async (_name, data, ids, problem) => {
    stored = structuredClone(data);
    const library = await repository.read();
    expect(library.evidence.map((item) => item.id)).toEqual(ids);
    expect(library.problem).toContain(problem);
    await expect(repository.createOpportunity(uuid(8), FIELDS, now)).rejects.toThrow(library.problem!);
    await expect(repository.removeEvidence(uuid(1))).rejects.toThrow(library.problem!);
    expect(stored).toEqual(data);
  });
});

describe('links between evidence and opportunities', () => {
  beforeEach(() => {
    stored = store([opportunity(8), opportunity(9)], [evidence(1), evidence(2, { opportunityIds: [uuid(8)] })]);
  });

  it('files one capture under several opportunities, once each', async () => {
    await repository.link([uuid(1), uuid(2)], uuid(8));
    await repository.link([uuid(1)], uuid(9));
    await repository.link([uuid(1)], uuid(9));
    expect(await linksOf(1)).toEqual([uuid(8), uuid(9)]);
    expect(await linksOf(2)).toEqual([uuid(8)]);
  });

  it('removes only the named link', async () => {
    await repository.link([uuid(2)], uuid(9));
    await repository.unlink([uuid(2)], uuid(8));
    expect(await linksOf(2)).toEqual([uuid(9)]);
  });

  it.each([
    ['opportunity', [uuid(1)], uuid(77), 'That opportunity no longer exists.'],
    ['capture', [uuid(1), uuid(77)], uuid(9), 'That capture no longer exists.'],
  ])('changes nothing when the %s is gone', async (_name, ids, target, message) => {
    await expect(repository.link(ids, target)).rejects.toThrow(message);
    expect(writes).toBe(0);
  });

  it('never changes captured fields', async () => {
    const before = [evidence(1), evidence(2)].map(versionOne);
    await repository.link([uuid(1)], uuid(9));
    await repository.updateOpportunity(uuid(9), opportunity(9).updatedAt, FIELDS, now);
    await repository.removeOpportunity(uuid(8));
    // Saving the same id again must not replace the original either.
    await repository.addEvidence({ ...before[0]!, text: 'replaced' }, []);
    const after = (await repository.read()).evidence.map(versionOne);
    expect(after).toEqual(expect.arrayContaining(before));
    expect(after).toHaveLength(2);
    expect(await linksOf(1)).toEqual([uuid(9)]);
  });
});

describe('deleting an opportunity', () => {
  it('keeps the evidence and its other links, in one write', async () => {
    const records = [evidence(1, { opportunityIds: [uuid(8)] }), evidence(2, { opportunityIds: [uuid(8), uuid(9)] }), evidence(3)];
    stored = store([opportunity(8), opportunity(9)], records);
    await repository.removeOpportunity(uuid(8));
    expect(writes).toBe(1);
    expect(stored).toEqual(
      store([opportunity(9)], [evidence(1), evidence(2, { opportunityIds: [uuid(9)] }), evidence(3)]),
    );
  });

  it('changes nothing when the write fails', async () => {
    const before = store([opportunity(8)], [evidence(1, { opportunityIds: [uuid(8)] })]);
    stored = structuredClone(before);
    failWrites = true;
    await expect(repository.removeOpportunity(uuid(8))).rejects.toThrow('quota');
    expect(stored).toEqual(before);
  });
});

describe('editing an opportunity', () => {
  it('refuses an edit based on an older version', async () => {
    stored = store([opportunity(8)], []);
    const { updatedAt } = opportunity(8);
    // The clock can stand still or go back; the version must still move forward.
    await repository.updateOpportunity(uuid(8), updatedAt, { ...FIELDS, name: 'First' }, new Date(updatedAt));
    await expect(repository.updateOpportunity(uuid(8), updatedAt, { ...FIELDS, name: 'Second' }, now)).rejects.toThrow(
      'changed in another window',
    );
    expect((await repository.read()).opportunities[0]?.name).toBe('First');
  });
});

describe('opportunity fields', () => {
  const valid = (over: object) => opportunityFieldsSchema.safeParse({ ...FIELDS, ...over }).success;

  it.each([
    [{ name: '  ' }, false],
    [{ name: 'n'.repeat(120) }, true],
    [{ name: 'n'.repeat(121) }, false],
    [{ notes: 'n'.repeat(2001) }, false],
    [{ kind: 'job' }, false],
    [{ status: 'Met' }, false],
    [{ deadline: '2028-02-29' }, true],
    [{ deadline: '2027-02-29' }, false],
    [{ deadline: 'soon' }, false],
    [{ url: 'https://example.edu/apply?id=1' }, true],
    [{ url: 'http://example.edu' }, false],
    [{ url: 'javascript:alert(1)' }, false],
    [{ url: 'https://ana:hunter2@example.edu' }, false],
  ])('%j is valid: %s', (over, expected) => {
    expect(valid(over)).toBe(expected);
  });
});
