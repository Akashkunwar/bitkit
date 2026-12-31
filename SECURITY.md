# Security

Thank you for looking. BitKit promises that files stay on the visitor's device, so a hole that breaks that promise matters more than any other.

## Report a problem in private

1. Open [a private report](https://github.com/Akashkunwar/bitkit/security/advisories/new) on GitHub. Only the people who look after BitKit can read it. You need a free GitHub account.
2. If GitHub does not show that form, open [an ordinary issue](https://github.com/Akashkunwar/bitkit/issues/new?title=Security%3A+please+contact+me) that says only that you have found a security problem. Leave out every detail: issues are public. You will be asked to continue in private.

The current contact is also in [`/.well-known/security.txt`](https://bitkit.pages.dev/.well-known/security.txt) on the site.

Please say:

- what someone could do with the problem, and to whom
- the steps to see it, or a small file or link that shows it (use made-up data, never somebody's real file)
- the address of the tool, your browser and its version

## What counts

- A file, note, password or key leaving the device, or readable by another site
- Code in an opened file (HTML, SVG, Markdown, PDF, Word, a ZIP) that runs in the page, or leaves the frame meant to hold it
- A “redacted”, “cleaned” or “locked” file that still gives up what was hidden
- Encryption, passwords or random numbers that are weaker than the tool says
- The browser extension reading more than the item you picked
- An outside connection that is missing from [the privacy page](https://bitkit.pages.dev/privacy)

These are known and written down, so they are not security problems: code you run in the playground can contact the addresses in it, a watermark can be removed, and PDF limits on printing or copying are only a request. See [Privacy and limitations](docs/PRIVACY_AND_LIMITATIONS.md).

## What happens next

BitKit is a small open source project and pays no rewards. Reports are read by people, and serious ones come first. When a fix is out, you will be named in the advisory if you want to be. Please give us a fair chance to fix the problem before you write about it in public.

Test only on your own device, with your own files or on your own copy. Please do not run load tests or scanners against the public site.

## Versions

Only the version on the site and the newest code on the `main` branch are repaired. If you run your own copy, update it first.
