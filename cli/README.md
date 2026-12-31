# BitKit on the command line

The JSON, CSV, encoding, hash and PDF jobs from [BitKit](https://bitkit.pages.dev), for a terminal or a script. It runs the same code as the site. It has no server, sends nothing anywhere, and never checks for updates.

It needs [Node.js](https://nodejs.org) 20 or newer.

## Get it

It is not in the npm registry yet. Build it from the source code:

```sh
git clone https://github.com/Akashkunwar/bitkit.git
cd bitkit
npm install
npm run cli
npm install --global ./cli
```

After that, `bitkit` works in every folder. Without the last step, use `node cli/dist/bitkit.mjs`.

## How it works

- Name a file, or pipe something in: `cat data.json | bitkit json format`.
- The result goes to the screen or the next program. `-o name` puts it in a file, and `-o -` is the screen again.
- A file that is already there is never replaced unless you add `--force`.
- `bitkit pdf --help` lists the jobs in a group, and `bitkit pdf split --help` shows the options of one.
- Messages come in Hindi when the computer is set to Hindi, or with `--lang hi`.
- It ends with code 0 when the job is done, 1 when it failed or a check found something, and 2 when the command was typed wrongly.

## JSON

```sh
bitkit json format data.json              # spaces and lines; --indent 4 or tab, --sort for keys in order
bitkit json minify data.json -o small.json
bitkit json check data.json               # says the line where it breaks
bitkit json get '$.users[*].name' data.json --raw
bitkit json flatten data.json             # {"user.name": "Asha"}
bitkit json unflatten flat.json
```

Long numbers keep every digit.

## CSV

```sh
bitkit csv to-json people.csv             # --types turns 12.5 and true into numbers and true or false
bitkit csv from-json people.json --delimiter semicolon
bitkit csv tidy people.csv --unique       # trims cells, drops empty and repeated rows
bitkit csv check people.csv               # broken rows, repeated headers, odd cells
```

Commas, semicolons, tabs and pipes are told apart by themselves, and old encodings such as the one Excel uses are read correctly. Cells such as 007 stay text.

## JSON, YAML and TOML

```sh
bitkit convert settings.yaml --to json    # --from if the old format is not recognised
```

## Encoding and fingerprints

```sh
bitkit encode base64 photo.png            # also base64url, hex and url
bitkit decode base64 photo.txt -o photo.png
bitkit encode url --text 'tea & cake'
bitkit hash *.zip                         # sha256; --algo md5 and others
bitkit hash setup.zip --expect ba7816bf8f01cfea...
```

SHA-1, MD5 and CRC-32 are there to compare with old lists. They do not protect against somebody who wants to fool you.

## PDF

```sh
bitkit pdf info report.pdf                # pages, sizes, title and more, as JSON
bitkit pdf merge cover.pdf report.pdf -o all.pdf
bitkit pdf keep 1-3,5 report.pdf -o short.pdf
bitkit pdf remove 2 report.pdf -o rest.pdf
bitkit pdf rotate 90 report.pdf --pages 4 -o turned.pdf
bitkit pdf split report.pdf --every 10    # report-1-10.pdf, report-11-20.pdf ...
```

With `pdf split`, `-o` gives the first part of the new names.

A locked PDF opens with `--password`. Other programs on the same computer can see a command while it runs, so use this only on your own computer. The new file has no password.

## Licence

MIT, like BitKit. `dist/THIRD-PARTY.txt` names the packages inside and their terms.
