import { evidenceSchema, MAX_TITLE_LENGTH, pageSelectionSchema, type Draft } from './schema';
import { hasCredentials } from './url';

export const EDITABLE_MESSAGE =
  'Text in form fields and editable areas is not captured. Click on the page outside the field, select published text, then click the ApplyProof icon.';
export const UNREADABLE_MESSAGE =
  'This page cannot be read. Browser pages, the Chrome Web Store and PDF viewers are not supported.';

export const CREDENTIALS_MESSAGE =
  'This page address contains a user name or password, so nothing was captured. Open the page without them, then try again.';

/** Turns an untrusted result from the page into a preview or a readable refusal. */
export function toDraft(result: unknown, id: string, now: Date): Draft {
  const page = pageSelectionSchema.safeParse(result);
  if (!page.success) return { kind: 'error', message: UNREADABLE_MESSAGE };
  if (page.data.kind === 'editable') return { kind: 'error', message: EDITABLE_MESSAGE };

  const { text, url, title } = page.data;
  // Refused rather than cleaned up: a capture must match its source exactly.
  if (hasCredentials(url)) return { kind: 'error', message: CREDENTIALS_MESSAGE };
  const evidence = evidenceSchema.safeParse({
    id,
    text,
    url,
    title: title.trim().slice(0, MAX_TITLE_LENGTH) || 'Untitled page',
    capturedAt: now.toISOString(),
  });
  if (!evidence.success) {
    return { kind: 'error', message: evidence.error.issues[0]?.message ?? UNREADABLE_MESSAGE };
  }
  return { kind: 'preview', evidence: evidence.data };
}
