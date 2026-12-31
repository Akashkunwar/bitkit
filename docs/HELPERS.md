# Shared helpers

Pieces any tool can reuse. Add yours here with a short example when you build one.

## Page position (`src/lib/usePageScroll.ts`)

The shell already calls this once, so tools do nothing. A new page starts at the top, Back and Forward return to where
the visitor was, and an address with `#some-id` scrolls to that element once it exists. The spots also survive a reload,
in the tab's session storage.

- Opening another screen: `navigate(path)` or `<Link>`. Do not add your own `window.scrollTo(0, 0)`.
- Rewriting your own address (a mode, a filter): use `useQueryMode`, or pass `{ replace: true }`. A replace on the same
  path leaves the page where it is; a push starts from the top.

## Language menu (`src/components/LanguageSelect.tsx`)

The top bar, the phone menu and Data & settings share it. On its own it carries its own name; inside a `<label>` pass
`labelled` so the visible words are the name.

```tsx
<label className="field">
  <span>{L('Language', 'भाषा (Language)')}</span>
  <LanguageSelect className="text-input" labelled />
</label>
```

The top bar hides its copy at 560px and below, and `.rail-lang` in `layout.css` shows the one in the menu at the same
width. Keep the two rules together.

## Asking before a download (`src/lib/cdnConsent.ts`)

Every engine has a yes of its own, so agreeing to one download never covers another with a different size or host:

```ts
if (!hasEngineConsent('cutout-object')) showNotice() // name the size and the host
grantEngineConsent('cutout-object')
```

A new engine needs its name in `EngineId`, an entry in `src/lib/engines.ts` (Data & settings lists it there, with a way
to take the yes back and delete the files) and its hosts in `src/lib/outsideConnections.ts`, all in the same edit.

## Engines and models (`src/lib/engineAssets.ts`, `src/lib/engineFiles.ts`)

Code always comes from BitKit itself. Files that are too large to bundle are listed in `engineAssets.ts`, and the build
copies them out of `node_modules` into `assets/engines/<name>-<version>/`. To update one, install the new version, then
change the version in the folder name and the sizes in the list. The build and `src/test/engines.test.ts` stop when they
do not match.

Models from another host are listed in `engineFiles.ts` with their size and SHA-256, at an address that names one commit
or version. Fetch them with `getPinned` from `pinnedFile.ts`, which refuses a file that is not the expected one.

## Opening and writing PDFs (`src/lib/pdfJs.ts`, `src/lib/pdfLib.ts`)

Both PDF engines are large, so a page shows first and fetches them when they are needed. Never import `pdfjs-dist`,
`@cantoo/pdf-lib` or `pdfjsRuntime.ts` at the top of a file that a tool page imports; types are fine.

```tsx
useWarmEngine(warmPdfJs) // starts fetching when the visitor reaches for the drop area
const doc = await openPdf(bytes, password)
await destroyPdfJs(doc) // always, or its worker keeps the whole file in memory
const { PDFDocument } = await loadPdfLib()
```

`warmPdfEngines` is for a tool that uses both, `loadPdfLib` for one that only writes. When an engine does not arrive,
pass the message to `ErrorText`, which explains it in both languages. Do not tell the visitor that their file is broken:
`isLoadFailure(error)` from `src/lib/loadFailure.ts` tells the two apart.

To change an existing file, open it with `loadPdf(bytes)` from `src/lib/pdfLoad.ts`, not with `PDFDocument.load`. The
library accepts any file and fails later with a message about its own insides; `loadPdf` throws one that `ErrorText` can
explain.

## Exact amounts (`src/lib/exact.ts`)

For money, tax and anything people check by hand. Values are fractions, so 1.005 rounds to 1.01 and a 20-digit number
keeps every digit. Parse the typed text itself, not `Number(text)`.

```ts
const amount = parseExact('123456789.55') // null when it is not a number
const { tax, total } = addTax(amount, exact(18)) // src/lib/units.ts
toMoney(tax) // "22222222.12", always two decimals
showExact(divide(exact(1), exact(3))) // { text: '0.333333333333', rounded: true }: put ≈ in front
```

## Citations (`src/lib/cite.ts`, `src/lib/csl/`)

References come from the official Citation Style Language files in `src/lib/csl/styles`, unmodified, read by a small
interpreter. The files are CC BY-SA 3.0, so keep their headers and the credit under the results. To add a style, put its
`.csl` file there and add it to `FILES` in `cite.ts`; the engine throws on an element it does not know. A source is
CSL-JSON (`toItem`), so new source types and fields need no new rules.

```ts
const styles = citationStyles()
writeCitation(styles, 'apa', source) // { text, html, runs }
writeReference(styles.apa, item, 'citation') // the short form for the text: (Lovelace, 1843)
```

`parseNames(text)` in `src/lib/citeNames.ts` reads a pasted list of authors and tells people from organisations.

## Copying with formatting (`src/lib/copyRich.ts`)

`copyRich(html, text)` keeps italics and bold when pasted into Word or Google Docs, and falls back to plain text. It
resolves to `false` when nothing could be copied, so say so.

## Merging a backup (`src/lib/backupMerge.ts`)

Everything saved with `setPref` goes into the backup file. When a backup is merged into a device that already has the
same key, a rule in `backupMerge.ts` decides item by item, and `src/tools/settings/restoreLabels.ts` puts the result in
words. When you save something under a new key, or change the shape of an old one:

- A list or a table: add it to `LISTS` or `TABLES`, saying what makes two entries the same thing. Without a rule, only
  lists of objects with an `id`, or of words, merge by item.
- A value the tool writes just by being opened: add it to `isUntouched`, or it will block the backup's real one.
- Add its everyday name, in both languages, to `restoreLabels.ts`.
- If it would do harm in the wrong hands (a key, bank details, a signature, health), add it to `PRIVATE_KEYS` in
  `src/lib/deviceData.ts`. A plain backup then leaves it out and says so.
- In localStorage and sessionStorage, start its name with `bitkit-` or `bitkit.`. Clearing and backing up go by that.

To merge only notes, use `mergeNotes(notes)` from `src/lib/backup.ts`.

## Saved lists that survive two open tabs (`src/lib/db.ts`)

`setPref` writes the whole value, so a tab holding an old copy erases what another tab added. For lists, and anything
else built from what is already stored, change the stored value and follow it instead:

```tsx
useEffect(() => watchPref<Clip[]>(KEY, [], setClips), [])
const add = (clip: Clip) => updatePref<Clip[]>(KEY, [], (list) => [clip, ...list])
```

`updatePref` rejects if the browser refuses to store it, so say so on screen. Notes use `watchNotes` and `NoteDrafts`
(`src/lib/noteDrafts.ts`), which save only the fields changed in this tab and keep text typed just before a reload.

## JSON without number damage (`src/lib/exactJson.ts`)

`JSON.parse` turns 12345678901234567890 into 12345678901234567000, 1e400 into null and 1.0 into 1. Use these for any JSON
a visitor pastes or drops and gets back:

- Only the layout changes: `respaceJson(text, '  ')`, and `sortJsonKeys(text)` first when keys should be sorted. Both
  move source text around, so numbers, escapes and repeated keys survive.
- You need the values: `parseExactJson(text)`, then `stringifyExact(value, 2)` to print. A number JavaScript would change
  arrives as an `ExactNumber`; every other number is a plain one. `String(n)` gives its written digits.
- An `ExactNumber` is an object, so test with `isJsonObject(value)` and `isNumberValue(value)`, not `typeof`. Compare with
  `compareNumbers(a, b)`.

```ts
const value = parseExactJson('{"id":12345678901234567890,"n":2}')
stringifyExact(value) // the same text back
```

`src/lib/config.ts` does the same for YAML and TOML. To add a YAML tag, extend its `LOAD_SCHEMA` with `withTags`.

## Letters as people see them (`src/lib/textCount.ts`, `src/lib/glyphs.ts`)

`splitLetters('नमस्ते 👨‍👩‍👧')` gives whole letters, so a matra stays with its consonant and an emoji in one piece. Use it
instead of `[...text]` before reversing, cutting or counting. `stripAccents(text)` takes accents off and leaves Hindi alone.
`stripFormatChars(text)` removes hidden characters but keeps the joiners that emoji and Hindi letters need.

## Digits and amounts typed by people (`src/lib/digits.ts`, `src/lib/table.ts`)

`plainDigits('१२०')` gives `'120'`, for any script, and leaves the rest of the text alone. Run it before `Number()` or a
`\d` pattern on anything typed or pasted. `toNumber(cell)` reads a table cell the way people write amounts: `₹1,20,000`,
`Rs. 500/-`, `45%`, `१२०`. It returns `null` for text and dates.

## Screen, camera and microphone (`src/lib/capture.ts`)

Each one is a separate question to the visitor, so a later "no" can leave an earlier "yes" running. `openCapture` holds
every stream from the moment it is granted and ends them all if the rest fails, is cancelled, or the visitor leaves.

```ts
const run = new AbortController() // abort it on Cancel and when the page closes
const { tracks, stop } = await openCapture({ picture: 'screen', microphone: true }, run.signal)
```

