import { hasCredentials, isHttps, siteOf } from '@/lib/url';

/** Opens a stored HTTPS address in a new tab. Other addresses are never made clickable. */
export function SourceLink({ url, children }: { url: string; children: string }) {
  if (hasCredentials(url)) {
    return <span className="note">Link turned off: this address contains sign-in details, hidden here.</span>;
  }
  if (!isHttps(url)) return null;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer">
      {children}
      <span className="visually-hidden"> on {siteOf(url)}, in a new tab</span>
    </a>
  );
}
