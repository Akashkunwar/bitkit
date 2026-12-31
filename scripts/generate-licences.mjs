/**
 * Lists the open-source work BitKit is built on, for the /licences page.
 *
 * Reads the packages from package-lock.json, so adding or upgrading one cannot
 * leave the page out of date, and work that is not a package from
 * src/content/licences-extra.json. Writes:
 *   src/content/licences.json  what the page lists
 *   public/licences.txt        every licence text and copyright notice in full
 *
 * Run: npm run licences (also part of npm run assets, which every build runs)
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { format, resolveConfig } from 'prettier'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LICENCE_FILE = /(?:licen[sc]e|copying|copyright|notice)/i
const CODE_FILE = /\.(?:[cm]?[jt]sx?|map|html|json)$/i

/** The lock file misses these; each was read from the package's own licence file. */
const UNSTATED = { '@jitsi/rnnoise-wasm': 'Apache-2.0', khroma: 'MIT' }

/** Shipped inside a package, under terms of its own. */
const INSIDE = {
  '@jitsi/rnnoise-wasm': [['RNNoise', 'BSD-3-Clause', 'https://github.com/xiph/rnnoise']],
  '@mediabunny/aac-encoder': [['FFmpeg', 'LGPL-2.1-or-later', 'https://github.com/FFmpeg/FFmpeg']],
  '@mediabunny/flac-encoder': [['libFLAC', 'BSD-3-Clause', 'https://github.com/xiph/flac']],
  '@mediabunny/mp3-encoder': [['LAME', 'LGPL-2.0-or-later', 'https://lame.sourceforge.io/']],
  'heic-to': [
    ['libheif', 'LGPL-3.0', 'https://github.com/strukturag/libheif'],
    ['libde265', 'LGPL-3.0', 'https://github.com/strukturag/libde265'],
  ],
  'libarchive.js': [
    ['libarchive', 'BSD-2-Clause', 'https://github.com/libarchive/libarchive'],
    ['OpenSSL', 'OpenSSL', 'https://github.com/openssl/openssl'],
    ['bzip2', 'bzip2-1.0.6', 'https://sourceware.org/bzip2/'],
  ],
  'pdfjs-dist': [
    ['OpenJPEG', 'BSD-2-Clause', 'https://github.com/uclouvain/openjpeg'],
    ['PDFium', 'BSD-3-Clause', 'https://pdfium.googlesource.com/pdfium/'],
    ['QCMS', 'MIT', 'https://github.com/FirefoxGraphics/qcms'],
    ['Liberation Fonts', 'OFL-1.1', 'https://github.com/liberationfonts/liberation-fonts'],
  ],
}

/** Notices the package itself leaves out. */
const LEFT_OUT = {
  'libarchive.js': readFileSync(join(ROOT, 'scripts/notices/libarchive.txt'), 'utf8').trim(),
  '@jitsi/rnnoise-wasm': `RNNoise

Copyright (c) 2017, Mozilla
Copyright (c) 2007-2017, Jean-Marc Valin
Copyright (c) 2005-2017, Xiph.Org Foundation
Copyright (c) 2003-2004, Mark Borgerding

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:

- Redistributions of source code must retain the above copyright
notice, this list of conditions and the following disclaimer.

- Redistributions in binary form must reproduce the above copyright
notice, this list of conditions and the following disclaimer in the
documentation and/or other materials provided with the distribution.

- Neither the name of the Xiph.Org Foundation nor the names of its
contributors may be used to endorse or promote products derived from
this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS
\`\`AS IS'' AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT
LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR
A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE FOUNDATION
OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL,
SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT
LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY
THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT
(INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.`,
}

/** For a package whose own details lead nowhere. */
const ADDRESS = { '@mediapipe/tasks-vision': 'https://github.com/google-ai-edge/mediapipe' }

/** Type definitions and per-machine builds never reach the browser. */
const neverShipped = (name, entry) =>
  name.startsWith('@types/') || name.startsWith('@napi-rs/') || Boolean(entry.os || entry.cpu)

const MIT = `Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`

const ISC = `Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.`

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

/** Compares by character code, so the order is the same on every computer. */
const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0)

function webAddress(value) {
  const url = typeof value === 'string' ? value : (value?.url ?? '')
  const short = url.match(/^(?:github:)?([\w.-]+\/[\w.-]+)$/)
  if (short) return `https://github.com/${short[1]}`
  const web = url
    .replace(/^git\+/, '')
    .replace(/^(?:git|ssh):\/\/(?:git@)?/, 'https://')
    .replace(/^git@([^:]+):/, 'https://$1/')
    .replace(/^http:/, 'https:')
    .replace(/\.git$/, '')
  return web.startsWith('https://') ? web : ''
}