Call `stop()` when you are done. A `CaptureError` says which device failed and why (`refused`, `missing`, `busy`, `ended`).
To open a certain microphone, pass constraints instead of `true`: `microphone: { deviceId: { exact: id } }`.

## Speaking and listening (`src/lib/speech.ts`, `src/lib/speechListen.ts`, `src/lib/readAloudFile.ts`)

- `speechPieces(text, limit)` cuts a text into pieces a voice can take, with the place of each one. Nothing is lost, also
  in a text with no spaces.
- `speakPiece(text, voice, speed, signal)` in `src/lib/naturalSpeech/client.ts` returns the sound from the natural voice,
  made in a worker. Ask with `hasEngineConsent('natural-voice')` first, and call `closeVoice()` when the page closes.
- A device voice with `localService: false` sends the text away. Check `needsYes(voice, hasVoiceYes(voice.voiceURI))`
  before you hand it a word.
- `startDictation(...)` listens until it is stopped, and starts again by itself when the browser gives up in a pause.
- `readBook(file, password)` gives the text of a PDF by page and of a Word or EPUB file by chapter. It throws
  `ReadFileError` with a code you can turn into words.

## Writing files into a folder (`src/lib/folder.ts`)

- `uniqueName(name, used)` gives each file of a batch its own name: `photo.jpg`, then `photo (2).jpg`. Use it for every
  ZIP and every folder you fill. Track files by position or by the `File` itself, never by name: names repeat.
- `writeNewFile(dir, name, blob)` refuses to replace a file, checks that all of it was written, and tidies up after a
  failure. `writeFile` replaces without asking, so keep it for files the tool made itself.
- `listDirectory(dir)` returns every name, sorted, without opening the files. `readDirectory` opens them. Neither has a
  hidden limit; if you set one, tell the visitor when it is reached.
- `nameKey(name)` is the name as macOS and Windows compare it. Use it to spot clashes.

```ts
const used = new Set<string>()
entries.push({ name: uniqueName(output.name, used), data })
```

## Cleaning private data out of a log (`src/lib/har.ts`)

`cleanHar(text, options)` returns the cleaned HAR and a list of what went, by name and never by value. It throws when the
text is not a HAR file, so a tool can never hand back an uncleaned one.

## Tidying and shrinking code (`src/lib/code`)

Never strip spaces from code with a regular expression: it edits quoted text and joins lines that must stay apart. These
use a real parser for each language, load it only when asked, and refuse code they cannot read.

```ts
const result = await runCodeJob({ action: 'minify', lang: 'css', source }) // sql, css, html, js; null when stopped
```

`runCodeJob` (`client.ts`) works in a background worker, so call `stopCode()` when your tool closes. A `CodeError` says why
in `error.info`; `explain` in `src/tools/text/CodeFormatPanel.tsx` puts that in words. For a small piece of CSS inside
another file, `minifyCss(css)` from `cssMinify.ts` runs at once: catch its error and keep the original.

## Tool search (`src/lib/toolSearch.ts`)

Home, the command palette and the 404 page all use `findTools(query)` from `src/registry.ts`. It returns
`{ tools, close, meant, pair }`. `close` means no tool had every word and only the nearest are shown. `meant` is the
spelling they were found with, when what was typed found nothing. `pair` is set for "X to Y". Home and the palette add
actions through `searchEverything` (`src/app/searchEverything.ts`), so both give the same rows in the same order, and
`searchNote` there puts `close`, `meant` and `pair` into words. Before changing the scoring, try the word lists at the
top of the file:

- `ROLES` (viewer, editor, checker) and `KINDS` (maker, converter): never rule a tool out, only lift those that have them.
- `FILLERS` (free, online, how, play): say nothing about the tool.
- `VAGUE` (format, sample): count a little, but cannot stand in for the word before them.
- `UNWANTED`: conditions such as "without watermark" and "no sign up". "Without background" is not one, on purpose.
- `VERBS` makes "compressor" and "compress" the same word, and `SAME` lets "photo" find a tool that says "image".

A phrase people type for one particular tool belongs in that tool's `keywords`, not here. Add it to the table in
`src/test/everydaySearch.test.ts` too.

Hindi, also typed in English letters, is in `src/lib/searchWords.ts`: a line there gives an English word and the Hindi
for it, and endings such as "karna" and "kaise" are handled for you. When a tool turns one kind of file into another, add
a line to `src/catalog/conversions.ts`. "PDF to Excel" is answered from that list alone, so without the line search says
that BitKit cannot do it. A file no tool here opens (TIFF, AVI) gets a kind with `like`, so search can name the nearest
tool, and `first` says what a visitor has to do before a tool can open it.

Every tool has an icon of its own. A test fails when two share one.

`suggestSpellings(tools, query)` in `src/lib/spelling.ts` gives up to three respellings that do find something, for
"Did you mean". `searchActions` (`src/lib/actions.ts`) and `findShortcuts` (`src/lib/shortcutSearch.ts`) run on the same
search, so the command palette's actions and the shortcut list forgive extra words too. A new action needs its Hindi in
`src/lib/hiActions.ts`.

Three more things come before the tools:

- **An answer.** `answerFor` in `src/lib/searchAnswer.ts` reads a sum, a conversion or a colour ("15% of 480",
  "10 ft in m", "#1f6f4a"). It gives null for anything it is not sure of, and a test checks that no tool's name or
  keyword gets an answer.
- **What BitKit cannot do.** `src/catalog/cannotDo.ts` lists popular requests that need a server, with the reason and the
  nearest tools. Take an entry out when a tool learns to do it.
- **A size.** `askedPreset(toolId, query)` in `src/lib/askedSize.ts` turns "compress pdf to 200kb" into the preset of the
  tool. A new tool with a size limit reads it with `useToolPreset` and gets a line in `sizedJobs`.

The first two load with the first letter typed (`useSearchHelp`), to keep them out of the first download. Pass them on:
`searchEverything(query, { help, nicknames })`.

## Pinned tools, folders and short names (`src/lib/usePins.ts`, `src/lib/myTools.ts`)

`arrange(pins, folders)` sorts the pins into folders. Its `order` is what every list shows and what the keys 1 to 9 open,
so never number the plain `pins`. Folders and short names are saved with `saveFolders` and `saveNicknames`; views follow
them with `useFolders()` and `useNicknames()`, also from another tab. The page is `/my-tools`. A shared list travels after
the `#` (`writeSet`, `readSet`), which a browser never sends to a server, and holds only a name and tool ids.

The number keys do nothing on a tool page, where numbers belong to the tool. There it is G, the number, Enter.

## Results kept for a day (`src/lib/resultKeeper.ts`, `src/lib/recentResults.ts`)

Off until somebody switches it on at `/recent-results`. Every download and every finished result in a `SendTo` row is
then kept for 24 hours, in a database of its own that backups never read. A tool does nothing for it, except: when its
results are secrets, add its id to `NEVER_KEPT`.

## Categories and kinds of game (`src/catalog/categories.ts`, `src/catalog/gameGroups.ts`)

The order of `CATEGORY_META` is the order everywhere: Home, sidebar, category pages. Each category has a page of its own
at `path`; its title and description are under `page`, in both languages. `top` lists the tools to show first, and the
first six of them are its preview on Home. The route, the sitemap and the static page follow from the entry. Its name,
its name inside a sentence ("date and time tools") and its description are `category.*`, `categoryMany.*` and
`categoryBlurb.*` in `src/lib/i18n.ts`, and its colour is `--cat-<name in small letters>` in `tokens.css`.

A tool is in the category its `category` field says, whichever file in `src/catalog` it is written in. A category with
fewer than five tools fails a test. When one is renamed or folded into another, add its address to `MOVED` and its old
name to `MOVED_CATEGORIES` in `src/catalog/moved.ts`.

`Site` is not a category for visitors: it holds Data & settings and Pipelines, which no list of tools and no count
includes. A list of your own over tools leaves out what the visitor has hidden: `useHiddenCategories()` from
`src/lib/hiddenCategories.ts`. Counts come from `TOOL_COUNT` and `GAME_COUNT`, or `toolCounts()` in
`scripts/tool-paths.mjs` for a build script. Never type them by hand.

A new game also goes in a group in `gameGroups.ts` (a test tells you if you forget), in `TWO_PLAYERS` if two people can
play it on one device, and in `PHONE` once you have played it at 390 by 844.

Show tools with `<ToolGrid tools={list} />` (`src/app/ToolCard.tsx`): cards on a wide screen, one tidy list on a phone.

## What Home offers for a file or a paste (`src/lib/fileRoutes.ts`, `src/lib/pasteKind.ts`)

When your tool reads a kind of file, add its id to that kind in `fileRoutes.ts`. When it reads something people paste,
such as a link, a colour or a Unix time, add it to that kind in `PASTE_KINDS`. The best tool comes first. The tool must
call `useHandoff` and use what arrives, and a test checks that it does. A paste arrives as `text`, and also as a file when
it is a whole document (JSON, CSV, SVG). A tool that only takes text belongs in `TEXT_ONLY`, and then gets the text of a
dropped file.

