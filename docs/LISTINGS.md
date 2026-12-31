# Listings

Texts for places where people look for private tools. The owner submits them, because each needs an account. Check the counts first: they are in the [README](../README.md#tools).

## Before you submit

- The site is published at its final address (`scripts/site.mjs`).
- `operator` and `contactEmail` in [`src/content/site.ts`](../src/content/site.ts) are filled in. Reviewers look for who runs a service.
- The version online is the one described here. Reviewers open the privacy page and the network panel.
- The source code is public and its licence file is in place.

## awesome-privacy

[github.com/Lissy93/awesome-privacy](https://github.com/Lissy93/awesome-privacy) keeps its list in `awesome-privacy.yml`. The README there is written from that file, so change only the YAML. Read its contributing guide first: the form changes now and then, and it asks for one service per pull request and for you to say that you are the author.

Suggested section: the one for utilities or online tools. Entry:

```yaml
- name: BitKit
  url: https://bitkit.pages.dev
  github: Akashkunwar/bitkit
  icon: https://bitkit.pages.dev/icon-192.png
  openSource: true
  description: |
    Free tools and games that run in the browser: join, shrink, sign and lock
    PDFs, resize and clean photos, edit sound and video, and format or encode
    data. Files are never uploaded. There is no account and no tracker, and most
    tools work offline. A few tools download a model from another host after
    asking, such as background cutout. Each connection is listed on the
    privacy page. English and Hindi. It can also be self-hosted.
```

Pull request title: `Add BitKit`

Pull request text:

```text
BitKit is a set of browser tools for files, text and numbers. I am its author.

- Files are processed on the device and never uploaded.
- No account, ads, analytics or cookies.
- Open source (MIT): https://github.com/Akashkunwar/bitkit
- Every outside connection, with its host and what it receives:
  https://bitkit.pages.dev/privacy

What to know: background cutout, the natural voice and transcription download
a model from another host after the visitor allows it. The visitor's file or
text is not sent.
```

## AlternativeTo

[alternativeto.net](https://alternativeto.net) asks for an account, then **Add an app**. New entries are read by a person before they appear.

| Field | Text |
| --- | --- |
| Name | BitKit |
| Address | https://bitkit.pages.dev |
| Short description | Free tools for PDFs, photos, sound, data and more that run in your browser. Your files are never uploaded. |
| Licence | Open source, MIT. Free. |
| Platforms | Online, Self-Hosted, and the installable web app |
| Categories | Office & Productivity, File Management |
| Features | No registration, works offline, ad-free, no tracking, dark mode, PDF merging, PDF compression, image compression, image resizer, QR code generator |
| Alternative to | iLovePDF, Smallpdf, TinyPNG, IT-Tools, CyberChef, Stirling PDF |

Long description:

```text
BitKit is a free set of small tools and games that run in your browser. You open a file, change it and save the result. It is never uploaded, because there is no server to upload it to.

- PDF: join, split, shrink, sign, lock, fill in forms, and convert to and from Word, pictures and text
- Pictures: resize to an exact size in KB, convert, crop, remove a background, hide private parts, and remove the location
- Sound and video: trim, convert, record, and make subtitles
- Everyday: calculators, unit and time conversion, QR codes, invoices, timers and passwords
- Developers: JSON, regular expressions, encoding, hashes, tokens and test data
- More than 60 games, from Sudoku to Solitaire

There is no account, no advertising and no tracking. Most tools work offline after the first visit. It is in English and Hindi, and you can run your own copy with Docker.

A few tools, such as background cutout, download a model from another host after asking you. The privacy page lists every one.
```

## Browser extension stores

The extension is ready to submit. Each store needs an account, so this part is for the owner.

1. Publish the site first. The extension sends things to `https://bitkit.pages.dev/share`, and reviewers try it.
2. Run `npm run extension -- ~/Desktop/bitkit-extension`. It writes one ZIP for Chrome and Edge and one for Firefox.
3. Take two or three screenshots at 1280 x 800: the right-click menu on a page, the pop-up with a search, and the page in BitKit after sending a picture.

| Store | Where | What it asks for |
| --- | --- | --- |
| Chrome Web Store | [chrome.google.com/webstore/devconsole](https://chrome.google.com/webstore/devconsole) | A developer account with a one-time fee, and the `chrome-edge` ZIP |
| Edge Add-ons | [partner.microsoft.com/dashboard/microsoftedge](https://partner.microsoft.com/dashboard/microsoftedge) | A free account and the same ZIP |
| Firefox Add-ons | [addons.mozilla.org/developers](https://addons.mozilla.org/developers/) | A free account and the `firefox` ZIP |

After it is accepted, change “The extension in browser stores” in [`src/content/roadmap.ts`](../src/content/roadmap.ts) and the extension line in the README.

| Field | Text |
| --- | --- |
| Name | Send to BitKit |
| Category | Tools (Chrome), Productivity (Edge), Other (Firefox) |
| Short description | Send text, a picture, a link or a PDF from a page to BitKit, and find any of its tools. |
| Privacy policy | https://bitkit.pages.dev/privacy |
| Single purpose | Opens something the user picks on a web page, or a tool the user looks up, in the BitKit web app. |
| Remote code | No |
| Data collected | None. Tick nothing in the data form. |

Description:

```text
BitKit is a free set of small tools for PDFs, pictures, text and data that run in your browser. This extension gets things there in one step.

- Right-click some text, a picture, or a link to a PDF, and choose BitKit
- Make a QR code of the page or link you are on
- Press the button in the toolbar, or type "bitkit" and a space in the address bar, to find a tool

The extension does nothing until you choose something. It cannot read your pages in the background. If a picture is kept on another site, your browser asks you first. The file goes straight from your browser to the BitKit tab, is opened there on your device, and is not uploaded.

No account, no tracking, no ads. The source code is open: https://github.com/Akashkunwar/bitkit
```

Reasons for each permission, as the Chrome form asks for them:

| Permission | Reason |
| --- | --- |
| `contextMenus` | Adds the right-click items for text, pictures, links and PDFs. |
| `activeTab` | Lets the extension fetch the picture or PDF the user picked, from the page it is on, after the user picked it. |
| `scripting` | Fetches that one file inside that page, and hands it to the BitKit tab the extension has opened. |
| `storage` | Keeps the address of BitKit, for people who run their own copy, and a note of what is waiting for the new tab. |
| Host `https://bitkit.pages.dev/*` | Hands the file or text to BitKit. |
| Optional hosts | Asked for one site at a time, only when the picked file is kept on another site. Given back after that file unless the user ticks the box. |

## App stores

Google Play and the Microsoft Store have a page of their own: [STORES.md](STORES.md).

## Other places that fit

- [awesome-selfhosted](https://github.com/awesome-selfhosted/awesome-selfhosted-data), once the Docker image is published and a first release is older than four months.
- PrivacyGuides forum and r/selfhosted, as a post by the author that says so. Answer questions there yourself.

Never post reviews or votes for your own entry.
