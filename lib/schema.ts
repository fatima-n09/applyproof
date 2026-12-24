import { z } from 'zod';

// Extension pages forbid eval; stop Zod from probing for it.
z.config({ jitless: true });

export const MAX_TEXT_LENGTH = 5000;
export const MAX_TITLE_LENGTH = 500;
export const SCHEMA_VERSION = 1;

const isHttps = (value: string): boolean => URL.canParse(value) && new URL(value).protocol === 'https:';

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

export const storedSchema = z.strictObject({
  schemaVersion: z.literal(SCHEMA_VERSION),
  evidence: z.array(evidenceSchema),
});

export const messageSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('save'), tabId: z.int().nonnegative(), evidenceId: z.uuid() }),
  z.strictObject({ type: z.literal('discard'), tabId: z.int().nonnegative(), evidenceId: z.uuid().optional() }),
  z.strictObject({ type: z.literal('delete'), evidenceId: z.uuid() }),
]);

export type Message = z.infer<typeof messageSchema>;

export type Reply = { ok: true } | { ok: false; error: string };