```ts
useHandoff(({ files, text }) => {
  const pasted = text ? recognise(text) : null // { kind: 'colour', text: 'rgb(28, 94, 65)', hex: '#1c5e41' }
  if (pasted?.hex) setColour(pasted.hex)
})
```

A photo is asked about by the job ("Make it smaller", "Crop"), not by the tool. Those jobs are in `src/lib/photoJobs.ts`.

## Starter sets on Home (`src/catalog/starterSets.ts`, `src/catalog/starterTools.ts`)

Six short lists for a kind of work. Each line is a tool id and what it does for that work, in both languages. Home opens
one by its address, such as `/?set=teacher`.

## Back to top (`src/app/BackToTop.tsx`)

The shell shows it on every page two screens down, in the bottom right corner. Keep a bar of your own that sticks to the
foot of the page clear of the last 4rem on that side, or let it scroll away.

## Numbers people type (`src/lib/health.ts`)

`parseDecimal(text)` reads `72.5`, `72,5`, `1,234.5` and Hindi or Arabic digits. It gives `null` for an empty box and for
text that is not a number, so a blank is never taken as 0. Keep the raw text in state and round only results.

## Reading a typed number or date (`src/lib/typedNumber.ts`, `src/lib/time.ts`)

`readTyped(text)` gives an exact number or null for what people type or paste: 1,00,000, १२, ₹ 500/-, 2.5e6, a minus of any
shape. 12,5 and 0,125 are refused, not guessed. `typedNumber` gives an ordinary number, NaN when there is none. `unreadWords` is the note to show then. A phone's
number pad has no minus, so wrap a box that may go below zero in `Signed` (`src/components/SignButton.tsx`).

`readMoment(text, { order, zone })` reads a date or a Unix time and says how it read it, or why it could not.
`usualOrder(locale)` is day first or month first.

## Money after a year (`src/lib/invest.ts`, `src/lib/xirr.ts`, `src/lib/retirement.ts`, `src/lib/inHand.ts`)

`monthlyRate(percent, way)` turns a yearly return into a monthly one: `twelfth` as most SIP pages do, `exact` for a return
that comes to the yearly one after twelve months. Say on the page which one is used. Rules that change by law sit next to
the day they were last checked: `TAX_CHECKED`, `RATES_CHECKED`, `NPS_CHECKED`, `GRATUITY_CHECKED`.

## Any language in a PDF (`src/lib/pdfFonts.ts`)

The fonts built into PDF readers know Latin letters only. `embedTextFont` returns a normal pdf-lib font that also draws
Hindi, the other Indian scripts, Urdu, Arabic, Hebrew, Thai, Greek, Cyrillic, ₹ and more, with joined letters, and the
text can be selected and copied. Plain Latin text still gets Helvetica and downloads nothing.

```ts
const font = await embedTextFont(pdf, [title, name, address], { bold: true, lang: 'hi' }) // every string it will draw
for (const line of wrapToWidth(font, address, 11, 240)) page.drawText(line, { font, size: 11, x, y: (y -= 16) })
form.updateFieldAppearances(font) // form fields
```

- Give it all the text first, that is how it knows which fonts to fetch. After `pdf.save()`, embed a new one.
- Do not replace letters with "?" and do not refuse them. Chinese, Japanese, Korean, emoji, and everything when the
  fonts cannot be loaded are traced from the visitor's own fonts, still as text.
- `textShapes(text)` gives the same letters as SVG paths, for a preview or a canvas (`src/tools/pdf/AddedText.tsx`).
- `startsFromRight(line)` tells when to align a line to the right. There is no italic: use `ySkew: degrees(12)`.

## Working on PDF files (`src/lib/usePdfGate.ts`, `src/lib/usePdfJob.ts`, `src/lib/pdfCarry.ts`)

- **Passwords.** Never say that a protected PDF cannot be read. `const gate = usePdfGate()`, put `<PdfGate gate={gate} />`
  under the drop area, and `await gate.open(files)` gives the bytes without the password, asking for it on the page. A
  file whose owner limits changes needs the owner password here, because the copy that is saved has no limits.
  Before opening with a password outside `pdfLock.ts`, call `mendUnlockedText()` (`src/lib/pdfStrings.ts`).
- **Drawing over a page**: `sealContent(page)` (`src/lib/pdfObjects.ts`) first, so nothing the page left open moves it.
- **One change to whole files** (flatten, sanitize, repair): `usePdfJob(look)` with `PdfJobFiles` and `PdfJobResult` from
  `src/components/PdfJob.tsx` bring the list, the password, progress, cancel, the download or ZIP, and Send to.
- **Copying pages.** `carryInto(out)` in place of `copyPages` keeps bookmarks, form fields, links and the title. When
  pages are taken out, call `isolatePages` first.
- **Bookmarks.** `readOutline` and `writeOutline` in `src/lib/pdfOutline.ts`.
- **Reading by hand.** `src/lib/pdfObjects.ts` has `dictAt`, `arrayAt`, `textAt` and the like, which give null for a
  wrong kind instead of throwing. `saveClean(doc)` leaves out everything nothing points to any more, so what was removed
  is really gone from the file.
- **Pages as pictures** that can still be searched: `src/lib/pdfPagePicture.ts`.
- **Places on a page.** `placeOfPage(page)` with `rectToShare` and `shareToRect` (`src/lib/pdfPagePlace.ts`) turn PDF
  points into shares of the page as people see it, and back, for turned and cropped pages too. `uprightMatrix` lets you
  draw as if the page were not turned.
- **Forms.** `listFormFields(bytes)` gives each field with a readable label, its places and its rules. `fillForm` fills
  what fits and lists the rest, with a reason, in `refused`. `refusedValues(fields, values)` tells it before. Several choices are one text with a line for each. `makeForm` (`src/lib/pdfFormMake.ts`) adds fields.
  Tick boxes that share one name but stand for different answers come as `type: 'radio'` with `ticks: true`.
- **Words behind a scan.** `readSourcePage` and `searchablePdf` (`src/lib/ocrPages.ts`) read pages and lay the words
  unseen behind them. Ask permission for every id that `ocrAsks(codes)` returns: Hindi also needs the Marathi data.
- **Any new order of pages.** `arrangeDocument(placed)` in `src/lib/pdfArrange.ts` builds one PDF from pages of several
  files, each with its own turn and crop. `joinPages` also takes photos and adds a bookmark for each file.
- **Cutting a file up.** `src/lib/pdfSplit.ts` has `splitInto`, `splitBySize` and `chapterParts` (at bookmarks).
  `src/lib/pageRanges.ts` reads and writes page lists such as `1-3, 5`, in the digits of any script.
- **A photo as a page.** `pictureToPdf` in `src/lib/picturePage.ts` turns it upright and keeps the JPEG as it is.
- **Empty margins.** `printedArea(canvas)` in `src/lib/pdfTrim.ts` gives the part of a page with something on it.
- **Making a PDF smaller.** `compactPdf(bytes, options)` in `src/lib/pdfShrink.ts` makes the pictures inside smaller and
  keeps the text. It never gives back a bigger file, and `withinLimit` says if the limit was met. Whole pages become
  pictures only when `way` is `pages`. `safeScale` (`src/lib/pdfPictureShrink.ts`) keeps a canvas for a very large page
  inside what phones can draw; use it wherever a page is drawn at a chosen sharpness.
- **Signatures with a certificate.** `openKeyFile` in `src/lib/certs/keyFile.ts` opens a .p12 file, `signPdf` in
  `src/lib/pdfSign.ts` adds a signature behind the file without touching a byte of it, and `checkSignatures` in
  `src/lib/pdfVerify.ts` checks one. Any tool that saves a signed PDF again breaks the signature, so warn first
  (`src/lib/pdfCautions.ts`).
- **Plain text as a PDF.** `textPagePdf(text, { title, columns, heading })` in `src/lib/textPagePdf.ts` sets a letter, a
  slip or a resume on A4, in any script.
- **Marks over or under pages.** `layerPainter()` in `src/lib/pdfLayer.ts` lays pictures and pages of another file on a
  page. Posters, halved sheets, one long page and letterheads are in `src/lib/pdfPosters.ts`, blank pages in
  `src/lib/pdfBlank.ts`.
- **Paper in a photo.** `findPaper` (`src/lib/paperEdges.ts`) finds the four corners, `flatten` and `cleanPaper`
  (`src/lib/paperFlat.ts`) make the sheet flat and white.
- **Links to follow on a shown page.** `pageLinks` and `findDest` in `src/lib/pageLinks.ts`, for pdf.js. Links that are
  written into a file are in `src/lib/pdfLinks.ts`.
- **Two versions of a file.** `matchPages` and `diffWords` in `src/lib/pdfCompare.ts` pair pages by content and give the
  shortest list of changed words. `diffWords` takes any two lists of words.

## Letters on a PDF page (`src/lib/pdfGlyphs.ts`, `src/lib/pdfFind.ts`)

- `pageText(doc, index)` gives every letter of a page with its exact place, line by line. pdf.js itself only says where a
  whole piece of text starts and ends.
