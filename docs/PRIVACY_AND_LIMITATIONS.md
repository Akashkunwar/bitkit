# Privacy and Limitations

## What stays private

Your files are never uploaded. BitKit has no server for them: pictures, documents, and notes are opened, changed, and saved in your browser. There are no accounts and no analytics.

That does not mean BitKit never connects to anyone. A few tools download a model from another company, your browser's speech features can send sound or text to its maker, and code or HTML you run can load what it names. Every case is listed under *Outside connections*, and each of those tools says so under its title.

You can check this. The privacy page has a three-step test (open a tool, go offline, use it) and a live count of the requests this page has made to other sites. The count comes from the browser's own list of requests, read by `src/lib/outsideRequests.ts`. It cannot see requests made inside the frames of the code playground and the HTML preview, or by the browser's speech service, and the page says so. The network panel of your browser shows everything.

## Hosting

The public site is kept on Cloudflare. Like any host, it sees normal web requests: the IP address, the browser version, the time, and the page or app file asked for. BitKit adds no log, counter, or cookie of its own. Anyone who runs a copy at another address decides who hosts it.

## Permissions

- **Clipboard read** happens only on paste (or an explicit paste button) while the page is focused. HTTPS is required.
- **Camera, microphone, and screen capture** are requested only by the tools that need them, after a click. The privacy page names each tool, from `PERMISSIONS` in `src/content/privacy.ts`, and `src/test/privacyPage.test.ts` fails when a tool asks for something the list does not say. BitKit keeps captured media in this tab. Dictation is the exception to know about: the browser may send that sound to its maker (see *Outside connections*).
- **Board games with a friend elsewhere** put the whole game in the part of the link after `#`, which browsers do not send to a server. Live play joins the two devices directly on the same network (WebRTC with no STUN or TURN server), so only the friend's device sees the moves and the local address. It does not reach across the internet.
- **Tilt of the device** is read only by the game Sky Bounce, when you choose to steer by tilting.
- **A colour from the screen** (the browser's eyedropper) gives BitKit one colour value, not a picture.
- **Device check** reads key, pointer, and gamepad events in the tab, and plays a test tone when you press play. It does not record them. Fullscreen is requested only if you choose it on the screen test. The microphone check is in Sensors.
- **Messages from the browser** (notifications) are asked for only when you turn them on in the settings of Timers. Your own browser shows them when a timer ends. BitKit has no push server.
- **Location, contacts, Bluetooth, and USB devices** are never requested.
- **Downloads** use the browser download UI. The site cannot silently write to an arbitrary folder.
- **Directory access** (optional) uses the File System Access API. You pick a folder; permission can be revoked in the browser.

## Storage

Notes, to-do lists, boards, habits, Pomodoro tasks and focus time, favorites, recents, and preferences are stored in IndexedDB under this origin. Earlier versions of a note are kept with it, and a deleted note stays for 30 days unless you delete it for good. The first time you save one of these, or a 2FA key, the browser is asked to keep the data when space runs low. Text typed into some tools is also kept in the tab's session storage, so a refresh does not lose it, and so is how far down each page you were. The browser clears that when the tab closes. The PDF editor keeps a signature or initials only after you tick the box for it, and each one can be removed there. PDF forms keeps your answers for 90 days, for up to 20 forms, only while its box for that is ticked. It never keeps the PDF or a password field, and unticking the box deletes what was kept.

**Recent results** is off until you switch it on at `/recent-results`. Finished files and text are then kept in this browser for 24 hours, in a database of their own that is never part of a backup. Old ones are deleted while BitKit is open, or the next time it opens. Results of the tools for passwords, keys, login codes, file and PDF locks, health and period dates are never kept, nor is the text of a Wi-Fi QR code. Switching it off deletes everything in it.

A list of tools you share is a link with the name you gave it and the names of the tools. They stand after the `#`, a part of the address that browsers do not send to the server.

Authenticator keys are stored as they are until you set a passphrase in the tool. They are then encrypted with AES-256-GCM under a key made from the passphrase (PBKDF2, 600,000 rounds). Only how many accounts there are can be read without it. The key is held by the open page, dropped after five minutes without use, and saved nowhere, so a forgotten passphrase cannot be recovered.

A link to a pipeline holds its name, steps, settings and reminders after the `#`. It never holds files or passwords.

A plain backup file from Data & settings can be opened by anyone who has it. Authenticator keys, business bank details, invoice and business drafts, saved signatures, kept form answers, cycle dates, and remembered body details are left out of it unless you tick a box. A backup with a password is encrypted and holds everything.

This is **not a backup**. Browsers can evict storage when disk is low, when you clear site data, or when you use private browsing. Make a backup in Data & settings regularly. BitKit shows when the last one was made and can remind you once a month.

## Clipboard and downloads

A normal website cannot:

- Intercept Ctrl/Cmd+V while another app is focused.
- Force a file into a specific path without a user gesture and, for folders, an explicit picker.

Paste-to-download therefore requires the BitKit tab to be focused. Auto-download still uses the browser’s download behavior (typically the Downloads folder, possibly with a Save dialog depending on settings).

## Images and memory

Very large images (tens of megabytes, huge pixel dimensions) may fail on mobile because of canvas size and RAM limits. The compressor downscales in stages and surfaces a clear error instead of hanging.

HEIC/HEIF uses the browser decoder first. If that fails, the first HEIC file loads a decoder that is bundled with the app (`heic-to`, LGPL-3.0). The photo is converted in the tab. The decoder chunk is not precached for every visitor.

Speech-to-text uses the browser’s recognizer, which can send the audio to the browser vendor. BitKit does not receive or store it, and the tool says so before listening starts. Text-to-speech sends the text only to a device voice marked “online”, and only after you say yes to that voice. The natural voice downloads its model once; the text stays in the tab.

A short video can be exported as a GIF (about 8 seconds, 10 frames per second). Longer clips are cut.

Canvas re-encoding **strips** most metadata (EXIF, ICC). That is a side effect of re-encoding, not a provenance-evasion feature.

Image metadata and Strip metadata read JPEG, PNG, WebP, HEIC, AVIF, JPEG XL, and TIFF. For any other format they say the tags cannot be read instead of reporting that no location was found. JPEG, PNG, WebP, HEIC, AVIF, and JPEG XL are cleaned without re-encoding: only the parts needed to draw the picture are copied, anything stored after its end (motion clips, second photos) is left out, and a rotated photo keeps its Orientation tag and nothing else. In a HEIC or AVIF the removed parts are overwritten with zeros in place, so the file keeps its size. One built in an unusual way, and any other format, becomes a new PNG. People can choose to keep the credit and copyright, the caption, the note that AI was used, or the Content Credentials; the location goes in every case, and the copy is read back to check. Content Credentials are shown as the file states them. BitKit does not check their signature, and kept ones no longer match the changed file. Resize & compress applies the same cleaning when it keeps an original that encoding again would only make bigger.

## Outside connections

Any company contacted sees what every website sees: your IP address, your browser version, and usually BitKit’s web address. This is the full list. The privacy page in the app is drawn from `src/lib/outsideConnections.ts`, and `src/test/outsideConnections.test.ts` fails when the code names a host that is missing from it.

| Feature | Connects to | What is sent | When |
| --- | --- | --- | --- |
| Remove background, Object or product (U2-Net small) | `huggingface.co`, which redirects to a download server under `hf.co` | A request for the model. The engine comes from BitKit itself. Never the photo. | First cutout after you allow the download |
| Remove background, Person (MediaPipe) | `storage.googleapis.com` | A request for the model. The engine comes from BitKit itself. Never the photo. | First cutout after you allow the download |
| Transcribe audio & video (OpenAI’s Whisper) | `huggingface.co`, which redirects to a download server under `hf.co` | A request for the model you chose. The engine comes from BitKit itself. Never the recording or its words. | First use of each model, after you allow the download |
| Natural voice | `huggingface.co`, which redirects to a download server under `hf.co`, and `cdn.jsdelivr.net` | A request for the voice and pronunciation files. The engine comes from BitKit itself. Never the text. | First play after you allow the download |
| Vocal remover, trained model (Spleeter) | `huggingface.co`, which redirects to a download server under `hf.co` | A request for the model. The engine comes from BitKit itself. Never the song. | First split after you allow the download |
| Dictation (speech to text) | The browser’s maker. The browser chooses the address. | Can include the sound from the microphone | While listening |
| Device voices marked “online” | The company that provides the voice | The text being read | When you play it, after you say yes to that voice. The answer is kept for each voice and can be taken back. |
| Code playground | Any address in the code | Whatever the code sends. It runs in a sandbox that cannot read BitKit’s storage. | Each time the preview runs |
| Code playground, “Look at HTML safely” | Any address in the HTML that a picture, font or style comes from | A request for each one. Scripts, video and embedded pages stay off. | After you press “Load remote images” |
| Links you open | The site the link points to | Everything written in the link | When you press it |
| Exchange rate | `api.frankfurter.dev` | The codes of the two currencies, such as USD and INR. Never the amount. | When you press “Fetch the latest rate” |
| Report a problem, Suggest a tool, and links to the source code | `github.com` | For a report: the words you wrote, the tool's name, the window size, and the browser version. After a crash, also the error message with its place in the code. Public only if you submit the form. | When you press it |
| “Send to BitKit” extension | The site the picture or PDF is on | One more request for that file, with that site’s cookies | When you choose to send a picture or open a PDF. The browser asks first if the file is on another site. |
| Loading BitKit | `bitkit.pages.dev` (Cloudflare), or whoever hosts the copy you use | A request for the page and app files | On open, reload, first use of some tools, and update |
| BitKit calculators on other websites | `bitkit.pages.dev` (Cloudflare) | A request for the calculator, with the address of the website it is on. Never the numbers typed into it. | When a page with a calculator is opened |

Each engine asks for its own permission and names its size first. The answer can be taken back in Data & settings, which also deletes the files. OCR and all engine code come from BitKit itself. Files from the hosts above are named by an exact version, checked against their size and SHA-256 before use, and kept in the browser, so later use works offline.

Diagrams are drawn in a sealed frame that can load nothing but BitKit's own code, so a pasted diagram cannot contact anyone. Pictures and styles from other sites are left out of the drawing.

If BitKit is installed and its site data is then cleared, there is no service worker to catch files sent from the phone’s share menu until BitKit is opened once. The browser posts a file shared before that to the host, and no code in a web page can stop it. Two things make this rare and harmless: an installed BitKit asks the browser to keep its storage, so it is not cleared to free space, and the host answers with a redirect without reading the file. BitKit then says what happened.

## Provenance and AI watermarks (unsupported)

BitKit does **not** remove SynthID, C2PA Content Credentials, or other provenance watermarks, and it does not help images evade AI detectors.

SynthID embeds a signal in pixels and is designed to survive cropping, filters, and lossy compression. Adding a transparent overlay does not reliably hide it. Offering that as a product feature would be misleading and is out of scope.

Photo editor is for legitimate visual edits (crop, color, resize, overlays) and optional **viewing** of remaining file metadata. If you use AI-assisted assets in marketing, label them appropriately.

## PDF output

Markdown to PDF offers three routes, and says which is which in the tool:

- **Download PDF (exact look)** renders the themed preview itself into page images, then wraps them in a PDF. Every script, emoji, table, and code block comes out exactly as previewed, with header, footer, and page numbers. The trade-off is that the text is part of the picture: it cannot be selected or searched, and files are larger.
- **Print → Save as PDF** uses the same theme through `@page` rules, so text stays selectable and searchable. Running headers and "Page n of N" rely on CSS page margin boxes, which Chromium 131+ supports; other browsers print the pages without them. Layout can differ slightly by browser.
- **Text engine** draws a plain layout with selectable text. For Latin letters it uses the fonts built into PDF readers, which gives the smallest file. When a document holds anything else, such as Hindi, the browser's own fonts draw the pages and the words are laid over them invisibly, so they can still be selected and searched. The tool says so first, because the file is larger.

Fonts in exported page images are system fonts on purpose — a web font does not load inside the SVG image the renderer draws through.

## Word to image

Word files are laid out in the tab by docx-preview, which reproduces fonts, colours, tables, images, headers, and footers, and follows the page breaks Word recorded when it last saved the file. It is not Word's layout engine: fonts the document names but this device lacks are substituted, and a file saved by another program (which records no page breaks) is paginated here instead — overflowing content is cut onto the next page at the nearest blank line of pixels, never through a line of text. The exact-look PDF from this tool has the same image-based trade-off as above.

## Text to speech

Device voices are the ones the browser provides. Most are on-device, but some browsers also list "online" voices that send the text to the browser vendor's speech service. BitKit labels those. It starts with an on-device voice, and falls back to an online one only when the chosen language has no other. Device voices often sound flat.

Natural voices run a small speech model in the tab (Paradee, distilled from Kokoro). The first time you allow it, the page downloads the model from Hugging Face, pronunciation files from jsDelivr, and the ONNX runtime from BitKit itself: about 30 MB. English also downloads a pronunciation dictionary. The text is not uploaded. After that the files can be reused offline. English, Hindi, French, and Spanish each have their own voice; other languages stay on the device voices.

## Office file conversion

Word, PowerPoint, Excel, OpenDocument (`.odt`, `.ods`, `.odp`), and EPUB files are ZIP containers of XML; `.eml` and `.rtf` are text. BitKit reads them directly in the tab — there is no conversion service and nothing is uploaded — which also fixes the ceiling on fidelity.

A Word file has two looks. **Clean text** carries text, heading levels, bold and italic, lists, tables, pictures, links, text boxes, footnotes, and page breaks; it drops headers and footers, columns, fonts, and colour. **Like the original** draws the pages as Word lays them out, fonts and headers included, with a hidden layer of text so it can be searched. A font this device lacks is replaced, so lines can break differently.

A presentation becomes one page per slide with its text boxes, pictures, shapes, and tables. Charts are redrawn from their numbers in a simpler style. SmartArt, animations, shadows, and other effects are lost. A spreadsheet becomes tables that show dates, currency, and percentages as the sheet does; its charts, colours, and merged cells are lost, and hidden rows, columns, and sheets are left out. Pictures that a file only links to on the web are never fetched. The tool lists what was lost from the file in front of you. Legacy `.doc`, `.ppt`, and `.xls` (the pre-2007 binary formats) are not readable; re-save them as the modern format first.

The one-click PDF export draws Latin text with the fonts built into PDF readers. Those fonts have no Devanagari, Greek, Cyrillic, or Chinese letters, and no ₹. The tool detects such characters, tells you which, and has the browser draw the pages with its own fonts instead. The words are laid over the page invisibly, so they can still be selected and searched. The only cost is a larger file.

## PDF to Word and text

A PDF stores positioned glyphs, not paragraphs. Structure is therefore *inferred*: lines from y positions, paragraphs from the leading between them, headings from type size, lists from the leading character, and tables from columns that line up across consecutive rows. It reconstructs the words reliably and the structure usually; it never recovers the original Word file.

A scanned PDF has no text layer at all. The tool detects that and says so instead of handing back an empty document. **OCR** reads such a PDF, in 16 languages, and can save it with the words behind the pages. It reads print, not handwriting, and can misread a digit, so numbers need checking.

## PDF passwords

**PDF password** locks a PDF with AES-256, changes or removes a password you know, and can limit printing, copying, or editing. The work is done in the browser and the password is not stored.

- It does not guess or crack passwords. Without the password nobody can open the file, BitKit included.
- Only the password that opens the file keeps people out. The limits on printing, copying, and editing are a request that PDF readers may ignore, and other software can remove them.
- PDF readers from before about 2010 may not support AES-256.

Tools that copy or mark pages leave a locked PDF alone and say that it is locked. Take the password off with PDF password first.

## PDF watermarks are not protection

The watermark, page numbers, and running heads are drawn over the existing page content. The original text stays selectable, and the marks can be removed by anyone with a PDF editor. Treat a watermark as a label, not as a security control. To keep people out, use a password.

## PDF rendering engine

Every tool that draws PDF pages (PDF editor, PDF to images, Compress PDF, PDF to Word) loads pdf.js's *legacy* build. The modern build calls very new JavaScript built-ins and failed to render pages in current Safari, Firefox ESR, and slightly older Chromium; the legacy build ships the polyfills.

Scans stored as JPEG 2000, JBIG2, or fax pictures need small decoder files, which are part of the site and kept for offline use. If a picture on a page still cannot be read, Compress PDF keeps that page as it was and says so, and PDF to images leaves it out and says so.

## ZIP archives

A ZIP can be stored or deflated. Stored costs nothing for JPEGs, PNGs, PDFs, and MP4s, because those are already compressed. Deflate shrinks text and code. A `.tar.gz` is the same idea for people who need that container.

Reading handles stored and deflated ZIPs, and gzip-compressed tar. Encrypted ZIPs, `.rar`, and `.7z` are not supported. Tar names longer than 100 bytes are refused rather than truncated.

## Results are estimates

Loan, tax, salary, health, and blood alcohol results are estimates, and templates for agreements and policies are a starting point. None of it is professional advice. The [terms](../src/content/terms.ts) say so, and the tools link to them.

## Offline

After the first successful load, the service worker serves the app shell and JS chunks from cache. Opening the site for the first time still needs a network connection, and a tool that downloads an engine needs one until it has done so once.
