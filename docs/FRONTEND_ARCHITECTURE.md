# Frontend architecture

## Stack

- Vite + React + TypeScript
- Client-side routing (`react-router`)
- IndexedDB via Dexie for notes, preferences, recents, and favorites
- Web Workers for heavy work: images, sound, cutouts, transcription, regular expressions, and code formatting. Image work falls back to the page itself where OffscreenCanvas is missing
- `vite-plugin-pwa` for the offline shell
- Vitest for unit tests, Playwright for browser tests

There is no server and no analytics. The app's own code, styles, and fonts are bundled and served from the same address as the page. Engine code is too: large engines that nothing imports are listed in `src/lib/engineAssets.ts` and copied into the build by `scripts/engine-files.ts`. Only model files come from other hosts (the cutout models, the natural voice, and the transcription models), after the visitor allows it. Each one is pinned to a version and checked by `src/lib/pinnedFile.ts`, and each host is named in `src/lib/outsideConnections.ts`.

## Layout

```
src/
  app/                 # shell: sidebar, top bar, command palette, home, theme, keys
  app/pages/           # pages for reading: about, terms, guides, roadmap, what's new, licences
  catalog/             # the tool list, in a few files; each tool names its category
  components/          # shared UI: ToolLayout, DropZone, Segmented, SortableGrid,
                       #   NumberSlider, ToolIcon, SendTo, PdfPassword, …
  lib/                 # processors, storage, clipboard, download, sanitize — no JSX
  content/             # the words of those pages, and the help under each tool
  prerender/           # the static page every address gets at build time
  registry.ts          # joins the catalog and answers questions about it
  styles/              # tokens → base → layout → components → home → tools → print
  tools/               # one folder per tool (lazy-loaded)
  workers/             # one file per background job
```

### Shared building blocks

- **`ToolLayout`** looks the tool up by route, so a tool passes only its title and lede and gets the breadcrumb, icon, pin, copy-link, and related tools.
- **`useImageList`** owns a list of images with rotated thumbnails, sort, reorder, and object-URL cleanup. Images to PDF, Rotate & flip, the converter, and the collage all use it; **`SortableGrid`** renders it with pointer, keyboard, and position-menu reordering.
- **`usePins`** is one store for pinned tools so the sidebar, home, and tool header always agree. **`usePasteFiles`** is the one window paste listener tools share.
- **`lib/pdfjsRuntime.ts`** is the only place pdf.js is imported; it loads the legacy build, sets the worker once, and supplies the decoder, character map and font files pdf.js reads at run time (`scripts/pdfjs-assets.ts` puts them in the build). Anything that saves a drawn page calls `assertPageDrawn` from `lib/pdfPageCheck.ts` first, because pdf.js leaves a gap where a picture will not decode and reports success.
- **`lib/domRaster.ts`** draws laid-out HTML into page images via SVG `foreignObject` and cuts tall renders into pages on blank rows. Word to image and Markdown to PDF both use it through **`lib/docRender.ts`**; **`lib/docThemes.ts`** holds the document stylesheets.
- Pure maths lives beside the UI it serves and is unit-tested: `pageLayout`, `collage`, `frame`, `image/transform`, `calc`, `unitConvert`, `finance`, `barcode`.

## Tool registry

`src/catalog` is the single list of tools, split over a few files. The `category` field decides where a tool is shown, not the file. `src/registry.ts` joins the files. Each entry declares:

- `id`, `path`, `title`, `blurb`, `category`, `icon`, `keywords`, `shortcut`
- `hi` (Hindi title and blurb), `accepts` (what Send-to can hand it) and `added`
  (the day it arrived; the New label then goes away by itself after 30 days)
- lazy `component` import

The home page, sidebar, command palette, Send-to targets, chords, sitemap, link previews, and the table in the README all read it. Adding a tool means adding an entry to its category file, with its Hindi title and blurb in `hi`, and a `src/tools/<id>` module, then running `npm run assets`. The Hindi for older tools is in `src/lib/hiTools.ts`.

