import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EvidenceCard } from '../components/EvidenceCard';

it('renders captured content as text, not HTML', () => {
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
  expect(html).not.toMatch(/<img|<script/);
  expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
});

describe('source links', () => {
  const render = (url: string) =>
    renderToStaticMarkup(
      <EvidenceCard
        evidence={{ id: '00000000-0000-4000-8000-000000000001', text: 'x', title: 'T', url, capturedAt: '2026-12-24T10:00:00.000Z' }}
      >
        {null}
      </EvidenceCard>,
    );

  it('opens the exact address without a link back', () => {
    const html = render('https://example.edu/a?course=1#fees');
    expect(html).toContain('<a href="https://example.edu/a?course=1#fees" target="_blank" rel="noopener noreferrer">');
    expect(html).not.toMatch(/official/i);
  });

  it('turns off links that contain sign-in details, and does not show them', () => {
    const html = render('https://ana:hunter2@example.edu/a');
    expect(html).not.toMatch(/<a |hunter2|ana:/);
    expect(html).toContain('Link turned off');
  });
});
