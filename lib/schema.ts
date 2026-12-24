import { z } from 'zod';
import { hasCredentials, isHttps } from './url';

// Extension pages forbid eval; stop Zod from probing for it.
z.config({ jitless: true });

export const MAX_TEXT_LENGTH = 5000;
export const MAX_TITLE_LENGTH = 500;
export const MAX_NAME_LENGTH = 120;
export const MAX_NOTES_LENGTH = 2000;
export const MAX_LINK_LENGTH = 2048;
export const SCHEMA_VERSION = 2;

/** What was captured from a page. These fields never change after capture. */
export const evidenceSchema = z.strictObject({
  id: z.uuid(),
  text: z
    .string()
    .max(MAX_TEXT_LENGTH, `The selection is longer than ${MAX_TEXT_LENGTH} characters. Select less text.`)
    .refine((text) => text.trim().length > 0, 'No text is selected. Select text on the page, then click the ApplyProof icon.'),
  url: z.string().refine(isHttps, 'Only HTTPS pages can be captured.'),
  title: z.string().min(1).max(MAX_TITLE_LENGTH),
  capturedAt: z.iso.datetime(),
});

export type Evidence = z.infer<typeof evidenceSchema>;

const opportunityIdsSchema = z
  .array(z.uuid())
  .refine((ids) => new Set(ids).size === ids.length, 'An opportunity can be linked only once.');

/** Saved evidence, plus the opportunities it is filed under. None means Unfiled. */
export const savedEvidenceSchema = z.strictObject({ ...evidenceSchema.shape, opportunityIds: opportunityIdsSchema });

export type SavedEvidence = z.infer<typeof savedEvidenceSchema>;

export const KINDS = ['university', 'scholarship'] as const;

/** What the user types. An empty string means the field is not set. */
export const opportunityFieldsSchema = z.strictObject({
  name: z.string().trim().min(1, 'Enter a name.').max(MAX_NAME_LENGTH, `Use at most ${MAX_NAME_LENGTH} characters.`),
  kind: z.enum(KINDS),
  organization: z.string().trim().max(MAX_NAME_LENGTH, `Use at most ${MAX_NAME_LENGTH} characters.`),
  url: z
    .string()
    .trim()
    .max(MAX_LINK_LENGTH, `Use at most ${MAX_LINK_LENGTH} characters.`)
    .refine((url) => url === '' || isHttps(url), 'Enter a full address that starts with https://')
    .refine((url) => !hasCredentials(url), 'Remove the user name and password from this address.'),
  deadline: z.string().refine((date) => date === '' || z.iso.date().safeParse(date).success, 'Enter a real date.'),
  notes: z.string().trim().max(MAX_NOTES_LENGTH, `Use at most ${MAX_NOTES_LENGTH} characters.`),
});

export type OpportunityFields = z.infer<typeof opportunityFieldsSchema>;

export const opportunitySchema = z.strictObject({
  ...opportunityFieldsSchema.shape,
  id: z.uuid(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

export type Opportunity = z.infer<typeof opportunitySchema>;

export const pageSelectionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('editable') }),
  z.strictObject({ kind: z.literal('selection'), text: z.string(), url: z.string(), title: z.string() }),
]);

export type PageSelection = z.infer<typeof pageSelectionSchema>;

export const draftSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('preview'), evidence: evidenceSchema }),
  z.strictObject({ kind: z.literal('error'), message: z.string() }),
]);

export type Draft = z.infer<typeof draftSchema>;

const evidenceIdsSchema = z.array(z.uuid()).min(1);

/** Messages name captured evidence by id. None of them can supply or change its text or source. */
export const messageSchema = z.discriminatedUnion('type', [
  z.strictObject({
    type: z.literal('save'),
    tabId: z.int().nonnegative(),
    evidenceId: z.uuid(),
    opportunityIds: opportunityIdsSchema,
  }),
  z.strictObject({ type: z.literal('discard'), tabId: z.int().nonnegative(), evidenceId: z.uuid().optional() }),
  z.strictObject({ type: z.literal('delete'), evidenceId: z.uuid() }),
  z.strictObject({ type: z.literal('link'), evidenceIds: evidenceIdsSchema, opportunityId: z.uuid() }),
  z.strictObject({ type: z.literal('unlink'), evidenceIds: evidenceIdsSchema, opportunityId: z.uuid() }),
  z.strictObject({ type: z.literal('createOpportunity'), fields: opportunityFieldsSchema }),
  z.strictObject({
    type: z.literal('updateOpportunity'),
    opportunityId: z.uuid(),
    expectedUpdatedAt: z.iso.datetime(),
    fields: opportunityFieldsSchema,
  }),
  z.strictObject({ type: z.literal('deleteOpportunity'), opportunityId: z.uuid() }),
]);

export type Message = z.infer<typeof messageSchema>;

export type Reply = { ok: true; id?: string } | { ok: false; error: string };