- `findOnPage(text, viewport, query)` finds words, emails, phone, card, PAN and Aadhaar numbers, with a box over each.
- `rewritePage` in `src/lib/pdfTextEdit.ts` changes words that are already on a page, in the page's own font if it can.
- `loosenPageLinks` before `copyPages` and `tieLinks` after it (`src/lib/pdfLinks.ts`) keep the links between pages
  working. Without them pdf-lib copies the linked page a second time, unseen, and the link leads there.
- `linkAddress(text)` in `src/lib/linkAddress.ts` turns `example.com`, an email or a phone number into a full address,
  and gives null for anything that is not safe to open.
- `clearPaper` in `src/lib/signatureInk.ts` leaves only the ink in a photo of a signature.

## Moving a tool (`src/catalog/moved.ts`)

When one tool is folded into another, add the old path to `MOVED` and the old id to `MOVED_IDS`. Old links then
open the new page, and a pin on the old tool becomes a pin on the new one.

## Help under a tool (`src/content/toolHelp.ts`, `src/components/PageHelp.tsx`)

`ToolLayout` already shows "About", "How to use" and "Questions" under every tool, in the running app and in the static
page, so a tool never builds its own. Only write the words: an entry per tool id in `toolHelp.ts` (English) and
`toolHelpHi.ts` (Hindi). `questions` also become FAQ data for search engines, so keep answers short and strictly true.

```ts
json: { about: '…', steps: ['…', '…'], questions: [{ q: 'Is there a size limit?', a: '…' }] },
```

The most searched tools have fuller notes, one file per tool in `src/content/toolNotes/<id>.ts`, with both languages:
steps, what it opens and saves, limits and questions. They win over `toolHelp.ts`. **When you change what a tool can do,
change its file in the same edit.** Texts there and in `toolHelp.ts` may use `**bold**`, `[words](/privacy)` and
`[[compress]]`, which links a tool under its current name (`src/app/pages/RichText.tsx`).

## Tools that contact someone else, and disclaimers (`src/content/toolNotices.ts`)

`ToolLayout` draws both, so a tool does not write its own. A tool that connects anywhere needs a line in
`OUTSIDE_NOTICES`, shown under its title, next to its entry in `src/lib/outsideConnections.ts`; a test compares the two.
A tool whose result is an estimate about money, health or law gets a line in `DISCLAIMERS`, shown at its foot with a link
to that part of the terms.

## Pages for reading (`src/app/pages/SitePage.tsx`)

About, Terms, Guides, Roadmap, What's new and Licences share one frame. Their words live in `src/content`.

- **What's new** (`changes.ts`): add a dated release, or a line to the newest one. New tools list themselves.
- **Roadmap** (`roadmap.ts`): take an idea out when it is built and add it to `changes.ts`.
- **Guides** (`guides/`): one file per guide, then a line in `src/lib/sitePages.ts`.
- **Owner facts** (`site.ts`): who runs the site, a contact address, the country for the terms, a support page and a voting
  board. They are empty until the owner fills them in, and nothing is shown for an empty one. Never guess them.

## Licences (`scripts/generate-licences.mjs`)

After adding a package that ships to visitors, run `npm run licences`. A model, a data set or adapted code that is not a
package goes into `src/content/licences-extra.json` by hand. `npm run assets` runs this too, with the sitemap and the table
of tools in the README, so run it once after adding a tool.

## Mode in the address (`src/lib/useQueryMode.ts`)

Swap `useState` for `useQueryMode` and a link, a bookmark or a refresh opens the same screen. A page made for one job,
such as `/rotate-pdf`, starts on its own mode. Give a second choice on the same page a name of its own.

```tsx
const MODES = ['encode', 'decode', 'jwt'] as const
const [mode, setMode] = useQueryMode<Mode>(MODES, 'encode') // /encode?mode=jwt
const [kind, setKind] = useQueryMode(KINDS, 'url', 'kind') // /encode?mode=jwt&kind=base64
```

A tool that also remembers its last mode uses `useSavedMode(allowed, standard, saved, save)`. An address that names a
mode wins over the remembered one. Never put anything the visitor typed in the address.

## A page for one exact job (`src/lib/jobPages.ts`)

`/compress-image-to-50kb` and `/rotate-pdf` are ordinary tools opened with their settings chosen, under the words people
search for. Add an entry, and its own text in both languages in `src/content/jobs/` (older ones are in `jobHelp.ts` and
`jobHelpHi.ts`). When a mode moves to another tool, change `toolId` and `mode` of its page as well. The route, the Hindi address,
sitemap, static page, link preview picture and the links under the tool all follow. `mode` picks a `useQueryMode` mode;
`preset` reaches the tool through `useToolPreset` or `useToolSettings`, and is not saved as the visitor's own choice.

A calculator's text can have a `formula`: the sum, what its letters stand for, and one example worked through. Check the
numbers of the example in `src/test/calculatorPages.test.ts`, which does the same sum with the tool's own code.

## Dates in the sitemap (`scripts/page-dates.mjs`)

`npm run sitemap` gives a page a new date when its own words or its own code are different, and remembers what it saw in
`scripts/sitemap-dates.json`. Commit both files. A comment, a new layout or a change to a shared component moves no date.
In CI nothing gets a new date, so a forgotten run only means an older date, not a failed build.

## Loading a tool before it is opened (`src/lib/toolPrefetch.ts`)

Resting the mouse on a link to a tool, reaching it with Tab, or touching it starts loading the tool. It works for every
link on the page by itself. Nothing is loaded early when the visitor saves data.

## Two addresses for every page (`src/lib/localePath.ts`)

`/json` is English and `/hi/json` is Hindi. The router takes the `/hi` off and puts it back, so tools go on using `/json`
in `<Link>` and `navigate`. Only a plain `<a href>` to a page of ours needs `localPath(language, '/json')`.

## What works without a connection (`src/lib/offlineTools.ts`)

The first visit stores the frame of the app and the tool that was opened. More tools follow when the device is idle, and
never on a slow or data-saving connection. The build finds what each tool needs by itself (`scripts/offline-files.ts`):

- `useOffline()` gives `{ offline, ready }`, with the ids of the tools that work now. `<OfflineMark toolId={id} />` draws
  the note on a card.
- A new engine over 1.5 MB is set apart by itself. For a smaller one that only some visitors need, add its name to
  `ENGINE` there, or to `EXTRA` when the tool also works without it.
- Load a part of a tool with a plain `import()`. If the file is gone after an update, the status bar says so.

## Text that survives a refresh (`src/lib/drafts.ts`)

One line per box. The text is kept for this tab only, in `sessionStorage`, and is gone when the tab closes. After a
refresh or Back, `ToolLayout` shows "Restore what you had" with a preview; nothing comes back by itself.

```tsx
const [input, setInput] = useState('')
useDraft('json', input, setInput) // the key is the tool id, or `json:right` for a second box
```

`value` can be any plain object; the third argument puts it back. Do not use it for passwords, keys, tokens, health
notes or files. Something that clears all data calls `dropAllDrafts()`.

## Somebody else's HTML (`src/lib/htmlPreview.ts`)

`htmlPreview(html)` gives `{ page, hosts }`: a document for a frame with `sandbox={PREVIEW_SANDBOX}` that runs nothing and
contacts nobody, and the sites it wanted to load from. Name them and let the visitor ask before passing
`{ remote: true }`. Give the frame a new `key` for each document, or every change adds a step to the Back button. The
page for it is `/playground?mode=look`.

## Work that would be lost (`src/lib/unsaved.ts`, `src/app/LeaveGuard.tsx`)

Pass the work, or null when there is none. Closing the tab, following a link and the Back button then ask first.
Downloading or sharing marks the work as saved until it changes again, so there is nothing to switch off.

```tsx
useUnsavedWork(marks.length ? marks : null)
```

Pass a value that keeps its identity between renders (state, or `useMemo`). For a save of your own, such as "Saved in
this browser", call the function the hook returns. A `navigate` with `{ state: { handoff: … } }` takes the work along,
so it does not ask.

## The file box (`src/components/DropZone.tsx`)

Every box gives you, without any code: a drop anywhere on the page, "Try with a sample", "Take photo" on phones where a
picture is accepted, and notes about HEIC and similar files in both languages.

```tsx
<DropZone accept="image/*" multiple onFiles={add} />
<DropZone accept=".pdf" sample="pdf-pair" multiple onFiles={add} /> // another example from src/lib/sampleKinds.ts
<DropZone accept="image/*" camera onFiles={add} /> // offers a laptop's camera as well
<DropZone accept=".json" sample={false} onFiles={restore} /> // no example, such as for a backup
```

A `compact` box offers no sample unless you name one. Examples are drawn in the browser by `src/lib/samples.ts`; add a
new kind there and in `sampleKinds.ts`. Two boxes on one page: a drop on the page goes to the box under the pointer, or
else to the first one that takes that kind of file.

`accept` also decides about drops: files that do not match never reach `onFiles`. They wait in the tray and a note says
so, so list every kind the tool can read. A file that comes without a type gets one from its ending
(`src/lib/fileType.ts`).

## Share and send (`src/components/SendTo.tsx`, `src/components/ShareButton.tsx`)

`SendTo` shows the four tools that fit best, keeps the rest behind "more", and draws a Share button on phones. Tell it
when what you pass is not a result yet:

