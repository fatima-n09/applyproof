import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const network = 'ApplyProof makes no network requests.';

export default tseslint.config(
  { ignores: ['.output/**', '.wxt/**', 'node_modules/**'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      'no-undef': 'off', // TypeScript checks this.
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      'no-restricted-globals': [
        'error',
        { name: 'fetch', message: network },
        { name: 'XMLHttpRequest', message: network },
        { name: 'WebSocket', message: network },
      ],
      'no-restricted-syntax': [
        'error',
        { selector: "JSXAttribute[name.name='dangerouslySetInnerHTML']", message: 'Never render captured text as HTML.' },
        { selector: 'MemberExpression[property.name=/^(innerHTML|outerHTML|insertAdjacentHTML)$/]', message: 'Never render raw HTML.' },
      ],
    },
  },
  {
    // Tests build fixed DOM fixtures; no captured content is involved.
    files: ['tests/**'],
    rules: { 'no-restricted-syntax': 'off' },
  },
);
