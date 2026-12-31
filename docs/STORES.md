# App stores

Everything for Google Play and the Microsoft Store that can be made ahead of time. The rest needs an account, a fee and somebody’s name, so it is for the owner.

```sh
npm run stores
```

writes to `stores/out`:

- the title, short text and full text in English and Hindi, from [`stores/listing.ts`](../stores/listing.ts)
- the picture at the top of the Play page (1024 x 500), phone pictures (1080 x 1920) and computer pictures (1920 x 1080), drawn from `public/screenshots` and `stores/screenshots-hi`
- the icon (512 x 512)
- `twa-manifest.json`, the settings for the Android app, once the app has a name in [`stores/config.ts`](../stores/config.ts)

The pictures show the app as it was when `public/screenshots` and `stores/screenshots-hi` (the app in Hindi) were last taken. Take those again first if the look has changed: `npm run build && node scripts/take-screenshots.mjs` makes both.

## Before you start

- The site is published at its final address (`scripts/site.mjs`). Both apps open that address. An app made for one address cannot be moved to another without an update.
- `operator` and `contactEmail` in [`src/content/site.ts`](../src/content/site.ts) are filled in. Both stores show a contact address to everybody.

## Google Play

The app is a Trusted Web Activity: the site in the phone’s browser engine, without the address bar. It updates itself when the site does.

1. Open a developer account in the [Play Console](https://play.google.com/console). It has a one-time fee and checks who you are. A personal account made after 13 November 2023 must first run a closed test with at least 12 people for 14 days in a row.
2. Choose the name of the app inside Play, such as `dev.pages.bitkit`, and write it in `stores/config.ts` as `packageId`. It can never be changed.
3. Run `npm run stores`. Copy `stores/out/twa-manifest.json` into an empty folder outside this repository.
4. In that folder, run `npx @bubblewrap/cli update` and then `npx @bubblewrap/cli build`. The first run offers to fetch the Java and Android tools, and asks for a password for a new signing key. **Keep the key file and the password somewhere safe, and out of the repository.** `.gitignore` already leaves out `*.keystore`.
5. Upload the `.aab` file to a closed test in the Play Console.
6. Copy the SHA-256 fingerprint of the app signing key from the Play Console (App integrity), and the one of your own key from `npx @bubblewrap/cli fingerprint list`. Put both in `fingerprints` in `stores/config.ts` and publish the site. The build then writes `/.well-known/assetlinks.json`. Until it is online, the app shows an address bar.
7. Fill in the store page with the files from `stores/out`.

For each later upload, raise `versionCode` by one.

Answers for the forms:

| Question | Answer |
| --- | --- |
| Category | Tools |
| Privacy policy | https://bitkit.pages.dev/privacy |
| Ads | No |
| Does the app collect or share user data? | BitKit itself collects none. Read the form’s own meaning of “collect” before you answer: the web host keeps ordinary request logs, as the privacy page says. |
| Account needed | No |
| Content rating | Answer for a tool with simple games. No chat, no purchases, no gambling with money. |
| Notifications | Optional. Only the timers use them, on the device, after the user turns them on. No push messages. |

## Microsoft Store

1. Open an account in the [Partner Center](https://partner.microsoft.com/dashboard) and reserve the name BitKit.
2. Under Product identity, note the package ID, the publisher ID and the publisher name.
3. On [PWABuilder](https://www.pwabuilder.com), enter `https://bitkit.pages.dev`, choose **Package for stores** and then Windows, and type those three.
4. Upload the package it makes to the Partner Center. The texts and the computer pictures from `stores/out` fit there too.

## Afterwards

Move “BitKit in the app stores” from [`src/content/roadmap.ts`](../src/content/roadmap.ts) to `changes.ts`, and add the store links to the README.

Not tried yet, because each needs the owner’s account or key: building the Android package, and the store review.