function personName(value) {
  const name = typeof value === 'string' ? value : (value?.name ?? '')
  return name.replace(/\s*[<(].*$/, '').trim()
}

function licenceFiles(folder, at = folder) {
  return readdirSync(at, { withFileTypes: true })
    .flatMap((entry) => {
      const path = join(at, entry.name)
      if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : licenceFiles(folder, path)
      return LICENCE_FILE.test(entry.name) && !CODE_FILE.test(entry.name) ? [relative(folder, path)] : []
    })
    .sort(byText)
}

/** Every package that `npm install` brings in for the app itself, with its licence texts. */
export function shippedPackages(root = ROOT) {
  const lock = readJson(join(root, 'package-lock.json'))
  const packages = []
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || entry.dev || entry.devOptional) continue
    const name = path.split('node_modules/').pop()
    if (neverShipped(name, entry)) continue
    const folder = join(root, path)
    const manifest = readJson(join(folder, 'package.json'))
    const licence = entry.license ?? UNSTATED[name]
    if (!licence)
      throw new Error(`${name} does not say which licence it uses. Read its licence file, then add it to UNSTATED.`)
    packages.push({
      name,
      version: entry.version,
      licence,
      url: ADDRESS[name] || webAddress(manifest.repository) || webAddress(manifest.homepage),
      by: personName(manifest.author),
      texts: licenceFiles(folder).map((file) => ({
        file,
        text: readFileSync(join(folder, file), 'utf8')
          .replace(/\r\n?/g, '\n')
          .replace(/[ \t]+$/gm, '')
          .trim(),
      })),
    })
  }
  return packages.sort((a, b) => byText(a.name, b.name) || byText(a.version, b.version))
}

/** One row for each name, however many versions of it are installed. */
export function listed(packages) {
  const rows = new Map()
  for (const { name, version, licence, url } of packages) {
    const inside = INSIDE[name]?.map(([part, terms, address]) => ({ name: part, licence: terms, url: address }))
    const row = rows.get(name) ?? { name, version: [], licence, url, ...(inside ? { inside } : {}) }
    if (!row.version.includes(version)) row.version.push(version)
    rows.set(name, row)
  }
  return [...rows.values()].map((row) => ({ ...row, version: row.version.join(', ') }))
}

export function fullText(packages, extra) {
  const apache = packages
    .find((item) => item.name === 'pdfjs-dist')
    ?.texts.find((item) => item.file === 'LICENSE')?.text
  const cc0 = packages.flatMap((item) => item.texts).find((item) => item.text.startsWith('CC0 1.0 Universal'))?.text
  /** For a package that names its licence but does not include the text. */
  const standard = ({ name, licence, by }) => {
    const owner = `Copyright (c) ${by || `the ${name} authors`}`
    const text = {
      MIT: `${owner}\n\n${MIT}`,
      ISC: `${owner}\n\n${ISC}`,
      'Apache-2.0': apache && `${owner}\n\n${apache}`,
      'CC0-1.0': cc0,
    }[licence]
    if (!text) throw new Error(`${name} has no licence file, and there is no standard text here for ${licence}.`)
    return text
  }

  const blocks = new Map()
  const add = (text, who) => blocks.set(text, [...(blocks.get(text) ?? []), who])
  for (const item of packages) {
    const who = `${item.name} ${item.version} (${item.licence})`
    if (item.texts.length)
      for (const { file, text } of item.texts) add(text, item.texts.length > 1 ? `${who}, ${file}` : who)
    else add(standard(item), who)
    if (LEFT_OUT[item.name]) add(LEFT_OUT[item.name], who)
  }
  for (const item of extra) {
    if (item.licence === 'Apache-2.0' || item.licence === 'MIT') add(standard(item), `${item.name} (${item.licence})`)
  }

  const rule = '='.repeat(78)
  return [
    'Open-source work in BitKit',
    '',
    'BitKit itself is under the MIT licence. This file holds the licence and the',
    'copyright notice of the work by other people that it is built on.',
    '',
    'Not packages:',
    '',
    ...extra.map((item) => `- ${item.name} (${item.licence}): ${item.use.en}${item.url ? ` ${item.url}` : ''}`),
    '',
    'CC-BY-SA-3.0 can be read at https://creativecommons.org/licenses/by-sa/3.0/',
    '',
    'Other work inside a package:',
    '',
    ...listed(packages).flatMap((item) =>
      (item.inside ?? []).map((part) => `- ${part.name} (${part.licence}), in ${item.name}: ${part.url}`),
    ),
    '',
    ...[...blocks].flatMap(([text, who]) => [rule, ...who, rule, '', text, '']),
  ].join('\n')
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const packages = shippedPackages()
  const extra = readJson(join(ROOT, 'src/content/licences-extra.json'))
  const target = join(ROOT, 'src/content/licences.json')
  const options = { ...(await resolveConfig(target)), parser: 'json' }
  writeFileSync(target, await format(JSON.stringify(listed(packages)), options))
  writeFileSync(join(ROOT, 'public/licences.txt'), fullText(packages, extra))
  console.log(`wrote the licences of ${listed(packages).length} packages`)
}
