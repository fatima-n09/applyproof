import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

// CI installs the minimum, so these keep the documented, declared and tested versions aligned.
it('declares, documents and tests the same minimum Node version', () => {
  expect(JSON.parse(read('package.json')).engines.node).toBe('^22.13.0 || ^24.0.0 || >=26.0.0');
  expect(read('README.md')).toContain('Node.js 22.13 or later (22.x), 24.x, or 26 or later');
  expect(read('.github/workflows/ci.yml')).toContain('node-version: 22.13.0');
});
