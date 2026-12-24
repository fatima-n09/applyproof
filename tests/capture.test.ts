import { describe, expect, it } from 'vitest';
import { CREDENTIALS_MESSAGE, EDITABLE_MESSAGE, toDraft, UNREADABLE_MESSAGE } from '../lib/capture';

const id = '00000000-0000-4000-8000-000000000001';
const now = new Date('2026-12-24T10:00:00.000Z');
const page = (over: Record<string, unknown> = {}) => ({
  kind: 'selection',
  text: 'Applicants need an offer.',
  url: 'https://example.edu/awards',
  title: 'Awards',
  ...over,
});

describe('toDraft', () => {
  it('keeps text, URL, title and timestamp exactly', () => {
    const text = '  Line one\n<b>not markup</b>  ';
    expect(toDraft(page({ text }), id, now)).toEqual({
      kind: 'preview',
      evidence: { id, text, url: 'https://example.edu/awards', title: 'Awards', capturedAt: now.toISOString() },
    });
  });

  it('accepts 5000 characters and rejects 5001', () => {
    expect(toDraft(page({ text: 'a'.repeat(5000) }), id, now).kind).toBe('preview');
    expect(toDraft(page({ text: 'a'.repeat(5001) }), id, now)).toMatchObject({
      kind: 'error',
      message: expect.stringContaining('5000'),
    });
  });

  it.each(['', '   \n\t'])('rejects empty selection %j', (text) => {
    expect(toDraft(page({ text }), id, now).kind).toBe('error');
  });

  it.each(['http://example.edu', 'file:///c:/a.html', 'data:text/plain,x', 'chrome://extensions', 'nonsense'])(
    'rejects non-HTTPS URL %s',
    (url) => {
      expect(toDraft(page({ url }), id, now)).toMatchObject({ kind: 'error', message: 'Only HTTPS pages can be captured.' });
    },
  );

  it('refuses editable selections and unexpected results', () => {
    expect(toDraft({ kind: 'editable' }, id, now)).toEqual({ kind: 'error', message: EDITABLE_MESSAGE });
    expect(toDraft(undefined, id, now)).toEqual({ kind: 'error', message: UNREADABLE_MESSAGE });
  });

  it('refuses an address with sign-in details instead of changing it', () => {
    const url = 'https://ana:hunter2@example.edu/awards';
    expect(toDraft(page({ url }), id, now)).toEqual({ kind: 'error', message: CREDENTIALS_MESSAGE });
  });

  it('names an untitled page', () => {
    expect(toDraft(page({ title: ' ' }), id, now)).toMatchObject({ evidence: { title: 'Untitled page' } });
  });
});
