<div align="center">
  <img src="public/favicon.svg" width="72" height="72" alt="">
  <h1>BitKit</h1>
  <p><strong>Everyday tools and games that run in your browser.</strong></p>
  <p>Your files are never uploaded. No account, no ads, no trackers.</p>
</div>

---

Turning photos into a PDF, shrinking a picture for a form, or reading what is inside a token
usually means uploading your file to somebody else's server. BitKit does the work in the browser
tab instead, with what browsers can already do. After the first visit most of it works offline.

## Tools

<!-- tools:start (npm run readme writes this part) -->

192 tools and 65 games.

| Group | Tools |
| --- | --- |
| **Document** (28) | Markdown to PDF; PDF editor; PDF compare; PDF merge & split; Images to PDF; PDF to images; OCR; PDF forms; Office to PDF; Word to image; PDF to Word & text; Writing paper; Watermark & page numbers; Compress PDF; Scan look, booklet & comic tools; PDF password; Ask for a signature; PDF page tools; Text to PDF; PDF viewer; PDF inspector; Flatten PDF; Grayscale or invert PDF; Sanitize PDF; PDF bookmarks; Repair PDF; PDF/A checker and converter; Digital signature for PDF |
| **Image** (26) | Clipboard download; Resize & compress; Photo editor; Image converter; Rotate & flip; Image collage; Screenshot markup; Image metadata; Strip metadata; Image compare; Passport sheet; Remove background; SVG convert; Split image; Meme generator; ASCII from image; Image lab; Image effects; Picture edits; Photo filters; Remove white or green background; GIF maker; GIF editor; Screenshot mockup; Favicon and app icons; Sprite sheet and contact sheet |
| **Calculators** (19) | Time, percent & GST; Calculator; Graphing calculator; Unit converter; Finance calculators; Income tax calculator (India); Mortgage calculator; FD, RD, PPF and EPF calculator; Retirement and NPS calculator; Random picker; Number to words; Health calculators; Period calculator; Trip cost; Exchange rate; GPA calculator; Aspect ratio calculator; Fractions, primes & statistics; Tips, prices & DIY calculators |
| **Business & QR codes** (9) | Links & cards; QR code; Barcode generator; Marketing maths; Salary & rates; Invoice; Resume, card & agreement templates; Letter templates; Business documents |
| **Date & time** (9) | Meeting planner; Age & date difference; Deadline calculator; Timers; Live clock; Life in weeks; Habit tracker; Calendar; Date maths |
| **Files & security** (9) | Password generator; Authenticator; Checksum; Hex view; Key pairs; Encrypt file; ZIP archive; Batch rename; File check |
| **Writing & notes** (18) | Markdown table; Case converter; Fancy text generator; Emoji search; Text to speech; Dictation; Readability; Typing; Box drawing; Code typing; Citations; Clean & extract text; Lorem ipsum generator; Markdown utilities; Word & character counter; Local notes; To-do list; Kanban board |
| **Media** (13) | Video & audio trim; Subtitle editor (SRT & VTT); Transcribe audio & video; Screen & camera recorder; Noise generator; Metronome & tone generator; Audio editor; Audio converter; Audio joiner; Spectrogram; Video frames; Video transform; Vocal remover |
| **Data** (6) | Data table; Chart maker; Sheet split; Compare & de-duplicate lists; CSV profiler; CSV utilities |
| **Design** (18) | Gradient builder; CSS studio; Tailwind theme builder; Contrast checker; Colour picker; Diagram; Colour vision; Palette generator; Font pairs; Wave and shape maker; Cross-stitch, bead & pixel patterns; CMYK & RGB converter; Image palette; Placeholders & textures; SVG optimizer; Font preview; Layout maths; Sample website |
| **Social** (5) | Fake chat and post maker; Tier list; Social image maker; Social resizer; Post formatter |
| **Developer** (25) | JSON formatter; JSON query; Text diff; Base64, JWT & hashes; Regex tester; JSON · YAML · TOML; Cron builder; Binary, hex & decimal converter; JSON tree; Sample data; HAR file viewer & cleaner; DES and RIPEMD; SEO tags; Ciphers, Base32 & small checks; Convert curl to code; JSON utilities; SQL from data; Mock data; IP & subnet; Code to image; Git helpers; Dev reference; Code playground; Code formatter; Open Graph & terms |
| **Test & explore** (7) | Mouse sensitivity; Sorting visualizer; Sound meter; Device check; Sensors; Simulations; Physics desk |
| **Games** (65) | Reflex tests; Party sheets; Chess clock; Party games; Snake; Falling Blocks; Paddle Duel; Brick Breaker; Minesweeper; 2048; Matching Pairs; Tic-tac-toe; Space Rocks; Sea Battle; Light Trails; Checkers; Echo Pads; Sky Flap; Gomoku; Road Hopper; Alien Rows; Switch Off; Catch; Moon Landing; Mole Bop; Four in a Row; Solitaire; 15 Puzzle; Blackjack; Hurdles; Stack; Tower of Hanoi; Code Breaker; Reversi; Hangman; Crate Push; Yacht Dice; Five Letters; Dots and Boxes; Higher or Lower; Sudoku; City Defence; Maze; Peg Solitaire; Pollen Run; Moonlight Dash; Jungle Raid; Bike Rally; Tank Defence; Bomb Maze; Street Brawl; Sea Squadron; Barrel Climb; Pinball; Boxing Ring; Hill Haul; Sky Bounce; Short Fuse; Blob Arena; Worm Arena; Hungry Hole; Turf Loop; Skill Tests; Quick Clues; Game Statistics |