```tsx
<SendTo from="stamp" files={output ? [output] : [source]} share={!!output} />
<SendTo from="ocr" files={[photo]} text={text} share="text" />
```

On its own: `<ShareButton files={[file]} />`, `<ShareButton text={text} />`, or `prepare={async () => [file]}` to make the
file when it is pressed. It draws nothing where the device has no share sheet. `shareOut()` in `src/lib/share.ts` is the
plain function.

A pipeline goes by the same props: with `share` false it knows the step has made nothing yet and does not pass the file
on as a result. Every download made with `src/lib/download.ts` counts as a result too.

A tool that draws its file only when asked uses `SendMade`. It makes the file when a tool is pressed, and shows what went
wrong if that fails:

```tsx
<SendMade from="devicemock" name="phone.png" make={loaded ? render : null} />
<SendMade from="sheets" name="sheet-1.png" count={pages.length} make={drawSheets} /> // gives File[]
```

## Pipelines (`src/lib/pipelineFlow.ts`, `src/lib/pipelineJobs.ts`, `src/lib/pipelineSteps.ts`)

- A new tool with `SendTo`, or one that downloads something other tools can open: add its id to `MAKES` in
  `pipelineFlow.ts`, with the kinds it passes on. A test fails until you do. It can then be a step done by hand.
- To let a step run by itself, describe its settings in `JOBS` (`pipelineJobs.ts`) and put its work, from files to files,
  in `WORK` (`pipelineSteps.ts`). Use the tool's own engine, loaded inside the step. A password is a `secret` field: it is
  asked for at each run and never saved.
- To follow the walk by hand, import from `pipelineRun.ts`, which is small. `pipelines.ts` brings the whole tool list.
- When two steps in a row use one tool, `openAfresh()` starts its page again, so that the files of the step before are gone.

## Authenticator accounts (`src/lib/totpLock.ts`, `src/lib/totpStore.ts`)

The stored value is a list, or a `LockedAccounts` object when a passphrase is set. Never write it with `setPref`: use
`changeAccounts(key, change)`, which handles both and keeps fields it does not know.

`otpSettings(account)` in `src/lib/totp.ts` gives the digits, time and algorithm of an account, or null when they make no
sense. `readOtpLinks(text)` in `src/lib/otpauth.ts` reads `otpauth://` links and the transfer code of Google Authenticator.

## Reading a QR code with the camera (`src/lib/useQrCamera.ts`)

`useQrCamera({ onRead, onProblem })` gives `on`, `start`, `stop` and the refs for a video and a hidden canvas. For a
picture use `decodeQrFromBlob`. Add the tool to `camera` in `src/content/privacy.ts`; a test looks for the hook.

## Working days and holidays (`src/lib/dates.ts`, `src/lib/holidays.ts`, `src/lib/holidayLists.ts`)

```ts
const typed = readHolidays('26/01/2027 Republic Day\n24 Dec to 1 Jan 2027', 'dmy') // show typed.unread to the visitor
const off = joinCalendars([typedCalendar(typed.holidays), listCalendar(holidayList('in')!, [], ({ name }) => name.en)])
addWorkingDays(start, 10, MON_TO_FRI, off, [2, 4]) // second and fourth Saturday off; an invalid date past the year 9999
```

India and Singapore name their holidays a year at a time. When the next list is out, add its dates to `listed(…)` and move
`until` in `holidayLists.ts`. Until then the tool tells the visitor where the list ends.

## Copy and paste a picture (`src/components/CopyImageButton.tsx`, `src/lib/usePasteFiles.ts`)

Put it beside Download. Pass the finished picture, or a function that draws it when pressed. JPEG and WebP become PNG,
which is what clipboards take, and it draws nothing in a browser that cannot copy pictures.

```tsx
<CopyImageButton image={result} />
<CopyImageButton className="btn btn-block" disabled={!loaded} image={render} /> // render: () => Promise<Blob | null>
usePasteFiles((files) => void add(files)) // a picture pasted anywhere on the page
```

In a list of files give it `name={file.name}`: it is then a small icon button, "Copy photo.png" to a screen reader.

The button shows once `image` is not null, so pass `image={ready ? render : null}`. For a canvas on the page use
`() => canvasPicture(canvasRef.current)` from `src/lib/copyImage.ts`.

Do not wait for anything before calling `copyImage()` yourself: Safari then no longer counts the press.

A pasted picture goes to the file box by itself, so a tool with a `DropZone` needs nothing. `usePasteFiles` and
`usePasteMedia` are for a tool that listens itself; one that reads the paste event in its own way calls `ownPaste()` from
`src/lib/pageDrop.ts` in an effect, and the page then leaves the paste to it. On phones the box also has a "Paste" button.

## A small window above other programs (`src/components/MiniWindow.tsx`)

Wrap the part worth keeping in view. Chrome and Edge on a computer get "Open in a small window"; other browsers get the
children alone. The same part moves between the two windows, so typed text and running clocks carry on.

```tsx
<MiniWindow title={L('Calculator', 'कैलकुलेटर')} width={360} height={620}>
  <section className="panel calc">…</section>
</MiniWindow>
```

The part must not need anything outside it. Keys pressed there reach React handlers inside the part, not a listener on
`window`, and `document` still means the page. Styles, theme and language follow along.

A clock or a timer uses `steadyInterval(run, ms)` from `src/lib/miniWindow.ts` in place of `setInterval`: a browser slows
down a covered page, and the small window then keeps the time. It returns the function that stops it. `copyText` already
copies from the window the visitor is in. When the page looks too different to be moved over, as on the live clock, draw
something of its own with `useMiniWindow` (`src/lib/useMiniWindow.ts`).

## Errors, results and progress (`src/components/ErrorText.tsx`, `StatusText.tsx`, `JobProgress.tsx`)

All three are spoken by screen readers.

```tsx
{error ? <ErrorText>{error}</ErrorText> : null}
{busy ? <JobProgress label={L('Shrinking page 3 of 40', '40 में से पेज 3 छोटा हो रहा है')} value={done / total} onStop={stop} /> : null}
<StatusText busy={busy && L('Working…', 'काम चल रहा है…')}>{done}</StatusText>
```

Keep `StatusText` on the page while it is empty: a screen reader only notices text that changes inside a box it knows.
Say what came out, such as "Merged 2 files, 600 pages. Ready to save." `ErrorText` takes `as="span"` inside a line.
Leave out `value` when nobody can tell how far a job is. Code that draws nothing can call `announce(message)` from
`src/lib/announce.ts`; every download already does.

`ErrorText` rewrites the best known technical messages (a broken PDF, ZIP or picture) in plain words in both languages.
Add others to `src/lib/plainError.ts`. An error a lib file throws for the visitor to read can be written in both languages
on the spot: `throw new Error(inPageLanguage('No pages match.', '…'))` from `src/lib/inPageLanguage.ts`.

Beside a failure it also draws "Copy details", for the visitor to paste into a message. Whether a message is a failure or
a mistake in what was typed is told from its words (`isFailure` in `src/lib/problemLog.ts`); say `report` or
`report={false}` when it guesses wrong. The last twenty failures of the tab, with those nobody caught, are in
`sessionStorage`; `noteProblem(message, stack)` adds one. Nothing is ever sent.

## Small windows (`src/components/Dialog.tsx`)

Draw it only while it is open. It holds the keyboard, closes on Escape and gives focus back.

```tsx
{open ? (
  <Dialog title={L('Rename', 'नाम बदलें')} onClose={() => setOpen(false)}>
    <input className="text-input" data-autofocus />
    <div className="dialog-actions">…</div>
  </Dialog>
) : null}
```

## Page titles, focus and the phone (`src/lib/usePageFocus.ts`, `src/lib/useMedia.ts`)

The shell puts the keyboard on the `h1` after each move to another page, so a tool needs one `h1` (`ToolLayout` draws
it) and nothing else. If your tool focuses a box of its own, that wins. `useTouch()` is true on a touch screen and
`useMedia(query)` follows any media query. On touch screens every control is at least 44px: the shared classes do it
already, and a rule for a control of your own goes in your tool's CSS under `@media (pointer: coarse)`.

## Undo (`src/lib/undo.ts`)

After something is removed, offer it back. One toast, twelve seconds, and Ctrl+Z outside a text box.

```tsx
const { push } = useUndo()
push({ label: L('Row deleted', 'पंक्ति हटाई गई'), undo: () => setRows(before) })
```

For every remove and clear button there is `useRemoval` (`src/lib/useRemoval.ts`). It sets the new value, writes the
message, and puts back only what was taken, so rows added or changed since stay. It goes away when the tool is left.

```tsx
const takeOut = useRemoval()
takeOut(rows, setRows, rows.filter((row) => row.id !== id), { name: row.name })
takeOut(text, setText, '')
takeOut(items, setItems, [], { expire: () => items.forEach((item) => URL.revokeObjectURL(item.url)) })
```

Free object URLs and bitmaps in `expire`, never at the press: they are needed again after Undo. For one opened picture
use `useReleaseImage(loaded?.image ?? null)` and `releaseImage` (`src/lib/image/useReleaseImage.ts`). `restore` puts other
state back too. `useImageList` does all this for its own `remove` and `clear`.

