import { z } from 'zod';
import {
  evidenceSchema,
  opportunitySchema,
  savedEvidenceSchema,
  SCHEMA_VERSION,
  type Opportunity,
  type SavedEvidence,
} from './schema';

export interface Records {
  opportunities: Opportunity[];
  evidence: SavedEvidence[];
}

/** Everything that could be read. When `problem` is set, changes must be refused. */
export interface Library extends Records {
  problem: string | null;
}

const PAUSED = 'Nothing was changed, and changes are paused to protect your data.';
export const UNREADABLE_STORE = `Saved records could not be read. ${PAUSED}`;

const allUnique = (items: { id: string }[]) => new Set(items.map((item) => item.id)).size === items.length;

export const storedSchema = z
  .strictObject({
    schemaVersion: z.literal(SCHEMA_VERSION),
    opportunities: z.array(opportunitySchema),
    evidence: z.array(savedEvidenceSchema),
  })
  .refine((store) => allUnique(store.opportunities) && allUnique(store.evidence), 'Record ids must be unique.')
  .refine((store) => {
    const known = new Set(store.opportunities.map((item) => item.id));
    return store.evidence.every((item) => item.opportunityIds.every((id) => known.has(id)));
  }, 'Evidence must link to opportunities that exist.');

/** Version 1 had evidence only. Every record is kept exactly and starts as Unfiled. */
const versionOneSchema = z.strictObject({ schemaVersion: z.literal(1), evidence: z.array(evidenceSchema) });

const damagedSchema = z.object({
  schemaVersion: z.union([z.literal(1), z.literal(SCHEMA_VERSION)]),
  opportunities: z.array(z.unknown()).default([]),
  evidence: z.array(z.unknown()),
});

/** Reads any supported version. Never writes, so a page and the background can both use it. */
export function readStore(raw: unknown): Library {
  if (raw === undefined) return { opportunities: [], evidence: [], problem: null };

  const current = storedSchema.safeParse(raw);
  if (current.success) return { opportunities: current.data.opportunities, evidence: current.data.evidence, problem: null };

  const first = versionOneSchema.safeParse(raw);
  if (first.success && allUnique(first.data.evidence)) {
    return { opportunities: [], evidence: first.data.evidence.map((item) => ({ ...item, opportunityIds: [] })), problem: null };
  }

  const damaged = damagedSchema.safeParse(raw);
  if (!damaged.success) return { opportunities: [], evidence: [], problem: UNREADABLE_STORE };
  return salvage(damaged.data);
}

/** Shows what is still readable, so one bad record does not hide the rest. */
function salvage(raw: z.infer<typeof damagedSchema>): Library {
  const opportunities = new Map<string, Opportunity>();
  for (const item of raw.opportunities) {
    const parsed = opportunitySchema.safeParse(item);
    if (parsed.success && !opportunities.has(parsed.data.id)) opportunities.set(parsed.data.id, parsed.data);
  }
  const evidence = new Map<string, SavedEvidence>();
  for (const item of raw.evidence) {
    const saved = savedEvidenceSchema.safeParse(item);
    const captured = saved.success ? saved : evidenceSchema.strip().safeParse(item);
    if (!captured.success || evidence.has(captured.data.id)) continue;
    const links = saved.success ? saved.data.opportunityIds.filter((id) => opportunities.has(id)) : [];
    evidence.set(captured.data.id, { ...captured.data, opportunityIds: links });
  }
  const unreadable = raw.opportunities.length + raw.evidence.length - opportunities.size - evidence.size;
  const what =
    unreadable === 0
      ? 'Some links between captures and opportunities could not be read.'
      : `${unreadable} saved ${unreadable === 1 ? 'item' : 'items'} could not be read.`;
  return { opportunities: [...opportunities.values()], evidence: [...evidence.values()], problem: `${what} ${PAUSED}` };
}
