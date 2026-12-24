import { describe, expect, it } from 'vitest';
import { displayUrl, hasCredentials, sensitiveParameter, siteOf } from '../lib/url';

describe('addresses', () => {
  it('detects sign-in details and hides them on screen', () => {
    const url = 'https://ana:hunter2@example.edu/a?x=1#y';
    expect(hasCredentials(url)).toBe(true);
    expect(displayUrl(url)).toBe('https://example.edu/a?x=1#y');
    expect(hasCredentials('https://token@example.edu/')).toBe(true);
    expect(hasCredentials('https://example.edu/@ana')).toBe(false);
  });

  it('shows other addresses exactly as stored', () => {
    const url = 'https://EXAMPLE.edu/a?b=%20';
    expect(displayUrl(url)).toBe(url);
  });

  it('exposes look-alike site names', () => {
    expect(siteOf('https://ex\u0430mple.edu/')).toMatch(/^xn--/);
  });

  it.each([
    ['https://a.edu/?token=1', 'token'],
    ['https://a.edu/?page=2&sessionId=1', 'sessionId'],
    ['https://a.edu/?X-Amz-Signature=1', 'X-Amz-Signature'],
    ['https://a.edu/#access_token=1&x=2', 'access_token'],
    ['https://a.edu/#/reset?api_key=1', 'api_key'],
    ['https://a.edu/?course=token&code=MSC1#fees', null],
    ['https://a.edu/?author=lee&passage=3', null],
    ['not an address', null],
  ])('%s suggests private access: %s', (url, expected) => {
    expect(sensitiveParameter(url)).toBe(expected);
  });
});
