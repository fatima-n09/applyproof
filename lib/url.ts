export const isHttps = (value: string): boolean => URL.canParse(value) && new URL(value).protocol === 'https:';

/** True for addresses such as https://name:password@example.edu. */
export function hasCredentials(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const { username, password } = new URL(value);
  return username !== '' || password !== '';
}

/** The address as shown on screen. Sign-in details are left out; the stored value is untouched. */
export function displayUrl(value: string): string {
  if (!hasCredentials(value)) return value;
  const url = new URL(value);
  url.username = '';
  url.password = '';
  return url.href;
}

/** The site, in the ASCII form that exposes look-alike characters. */
export const siteOf = (value: string): string => (URL.canParse(value) ? new URL(value).host : '');

const sensitiveName =
  /(^|_)(token|auth|authorization|session|sessionid|jsessionid|phpsessid|sid|secret|password|passwd|pwd|signature|sig|jwt|ticket|otp|apikey|api_key)(_|$)/;

/**
 * The first query or fragment parameter whose name suggests private access, or null.
 * A hint only: it cannot recognize every private address.
 */
export function sensitiveParameter(value: string): string | null {
  if (!URL.canParse(value)) return null;
  const { search, hash } = new URL(value);
  const fragment = hash.slice(hash.includes('?') ? hash.indexOf('?') + 1 : 1);
  for (const [name] of [...new URLSearchParams(search), ...new URLSearchParams(fragment)]) {
    const words = name.replace(/([a-z])([A-Z])/g, '$1_$2').replace(/[^A-Za-z0-9]+/g, '_').toLowerCase();
    if (sensitiveName.test(words)) return name.slice(0, 40);
  }
  return null;
}