<!-- tools:end -->

What changed and when is on the app's What's new page, written from
[`src/content/changes.ts`](src/content/changes.ts). What comes next is in the
[roadmap](docs/ROADMAP.md).

## Finding your way

- Drop any file on the home page to see the tools that can open it.
- Press <kbd>⌘K</kbd> (<kbd>Ctrl</kbd> <kbd>K</kbd>, or <kbd>/</kbd>) for the command palette. It runs
  actions too, such as "compress an image to 450 KB".
- Press <kbd>?</kbd> for every shortcut and <kbd>[</kbd> to hide the sidebar.
- Most tools open with a chord. The busiest have a single letter, such as <kbd>G</kbd> <kbd>R</kbd> for
  Resize & compress. Most have one with a digit too, such as <kbd>G</kbd> <kbd>4</kbd> <kbd>D</kbd> for
  Data table.

## Beyond the tools

- **Five themes.** Light, Dark, Paper (warm, low in blue), Midnight (true black), and Contrast.
  _Match system_ follows your device and lets you pick the pair it switches between. Text size,
  density, and a reduced-motion setting are in _Data & settings_.
- **Your data is yours to move.** _Data & settings_ saves notes, pins, settings, and pipelines to one
  file, and restores it by merging or replacing. A browser may clear what a site has stored, so the
  app also offers to ask for storage that stays.
- **Undo.** Deleting a note, clearing a table, restoring a backup, and similar steps in a dozen places
  can be taken back for 12 seconds, from the message or with <kbd>Ctrl</kbd>+<kbd>Z</kbd>. It is not in
  every tool.
- **Send to.** A result can go straight into another tool that accepts it.
- **Pipelines.** Save the steps you repeat with their settings and run them on your files in one go, or
  walk through the ones that need your hand.
- **Whole folders.** In Chrome and Edge on a computer, _Resize & compress_ and _Batch rename_ can work
  on a folder in place. Elsewhere, pick several files at once.
- **Offline and updates.** The app says when you are offline and when a new version is ready.
- **English and Hindi.** Menus, tool names, descriptions, and help are in both languages, and so are the
  controls of many tools. Some tools still have English controls.
- **A browser extension.** Right-click some text, a picture, a link, or a PDF to open it in BitKit, make a
  QR code of a page, or type `bitkit` in the address bar to find a tool. It can read a page only when you
  choose something from its menu. It is not in the stores yet: load `extension/` unpacked. `npm run
  extension -- <folder>` makes the store files.
- **Calculators for other sites.** Ten calculators can be shown inside another website. The app's `/embed`
  page makes the code to paste. Only those addresses may be framed.
- **A command line tool.** `npm run cli` builds `bitkit`, which does the JSON, CSV, encoding, hash, and PDF
  jobs in a terminal. See [cli/README.md](cli/README.md). It is not in the npm registry yet.
- **One broken tool cannot blank the app.** Each tool has its own boundary. If it stops, the menus keep
  working and you can report it.

## Privacy

- There is no server for your files. They are read and changed in the tab, with Canvas, WebCodecs,
  WebCrypto, Web Workers, and WebAssembly.
- A few tools do connect to another company. Remove background, the natural voice, and
  transcription download a model after you allow it. Your file or text is not sent.
- The browser's own speech features can send sound or text to the browser's maker or to the provider
  of a voice. Code and HTML that you run or preview can load whatever they name.
- Links between tools carry a choice of mode at most, never your file or text.
- Every outside connection, with its host and what it receives, is on the app's privacy page and in
  [docs/PRIVACY_AND_LIMITATIONS.md](docs/PRIVACY_AND_LIMITATIONS.md#outside-connections).
  [One test](src/test/outsideConnections.test.ts) fails if the code names a host that the page does not
  list, and [another](src/test/privacy.test.ts) fails if a shared processing file starts to use the
  network without being on a short list.
- Found a security hole? [SECURITY.md](SECURITY.md) says how to report it. The published site says the same at
  `/.well-known/security.txt`.

## Develop

You need Node 22 or newer.

```bash
npm install
npm run dev
```

```bash
npm test             # unit tests
npm run test:e2e     # Playwright: every page, keyboard flows, and accessibility
npm run typecheck    # TypeScript
npm run lint         # ESLint
npm run format:check # Prettier
npm run build        # refreshes the generated files, checks types, then builds
npm run cli          # the command line tool, in cli/dist
npm run stores       # texts and pictures for the app stores, in stores/out
```

CI runs all of these, a size budget for the first download, and a check that the generated files are
current.

`npm run assets` rebuilds the icons, the link preview card, the sitemap, the licences page, and the
table of tools above. Run it after adding a tool or a package, and commit what it changes.

Facts that only the owner knows, such as who runs the site and a contact address, are empty fields in
[`src/content/site.ts`](src/content/site.ts). The About and Terms pages show them once they are filled in.

## Deploy

The output in `dist/` is static. The build writes one HTML file for every address
(`/json` is `json.html`), each with its own title, description and canonical link, and
the app takes over once it loads. Both configs are already committed.

### Cloudflare Workers

`wrangler.jsonc` describes a static-assets Worker: it builds the site, uploads
`dist/`, and answers an unknown path with `404.html` and a 404 status.
Caching and security headers come from `public/_headers`.

Connect the repo under **Workers & Pages → Create → Import a repository**. The
defaults are right: leave the build command empty and keep the deploy command
`npx wrangler deploy` — wrangler runs `npm run build` itself before uploading.
The site is served from `bitkit.<account>.workers.dev`.

That is not the `bitkit.pages.dev` that ships in [`scripts/site.mjs`](scripts/site.mjs). Before the
first deploy, put your real address there (or in a `SITE_URL` build variable). Search engines and link
previews are told that address, so a wrong one hides the whole site from search.

To deploy from your machine instead:

```bash
npx wrangler login && npm run deploy
```

Once that address is your own live site, you can also set the build variable `KEEP_OLD_FILES=1`. Each build
then copies the files of the last week's versions from it, so a tab that was open during a release keeps
working without a reload. Leave it off until then: it trusts whatever that address serves.

The build writes `_redirects` from [`src/catalog/moved.ts`](src/catalog/moved.ts), so
old addresses answer with a 301. Do not add the usual `/* /index.html 200` rule:
Workers Assets rejects it as an infinite loop, and every address has its own file.

**Cloudflare Pages** also works if you want a `pages.dev` address: connect the
repo under **Create → Pages → Connect to Git** with build command
`npm run build` and output directory `dist`. Pages ignores `wrangler.jsonc`
(it has no `pages_build_output_dir`) and finds `404.html` and `_redirects` on its own.

### Vercel

Import the repo — `vercel.json` already sets the framework, clean URLs, and
headers. No dashboard configuration needed.

### Docker

For a copy of your own, on your own computer or server:

```bash
docker build -t bitkit .
docker run -d --restart unless-stopped -p 8080:8080 --name bitkit bitkit
```

Then open <http://localhost:8080>. The image is a small Apache web server with the built files. It runs
without root rights, keeps no record of visits, and needs no volume, because notes and settings stay
in each visitor's browser. The headers and the old addresses come from the same files as on the public
site (`docker/apache-config.mjs`).

Browsers allow the camera, the microphone, the clipboard, and offline use only on `localhost` or over
HTTPS. To use BitKit from other devices, put it behind a proxy with a certificate, and build it with its
own address: `docker build --build-arg SITE_URL=https://tools.example.com -t bitkit .`

[`.github/workflows/docker.yml`](.github/workflows/docker.yml) builds the image for Intel and ARM, checks
that it answers properly, and publishes it to the GitHub registry when a version tag such as `v1.0.0` is
pushed, or when you start it from the Actions tab.

### Anywhere else

Serve `dist/` so that `/json` answers with `json.html`, and unknown paths with `404.html`.

Canonical links, link previews and the sitemap all use one address, set in
[`scripts/site.mjs`](scripts/site.mjs). Change it there, or for one build with:

```bash
SITE_URL=https://your-domain.com npm run build
```

## Architecture

- **Vite, React 19, and TypeScript**, with React Router and icons from Lucide.
- Every tool is an entry in [`src/catalog`](src/catalog), which sets its title, icon, group, search
  words, shortcut, and the files it accepts. It loads only when opened.
- Logic lives in `src/lib/` and screens in `src/tools/`, so the logic can be tested without a page.
- Large engines, such as Mermaid and Tesseract, load on first use and are then kept for offline use.
- See [docs/FRONTEND_ARCHITECTURE.md](docs/FRONTEND_ARCHITECTURE.md) for the structure,
  [docs/HELPERS.md](docs/HELPERS.md) for the shared parts, and
  [docs/PRODUCT_SPEC.md](docs/PRODUCT_SPEC.md) for who it is for and how we choose.
- [docs/STORES.md](docs/STORES.md) has the steps for Google Play and the Microsoft Store.

## Licence

MIT, see [LICENSE](LICENSE). The licences of the packages and data it is built on are on the app's
Licences page and in [`public/licences.txt`](public/licences.txt).
