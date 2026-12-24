# ApplyProof

**Turn scattered admissions requirements into a source-linked application checklist.**

> **Early development.** You can capture, preview, save, view and delete evidence. Opportunities and requirement statuses are planned.

## Why

A scholarship lists its deadline on one page, its eligibility conditions on another and its required documents on a third. Before applying, you have to cross-check them all and remember where each rule came from.

ApplyProof is being built to keep each requirement next to the official text you took it from.

## What it will do

| Feature | Status |
| --- | --- |
| Extension scaffold that builds for Chrome | Completed |
| Capture selected plain text from an HTTPS page | Completed |
| Preview and confirm before saving | Completed |
| Keep page title, source URL and timestamp | Completed |
| Save evidence locally | Completed |
| Group evidence by opportunity | Planned |
| Set requirement status yourself | Planned |
| View and delete records | Completed |

## Planned workflow

1. **Capture:** select text on an admissions page and click the ApplyProof toolbar icon.
2. **Confirm:** check the preview in the side panel, then save or discard it.
3. **Organize:** group the evidence under a scholarship or program.
4. **Check requirements:** mark each one Met, Missing, Conditional or Unverified. It starts as Unverified.

## Quick start

This builds the current development version. It has no releases yet.

You need Node.js 22.13 or later (22.x), 24.x, or 26 or later, plus npm and Chrome.

```bash
git clone https://github.com/fatima-n09/applyproof.git
cd applyproof
npm install
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, select **Load unpacked** and choose `.output/chrome-mv3`.

## Stack

WXT, React, TypeScript, Chrome Manifest V3.

## Privacy and limitations

The MVP is designed to:

- Read a page only when you ask, and save only when you confirm.
- Store records in your browser, with no account, backend, AI API or analytics.
- Never submit applications or ask for passports, transcripts or credentials.

Keep in mind:

- **Saved evidence is not a guarantee of eligibility.** The institution decides.
- Pages change, and a saved capture does not update.
- ApplyProof cannot confirm that a page is official.
- Local records are not encrypted and are lost if you remove the extension.

## Roadmap

1. Capture, validation and preview
2. Local storage, viewing and deletion
3. Opportunities and requirement statuses

## Contributing

Open an [issue](https://github.com/fatima-n09/applyproof/issues) first. Then fork, make one focused change on a branch, run `npm run compile`, `npm run lint`, `npm test` and `npm run test:e2e`, and open a pull request. The last one builds the extension and tests it in Playwright's own Chromium; run `npx playwright install chromium` once first. Never include real applicant data.

Report security problems as described in [SECURITY.md](SECURITY.md).

No license has been chosen yet, so no general permission to reuse or redistribute the code is granted.