## Saved settings with a name (`src/components/PresetBar.tsx`)

A folded box for settings people use again. `fields` is the same map as for `useShareLink`, and what is read back is
checked the same way. Leave out files, results and anything private, and say so in `note`.

```tsx
<PresetBar
  toolId="compress"
  example={L('Exam photo, 50 KB', 'परीक्षा फ़ोटो, 50 KB')}
  fields={{ width: [width, setWidth], mime: [mime, setMime, ['image/jpeg', 'image/webp']] }}
/>
```

`title` renames the box, such as "My templates". `onUse(name)` runs just before a set is applied; offer Undo there.

## A link that opens with the same input (`src/lib/shareLink.ts`)

`useShareLink` adds "Share" to the head of the tool. The input travels after the # of the address, so no server sees it.
A third entry limits what is accepted: a list of values, or a test (`within(5, 48)` for a number). Name every setting the
visitor can change, in each panel that holds one, because the dialog promises the tool opens as they see it. The dialog warns about passwords, keys and card
numbers in the text. Do not pass files or secrets.

```tsx
useShareLink({ text: [text, setText], mode: [mode, setMode, MODES] })
```

## A whole folder (`src/components/FolderBatch.tsx`)

```tsx
<FolderBatch
  extensions={['jpg', 'png']}
  outputFolder="turned"
  label={L('Turn a whole folder', 'पूरा फ़ोल्डर घुमाएँ')}
  process={async (file) => ({ name: 'new-name.png', blob: await work(file) })}
/>
```

Chrome and Edge on a computer write into a new folder inside the chosen one. Other browsers take many files and give one
ZIP, or hand the files to `onFilesPicked`. Add the tool's id to `folder` in `src/content/privacy.ts`; a test checks it.

## Words for a finger (`src/lib/touchWords.ts`)

`DropZone` and the page help turn "Drop or paste" into "Choose" on touch screens. For a sentence of your own call
`useTouchWords()`. Give a hint that is only about keys the class `for-keys`, and a touch screen hides it.

## Room at the edges (`src/lib/wideTools.ts`, `src/app/BottomBar.tsx`)

Add a tool's id to `WIDE_TOOLS` when its table, editor or page gains from a window wider than 1440px. On phones the
bottom bar takes `var(--bottom-bar)`; anything fixed to the bottom must add it to its own distance.

## What next (`src/lib/relatedTools.ts`)

The tools at the foot of a page come from `NEXT_TOOLS`, in the order people need them. A tool without a line there gets
others that take what it makes.

## Dates (`src/components/DateField.tsx`)

`<DateField value={iso} onChange={setIso} label={L('Due', 'आखिरी तारीख')} />` everywhere, with `withTime` for a time as
well. Do not use `<input type="date">`.

## Numbers, dates and currency (`src/lib/numberStyle.ts`, `src/lib/currency.ts`)

12,34,567 or 1,234,567, 31/12 or 12/31: it follows the device, or the choice in Data & settings. Never call
`toLocaleString()` without a locale; a test fails.

```tsx
showNumber(1234567.5) // also showNumber(x, { maximumFractionDigits: 0 })
showDate(date, { dateStyle: 'long' }, language) // or date.toLocaleDateString(dateLocale(language), …)
new Intl.NumberFormat(moneyLocale('en-IN'), { style: 'currency', currency: 'INR' })
```

`useNumberStyle()` draws the component again when the choice changes. A money tool starts in the visitor's currency, and
what is chosen in one is where the next one starts:

```tsx
const { code, set, show } = useCurrency(['INR', 'USD', 'EUR'])
```

`set` is for the visitor's own choice. `show` is for a shared link, and is not remembered. Tests run in UTC.

## Sums, formulas and graphs (`src/lib/calc.ts`, `src/lib/calcExact.ts`, `src/lib/formula.ts`, `src/lib/graph.ts`)

`tryCalculate('10% of 200')` reads what a person types and gives a number or null; `calculate` throws a `CalcError`, and
`calcMessage(error, language)` puts it in words. `workOut` and `showOutcome` keep whole numbers and fractions exact.
`scaleRecipe` in `src/lib/recipe.ts` reads "1 1/2", "½" and "2-3".

A formula tool is a list for `<FormulaDesk>`. Mark a field that takes words with `text: true`, or a phone shows only
digits. `formatMoney` writes money in full. Hindi names go in `src/lib/formulaHi.ts`; a test finds the missing ones.

`readSheet`, `traceCurve` and `pointsOf` in `graph.ts` read "y = ax^2 + b", follow the curve and find crossings.

## Keys, contrast and writing from the right

- A shortcut of one bare key asks `isSwitchedOff(event)` from `src/lib/singleKeys.ts` first. Its hint takes the class
  `single-key`, so it goes when the shortcuts are off.
- Windows high contrast drops backgrounds and shadows. `src/styles/forced-colors.css` marks what has `aria-checked`,
  `aria-pressed`, `aria-selected` or `aria-current`, so use those and not only a class. A box whose colour is its content
  goes in the list at the end of that file.
- Text boxes turn by themselves for Arabic, Hebrew and Urdu, except in tools for code (`src/lib/writesCode.ts`). Put
  `dir="auto"` on an element that shows what the visitor wrote.

## Reports from visitors (`src/lib/feedback.ts`, `src/app/FeedbackLinks.tsx`)

"Report a problem" and "Suggest a tool" are under every page. The visitor sees the whole message before it leaves, and
it goes by their own GitHub account or a copy. Email appears once `OWNER_FACTS.contactEmail` in `src/content/site.ts` is
filled in. Do not add details to the message that could hold something the visitor typed. The last failures of the tab
are the one exception: they are shown first and can be left out.

## Calculators on other sites (`src/lib/embeds.ts`)

`EMBEDS` lists the calculators that another website may show in a frame, at `/embed/<slug>` and `/hi/embed/<slug>`. To
add one, add a line there. The build then writes its page and lets it be framed in `dist/_headers`, and the Docker image
does the same. `vercel.json` has the rule written out by hand, and a test compares the two. Every other page stays
closed to frames.

`useEmbed()` from `src/lib/embedContext.ts` is true inside such a frame. `ToolLayout`, `SendTo` and `Segmented` use it to
leave out what makes no sense there. Add only calculators that need no file and no
permission.

## Privacy page facts (`src/content/privacy.ts`, `src/lib/outsideRequests.ts`)

A tool that asks for the camera, the microphone or another permission needs a line in `PERMISSIONS`; a test compares the
list with the code. `outsideRequests.ts` counts requests to other sites for the live number on the page. It starts in
`src/main.tsx`, before anything else can connect.

## Asking for signatures (`src/lib/signRequest.ts`)

`makeRequest` puts the places to sign inside the PDF, `readRequest` finds them again, and `addSignature` draws one
person's marks and rewrites the record page. Nothing is kept anywhere but in the file. It is not a certificate signature,
and `hasDigitalSignature` stops the tool from breaking a file that has one.

## The command line tool (`src/cli`, `cli/`)

`npm run cli` builds `src/cli` and the same `src/lib` code as the site into `cli/dist/bitkit.mjs`. To add
a job, add an entry to `COMMANDS` in `src/cli/run.ts` with its help in both languages. Code used there cannot touch
`document` or `window`. The build runs its own result on a sample PDF.

## Files for robots and stores (`scripts/well-known.ts`, `stores/`)

Each build writes `/.well-known/security.txt` with an expiry date a year ahead at most, so publish at least once a year.
Once `stores/config.ts` is filled in it also writes `assetlinks.json` for the Android app. See [STORES.md](STORES.md).

## Games

Everything a game page needs comes from `src/tools/games/engine` (import from the folder). Game rules stay in
`src/lib/games/<game>.ts` without React. Everything a game keeps is in localStorage under `bitkit.game.<id>.`, written
with `useSetting`, `read` and `write` from `engine/store.ts`.

**The frame.** `GameShell` draws the score row, How to play, sound, pause, full screen, restart, the result with Copy
result and Share, the touch pad and the landscape layout. It files each game for the statistics page and keeps the best
score, also when a game is restarted or left half way. `id` is the registry id, or `id.level` when levels keep their own
numbers.

```tsx
<GameShell id={`fifteen.${size}`} phase={phase} score={seconds} bestMode="low" saved={saved} share={...} result="banner">
```

| Prop | Use |
| --- | --- |
| `outcome` | `'win'`, `'loss'`, `'draw'`, `'done'`, `'none'` (two players), or `null` to file nothing. Left out, it follows the phase. |
| `scoreCounts` | `false` when the running score is not a result yet, so leaving early keeps no best. |
| `share` | `() => ({ mode, lines, grid })`. The shell adds the title, score and address. `shareBar` and `shareGrid` in `src/lib/games/share.ts` draw emoji. |
| `howTo` | Rules for a game that is not in `src/lib/games/howto`. |

**A new game** needs a line in `src/lib/games/roster.ts` (how it is scored, its levels in both languages) and an entry in
`src/lib/games/howto/en.ts` and `hi.ts`, with an optional picture of the board in `grids.ts`. It also needs three tips in
`tipsEn.ts` and `tipsHi.ts` beside them, and two questions with answers in `src/content/gameQuestions.ts`. How to play and
the text under the game show the same rules and tips. A test fails until all of it is there.

