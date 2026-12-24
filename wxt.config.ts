import { defineConfig } from 'wxt';

// See https://wxt.dev/api/reference/wxt/interfaces/inlineconfig.html
export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  // Drops Vite's preload helper, which would add a fetch() call to the bundle.
  vite: () => ({ build: { modulePreload: { polyfill: false } } }),
  manifest: ({ mode }) => ({
    name: 'ApplyProof',
    description: 'Save selected admissions requirements with their source.',
    permissions: ['activeTab', 'scripting', 'storage', 'sidePanel'],
    action: { default_title: 'Capture selected text with ApplyProof' },
    minimum_chrome_version: '116',
    // Blocks all network requests from extension pages in production builds.
    ...(mode === 'production' && {
      content_security_policy: {
        extension_pages: "script-src 'self'; object-src 'self'; connect-src 'none'; img-src 'self'; form-action 'none'",
      },
    }),
  }),
});
