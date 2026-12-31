# Roadmap

What comes next is written once, in [`src/content/roadmap.ts`](../src/content/roadmap.ts), and shown to visitors at `/roadmap`. This file holds the rules for choosing, and the history.

## How an idea gets in

1. **It is in demand.** Visitors suggest ideas on GitHub and vote with a thumbs up. The Roadmap page links to that list, most wanted first. If the owner sets up another board, such as GitHub Discussions, its address goes into `votingUrl` in [`src/content/site.ts`](../src/content/site.ts).
2. **It can be done in the browser.** A job that needs a visitor's file on a server is not for BitKit.
3. **It cannot be a mode of a tool we have.** Look first for a tool that already opens the same file or answers the same question. A new screen is right only when the input or the result is a different kind of thing. The release of 1 December 2026 added 43 tools and did not always follow this rule, so some of them are now being folded together. When that happens, add the old address to `src/catalog/moved.ts`.
4. **It is finished when it ships.** Both languages, a phone screen, a keyboard, an error message for a wrong file, and tests.

When something is built, move it from `roadmap.ts` to [`changes.ts`](../src/content/changes.ts), which feeds the What's new page.

## Not planned

- Accounts, ads, trackers, or cloud sync.
- Finding out or breaking passwords. PDF password removes a password only when you type it.
- Removing SynthID, Content Credentials, or other marks of origin, or helping pictures pass AI detectors.
- Watching the clipboard in the background. The browser extension sends only what you choose from its menu.
- Matching Word or PowerPoint to the pixel. Word to image renders a close layout through docx-preview and says plainly where it can differ: substituted fonts, and page breaks in files that Word did not save. An exact match needs Word's own layout engine.

## History

Dates and lists of tools are on the What's new page. In short:

- **August 2026.** Foundation: the app shell, the tool list, offline use, notes, picture compression, and Markdown to PDF. Then the everyday tools: PDF merge and split, form fill, QR codes, JSON, regex, and unit conversion.
- **September 2026.** Documents: Office to PDF, PDF to Word and text, page marks, and ZIP files, all on one shared document model (`src/lib/docBlocks.ts`). Then a new design with five themes, a sidebar, and a command palette.
- **November 2026.** Modes on existing tools, screenshot markup, PDF compare, and the games.
- **December 2026.** 43 tools for developers, pictures, and sound, followed by a long round of repairs.
