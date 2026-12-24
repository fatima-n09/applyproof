import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { EvidenceCard } from '../entrypoints/sidepanel/EvidenceCard';

it('renders captured content as text, not HTML or links', () => {
  const html = renderToStaticMarkup(
    <EvidenceCard
      evidence={{
        id: '00000000-0000-4000-8000-000000000001',
        text: '<img src=x onerror=alert(1)>',
        title: '<script>x</script>',
        url: 'https://example.edu/?a=<b>',
        capturedAt: '2026-12-24T10:00:00.000Z',
      }}
    >
      {null}
    </EvidenceCard>,
  );
  expect(html).not.toMatch(/<img|<script|<a /);
  expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
});