**Carry on later.** `useSavedGame` keeps an unfinished game after each move and offers Resume on the next visit.

```tsx
const saved = useSavedGame({
  id: `fifteen.${size}`,
  state: solved || !moves ? null : { tiles, moves, seconds }, // null: nothing worth keeping
  on: tiles, // written when this changes
  valid: isFifteenKeep(size),
  load: (kept) => setGame(kept),
  detail: (kept) => words.join(words.moves(kept.moves), words.time(kept.seconds)),
})
```

Hold clocks and the computer's turn while `saved.offer` is true, and disable toolbar buttons that act on the board. The
check behind `valid` goes in `src/lib/games/keep/`, built from the small tests in `src/lib/games/saved.ts`; it must refuse
anything the game cannot carry on from. Board games use `useBoardGame` in `boardKit.ts`, which does this and the result
text together.

**Daily challenge.** One board a day from the date alone, `?mode=daily` in the address, and a calendar.

```tsx
const daily = useDaily('maze')
const slot = daily.slot(size) // 'daily-356' or the size: use it for the save, and deal again when it changes
<DailyButton daily={daily} onPlay={(day) => daily.play(day)} />
daily.finish(seconds) // on a win
```

Build the board from `dailySeed(game, day)` in `src/lib/games/daily.ts`. Never change that function: everyone's board
would change.

**Boards that can be won.** `clearsWithoutGuessing(mines, x, y)` in `minesLogic.ts` tells whether a minefield opens by
logic alone. `solveKlondike(game, limit)` in `klondikeSolve.ts` returns the winning moves of a one-card Solitaire deal, or
null when it found none within the limit.

**Statistics.** `loadStats(id)` reads one game or level, `joinStats` adds levels up, `winRate` gives 0 to 100 or null. The
last 50 runs are in `stats.runs`. `summarize(keys, read)` in `summary.ts` is what `/game-stats` shows.

**Board games: moves, links, hints, review.** `src/lib/games/boardSpecs.ts` describes a board game to shared code: start,
play one move (a whole number), whose turn, who won, a strong move, and `rate` for the review. `useBoardTable` in
`boardTable.ts` does the rest: it keeps the list of moves, offers Hint, looks back over a finished game and marks the move
that lost it, and runs the By link mode. Tell it about each move (`table.note(move)`), undo (`table.cut(previous)`) and
new game (`table.begin(...)`); draw `table.view ?? game`; put `data-mark={table.marks.get(square)}` on the squares; allow
moves while `table.yours`; and pass `table` to `useBoardGame`, `StatusRow` and `BoardPanel`.

A game by link is `#play=<game>.1.<match>.<options>.<moves>` (`boardLink.ts`). The receiver replays the moves, so a link
cannot hold a position the rules forbid. Never change how a move is numbered or packed: links already sent would break. Up
to 20 matches are kept under `<game>.matches`. Live play (`liveLink.ts`) is WebRTC with no server: the two pages swap one
code each way by QR, link or paste, so it works only on the same network. A lost connection falls back to links.
Build addresses for a friend with `gameAddress()`, which leaves the language out. A board drawn from the other side passes
`turned` to `gridArrows`, as Checkers does for White by link.

**Your own settings.** `gamePrefs()` and `useGamePrefs()` in `gamePrefs.ts` hold volume, vibration, pad side and size, and
colours. `sfx`, `buzz` and `TouchPad` already follow them. `useSafeColours()` is true when the player chose colours that
do not rely on red and green: pick another palette, and name the colours to match. `games-colours.css` does this for
colours set in CSS.

**Words for the device.** `usePrompt()` returns `say(touch, keys)`, each a pair of English and Hindi, so a phone is never
told to press Space.

**Flashes and motion.** Use `StageFlash` for a flash on a canvas. It is soft, cannot repeat fast, and does not show
when the device asks for less motion.

**Starting further on.** `useStageStart` offers the stages already reached. Pass its `practice` words to `GameShell`: such
a run is filed but sets no best.

**Past results.** Past results, the trend line and Clear come with `GameShell`. A game that keeps its bests itself passes
`clearOwnBest`, which clears them and returns how to put them back.

**Badges.** `src/lib/games/badges.ts` has three to five goals per game and four across all games. Most read the stored
numbers, so old scores count too. A new game needs a line there: one in `SCORES` (three scores to reach) for a score game,
or a list built from `won`, `wins`, `against`, `inTime` and the like. A test fails until it is there. `GameShell` hands them
out. Pass `hints` when the game counts hints. A badge that was earned is never taken back.

**Top ten.** After a good result `GameShell` offers to put a name to it, one list per game and level. Games with a number
list results, games that are won or lost count wins per name (`countsWins` in `topTen.ts`). A game that keeps its bests
itself passes `topScore`. Lists are under `<id>.top`, the last names used under `names`.

**Asking before a game is lost.** New game and Restart ask by themselves once a game is under way; pass `restartKeeps` when
nothing would be lost. For a choice in the toolbar that deals again:

```tsx
onChange={(value) => askFirst(() => { setCategory(value); restart(value) })}
onChange={(value) => askFirst(() => setSize(value), { lost: value === size })} // other sizes keep a save of their own
```

**Controllers.** `useGamepad` in `GameShell` turns a controller into key presses, so a game does nothing but answer to keys.
List the keys of a new game in `LAYOUTS` in `src/lib/games/gamepad.ts`; How to play then shows the buttons. Without a
line, the stick walks from button to button on the board and A presses. A square that answers on `onPointerDown` also needs
an `onClick` for `event.detail === 0`, or neither a controller nor the keyboard can press it.

**Timed tests.** Always pass `onPause` and `onResume`, so a locked phone does not spoil a result. Throw out the try under
way, deal a new one on resume, and say so in `pauseNote`.
A test that shows no score until its end passes `begun` once something would be lost, so New game and the drill buttons ask.

**Screen awake.** `GameShell` holds the screen on during play and lets go on pause (`awake.ts`, `src/lib/wakeLock.ts`).

**Words.** `useGameWords()` has the phrases games share in both languages: `level(id)`, `moves(n)`, `time(s)`, `join(...)`.

**Windows over a game.** `GameDialog` also shows in full screen and holds the game's keys. For any other cover, call
`useKeyHold(open)`.

**Phones held sideways.** `games-landscape.css` puts the board left and the rest right. Size a board from
`--game-fit-h`, the height it may use, and set `--game-col` when the board is not square. Test at 844 by 390.

## Tools that keep a list (`src/lib/useSaved.ts`)

For a tool whose whole point is a list people would miss, such as to-dos, boards or habits:

```tsx
const saved = useSaved('todo-list', readTodos) // readTodos turns anything stored, or null, into a list
saved.change((list) => [...list, item]) // make the item outside, the change can run twice
<NotSaved failed={saved.failed} text={asText} onRetry={saved.retry} /> // says so, with a copy button
<KeepFile prefKey="todo-list" name="to-do" saved={saved} read={readTodos} /> // backup file, joined on opening
<KeepNotice saved={saved.wrote} />
```

- `KeepNotice` asks the browser to keep the data after the first save, once for all tools, and only when it says no
  advises installing BitKit. Add the tool to `storage` in `src/content/privacy.ts`.
- `src/lib/savedList.ts`: `moveBefore`, `neighbour` (one step up or down) and `putBack` (undo for deleted items).
- `useToday()` gives today as YYYY-MM-DD and moves on at midnight.
- The list still needs its rule in `backupMerge.ts` and its name in `restoreLabels.ts`.

## Dragging items between lists (`src/lib/useCardDrag.ts`)

`const { drag, grip, card } = useCardDrag((id, { list, before }) => ...)`. Mark lists with `data-drop-list` and items with
`data-drop-item`, spread `grip(id)` on a handle with the class `drag-grip`, and draw `<DragGhost drag={drag}>`. Works with
a mouse and a finger, and scrolls at the edges. Always give another way to move an item too.

## Deleted notes and earlier versions (`src/lib/noteHistory.ts`)

Delete a note with `moveToTrash(id)` and bring it back with `restoreNotes([id])`. Save changes through `NoteDrafts` or
`saveDraft`, which keep earlier versions. `noteName(note, blank)` in `src/lib/noteText.ts` is the name to show: new notes
have no title and go by their first line. `HtmlFrame` takes `onTick(index)` for a checklist that can be ticked.

## Cities, countries, phone numbers and calendar files

- `src/lib/places.ts`: `findPlaces(query, language)` finds a city or zone in English or Hindi, `placeForZone(zone, language)`
  names one. `src/lib/zones.ts`: `modernZone` gives today's name of an old zone (Kolkata, not Calcutta),
  `countryOfZone(zone)` its country, `countryName(code, language)` the name of a country.
- `src/lib/phone.ts`: `readPhone(text, country)` turns a number as typed into one that works from abroad and says when it is
  too short, too long or has no country. `dialable(text)` is for `TEL` in a contact: it keeps the + and an extension.
- `calendarFile` in `src/lib/links.ts` writes one event with everything calendars ask for. `icsEvent` is the same for a
  fixed moment. Do not build VEVENT lines by hand.