Pages that are not tools are listed in `src/lib/sitePages.ts`, and pages for one exact job, such as `/compress-image-to-50kb`, in `src/lib/jobPages.ts`.

## Data flow

```
App shell + registry
        │
        ▼
  Tool-specific UI
        │
        ▼
Paste / drop / choose a file / text
        │
        ▼
Local processor (worker or main thread)
        │
        ▼
Preview + validation
        │
        ▼
Download / print / copy / optional folder write
```

Preferences, notes, and recents live in IndexedDB on the visitor's device and are never sent anywhere. Text typed into some tools is also kept in the tab's session storage until the tab closes (`src/lib/drafts.ts`).

## Processing

### Images

1. Decode with `createImageBitmap` when available, else `HTMLImageElement`.
2. Draw to canvas (OffscreenCanvas in a worker when supported).
3. Encode via `convertToBlob` / `toBlob` (`image/jpeg`, `image/webp`, `image/png`).
4. For byte targets, binary-search JPEG/WebP quality, then downscale if still over limit.
5. Stage downscales for very large sources to stay under canvas/memory caps.

Shared algorithm lives in `src/lib/image/compress.ts` so tests can run without a worker.

### Markdown

1. Parse with `marked`; task checkboxes become glyphs and headings get ids.
2. Clean with `lib/cleanHtml.ts` (DOMPurify plus lists of what may stay): nothing that runs, no style sheets, nothing that loads from another server. Show the result only in `components/HtmlFrame.tsx` or `PaperPreview.tsx`, a sandboxed frame whose own policy blocks every request.
3. Preview on a to-scale page in the chosen document theme.
4. Export: exact-look PDF (rendered pages), `window.print()` with `@page` rules for selectable text, or the text engine in `lib/pdf.ts`, which draws with pdf-lib.

### Notes

The Dexie database is called `kit-local`, a name kept from an early build so that nobody loses saved notes. Its `notes` table holds `id`, `title`, `body`, `pinned`, `updatedAt`, `createdAt`, and `tags`; `noteVersions` holds earlier versions and `noteTrash` deleted notes for 30 days (`src/lib/noteHistory.ts`, neither is in a backup); its `prefs` table holds settings, favorites, and recents by key. Changes are saved after a short pause, and only the fields changed in that tab are written (`src/lib/noteDrafts.ts`).

## Browser APIs and fallbacks

| Capability | Primary | Fallback |
|---|---|---|
| Paste image | `paste` event + `clipboardData` | `navigator.clipboard.read()` after gesture |
| Save file | `<a download>`, after asking for a name (`lib/download.ts`) | None needed |
| Folder | `showDirectoryPicker` (Chrome and Edge on a computer) | Pick several files at once, or save a ZIP |
| Image encode | OffscreenCanvas worker | Main-thread canvas |
| PDF | Drawn by the tool | Print, then Save as PDF |
| Persistence | IndexedDB | The page keeps working, and Notes says when a note could not be saved |

## Privacy constraints in code

- No `fetch` of user files to remote hosts.
- The service worker caches the app's own files, plus engine and model files that tools such as OCR, cutout, and the natural voice download after the visitor allows it. The rules are in `scripts/pwa-options.ts`.
- Every outside host is listed in `src/lib/outsideConnections.ts`. The privacy page is drawn from that list, and `src/test/outsideConnections.test.ts` fails when the code names a host that is not in it.
- `src/test/privacy.test.ts` fails when code in `src/lib` calls `fetch` or `XMLHttpRequest`, apart from a short list of files that download engines.

## Quality gates

CI runs, in order: typecheck, ESLint (hook rules, type-only imports, no stray `any`), Prettier, unit tests, build, bundle budget, generated-assets freshness, and the Playwright suite — every route mounted, keyboard flows, and an accessibility audit of contrast (all five themes), names, target size, and heading order.

## Lazy loading

Route-level `React.lazy` for each tool. PDF and image worker chunks load on first use of those tools.