- `src/lib/qrList.ts` reads a pasted list or table. `LabelSheet` takes `values` when the codes are already known.

## Design settings that come back (`src/lib/useRemembered.ts`)

For a tool that keeps each choice in its own `useState`. It saves them, restores them, puts them in the share link and
returns a function that goes back to the start. Fields are written as for `useShareLink`, so do not call both.

```tsx
const reset = useRemembered('gradient', {
  angle: [angle, setAngle, within(0, 360)],
  kind: [kind, setKind, KINDS],
})
```

A page with several panes uses one id for each: `placeholder:avatar`. A design opened from a link is not saved over the
visitor's own until they change something. `src/lib/designState.ts` turns gradient stops and themes into rows for it.

## Main buttons that stay in view (`src/components/SaveBar.tsx`)

Render the same buttons twice. Only one shows: at the foot of the settings panel on a wide screen, at the foot of the
screen on a phone.

```tsx
<div className="split">
  <section>…</section>
  <aside className="panel">
    …settings…
    <SaveBar panel>{buttons}</SaveBar>
  </aside>
</div>
<SaveBar>{buttons}</SaveBar>
```

`useStacked()` in `src/lib/useMedia.ts` says which of the two layouts is on.

## Typing and reading colours (`src/components/ColourInput.tsx`, `src/lib/colourText.ts`)

`ColourInput` is a colour picker with a text box that takes hex, `rgb()`, `hsl()`, `oklch()` and names, and says when a
text is not a colour. `parseColour(text)` gives the same without React. `readColourList(text)` finds every colour in a
pasted palette, CSS variables or a Tailwind theme, with its name.

```tsx
<ColourInput label={L('Text', 'टेक्स्ट')} value={ink} fallback="#111111" onChange={setInk} />
```

## See it on a website (`src/components/SeeOnSite.tsx`, `src/lib/siteColours.ts`)

A button that opens the sample website with these colours or fonts on it. Hand it CSS, or a font file.

```tsx
<SeeOnSite from="palette" text={paletteCssVars(colours)} />
```

## Showing a photo before working on it (`src/lib/image/usePreviewUrl.ts`)

An `<img>` cannot show HEIC in most browsers. `const { url, failed } = usePreviewUrl(file)` decodes such a photo first
and cleans up after itself.

## Smaller pictures, print size and file size (`src/lib/image`)

- **Compress or resize.** `compressInWorker(file, options)` (`workerClient.ts`) takes a size, a `percent`, `fit: 'pad'`, a
  `maxBytes`, a `minBytes`, a `dpi` and, for PNG, `colours`. Read the result: `blob.type` is the format really made
  (`instead` names one the browser could not make), `cutFrom` is the size before pixels were given up, and `stopped` says
  that an animation lost its movement. `cutPixels: false` keeps the size and may stay over the limit.
- **Draw a photo much smaller** with `drawSmooth(ctx, source, from, to)` (`resample.ts`), not `drawImage`: fine lines
  do not turn into ripples.
- **PNG files.** `packPng(pixels, colours?)` (`pngPack.ts`) writes one far smaller than a canvas does. Without `colours`
  every pixel stays the same. It takes seconds for a big photo, so call it in a worker.
- **DPI and a smallest file size.** `withDpi(bytes, dpi)`, `dpiOf(bytes)` and `withFiller(bytes, size)` (`fileMarks.ts`) work
  on a finished JPEG or PNG and give null for WebP.
- **Does it move?** `fileMoves(file)` (`animated.ts`) for GIF, WebP, PNG and AVIF.
- **Exam and ID sizes** are in `formPresets.ts`, each with the notice it came from. Change `CHECKED` when you check them.

## What a photo says about itself (`src/lib/exif.ts`)

`readMetadata(file)` gives the tags, the location, `notes` (who, caption, rights), `credentials` and `ai`. `stripMetadata(file,
keep?)` makes the clean copy, without re-encoding for every common format, and refuses rather than leave a location in.
`src/tools/exif/PhotoTags.tsx` is the whole screen, shared by both metadata tools.

## Reading, changing and writing GIFs (`src/lib/gifDecode.ts`, `src/lib/gifEdit.ts`, `src/lib/gif.ts`)

`openGif` and `makeGif` in `src/lib/gifJobs.ts` do the work in a worker, with progress and an `AbortSignal`. `editGif`
stores only the part of each frame that changed. `GifWriter.addPatch` writes such a part, with colours of its own if it
needs them. To write whole frames one at a time and have that done for you, use `GifDeltaWriter` (`src/lib/gifDelta.ts`),
which can also give up some detail for a smaller file.

## Making and opening any animation (`src/lib/animJobs.ts`, `src/lib/animFrames.ts`)

`makeAnimation(job, draw, signal, onProgress)` makes a GIF, WebP or PNG in a worker. It asks `draw(index)` for the pixels
of one frame at a time, so a long animation needs little memory. Check `canMakeWebp()` first: Safari cannot.
`openAnimation(file, most, signal)` gives every frame of a moving GIF, WebP or PNG as a PNG file with its delay, or null
for a still picture. `readApng` and `readAnimatedWebp` only take the file apart.

## Boxes that take only good values (`src/components/WholeInput.tsx`, `src/components/HexInput.tsx`)

`WholeInput` is a whole number between two limits, `HexInput` a colour as `#rrggbb`. Half-typed text stays in the box and
is marked, and the setting keeps its last good value. `useTyped(value, read)` (`src/lib/useTyped.ts`) does the same for
any other box.

## Office files, books and e-mail (`src/lib/office.ts`, `src/lib/exactPages.ts`, `src/lib/docPdf.ts`)

`fileToBlocks(file, language)` reads any file in `OFFICE_ACCEPT` into `DocBlock[]` (`src/lib/docBlocks.ts`): Word,
OpenDocument, RTF, Excel, CSV, EPUB, e-mail, Markdown, HTML and text. `lost` counts what did not come along, and
`lostNotes(lost, language)` in `src/lib/officeNotes.ts` says it in words. Slides also come back as a `deck`. Problems are
an `OfficeError`, with the Hindi words in `hi`.

- `documentToPdf(blocks, options)` writes a tidy PDF. `direction: 'auto'` turns pages with wide tables sideways,
  `wide: 'split'` puts the columns that do not fit on pages of their own, and header rows are repeated.
- `openWordPages(bytes)` and `openSlidePages(deck)` in `exactPages.ts` lay the pages out as the file does. `pageCanvas`
  draws one for a preview and `exactPdf` saves them all. Call `close()` when done.
- `src/lib/docxTidy.ts` rewrites the XML of a Word file before it is laid out, so that sections, page breaks, content
  controls and footnote numbers come out as in Word. `layoutDocx` does this for every caller.
- `sheetsToPdf` in `src/lib/pagePdf.ts` turns any laid-out HTML pages into a PDF with text that can be selected and links
  that work. An error thrown from `onProgress` stops it.

## A tool for one kind of picture (`endings` in the catalogue)

`accepts: ['image']` offers a tool for every picture. Add `endings: ['gif']` when it opens only that format, so Send to
does not offer it for the rest.

## The answer in sight on a phone (`src/components/Peek.tsx`)

When the settings push the result off a phone's screen, `PeekBar` keeps the main number at the top while they are being
changed. Pressing it goes to the element with `data-result`. Wide screens do not show it.

```tsx
<PeekArea className="split">
  <section className="panel"><PeekBar /> …settings…</section>
  <section className="panel" data-result>
    <Peek label={L('Monthly EMI', 'मासिक EMI')}>{show(emi)}</Peek> …result…
  </section>
</PeekArea>
```

What `Peek` says is also read out by screen readers, so the results need no `aria-live`. Pass `silent` to `PeekArea` when
they have one.

## Timers that go on in the background (`src/lib/timers.ts`, `src/lib/timerEngine.ts`, `src/app/TimerDock.tsx`)

`timers.ts` holds the state and the rules, with no clock in it: a running timer is the moment it ends, and
`advance(state, now)` says what is over. `timerEngine.ts` keeps the state in this browser, wakes on time with a worker
(also in a hidden tab), and makes the sound in one open tab only. `TimerDock` shows the chip in the top bar and the
alert with Stop on every page. The alert moves into an open `Dialog` or whatever is in full screen, since the browser lets
nobody press anything outside of those.

```ts
const { state } = useTimers()
changeTimers(startTimer(id, Date.now()))
```

`calendarPdf` in `src/lib/calendarPdf.ts` draws a month or a year on A4, and `marksOf` in `src/lib/month.ts` gives the
holidays and own days of a year by month.

## Money calculators (`src/tools/finance`)

`NumberBox` is a number typed with commas or Hindi digits, with an optional slider. `useMoney(code)` writes amounts:
paise and cents where people use them. `Panels`, `Stat`, `YearBars` and `ScheduleTable` (copy and CSV) draw the rest. A sum
that cannot be done throws `MoneyError(english, hindi)` from `src/lib/moneyError.ts`, and `attempt` hands it back. Tax rules
are in `src/lib/tax.ts` and official savings rates in `src/lib/savings.ts`, each with the day they were last checked.
