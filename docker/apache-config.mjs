/**
 * Writes the part of the web server's settings that depends on the build: the
 * headers in dist/_headers and the old addresses in dist/_redirects, so the
 * Docker image answers like the public site without a second list to keep.
 *
 *   node docker/apache-config.mjs <dist> <file to write>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

/** Text as part of a regular expression. */
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Text inside double quotes in an Apache file. */
const quoted = (text) => `"${text.replace(/[\\"]/g, '\\$&')}"`

/** A _headers file as [{ path, headers: [[name, value]] }]. The value is null where a line such as "! Name" takes a header off again. */
export function readHeaders(text) {
  const rules = []
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue
    if (!/^\s/.test(line)) {
      rules.push({ path: line.trim(), headers: [] })
      continue
    }
    const off = /^\s+!\s*([\w-]+)\s*$/.exec(line)
    if (off && rules.length) {
      rules.at(-1).headers.push([off[1], null])
      continue
    }
    const at = line.indexOf(':')
    if (at < 0 || !rules.length) throw new Error(`Cannot read this line of _headers: ${line}`)
    rules.at(-1).headers.push([line.slice(0, at).trim(), line.slice(at + 1).trim()])
  }
  return rules
}

/** A _redirects file as [{ from, to, status }]. */
export function readRedirects(text) {
  return text
    .split('\n')
    .filter((line) => line.trim() && !line.trimStart().startsWith('#'))
    .map((line) => {
      const [from, to, status = '302'] = line.trim().split(/\s+/)
      if (!to || /[*:]/.test(from)) throw new Error(`Cannot read this line of _redirects: ${line}`)
      return { from, to, status }
    })
}

/** A file that is missing now must not be remembered as missing for a year. */
const onlyWhenFound = (name) => (name.toLowerCase() === 'cache-control' ? ' "expr=%{REQUEST_STATUS} -lt 400"' : '')

export function apacheConfig(headersText, redirectsText) {
  const headers = readHeaders(headersText).flatMap(({ path, headers: list }) => [
    `<LocationMatch "^${path.split('*').map(literal).join('.*')}$">`,
    ...list.map(([name, value]) =>
      value === null
        ? `  Header always unset ${name}`
        : `  Header always set ${name} ${quoted(value)}${onlyWhenFound(name)}`,
    ),
    '</LocationMatch>',
  ])
  const moved = readRedirects(redirectsText).map(
    ({ from, to, status }) => `RewriteRule "^${literal(from)}$" "${to}" [R=${status},NE,L]`,
  )
  return `# Written by docker/apache-config.mjs. Do not edit.
DocumentRoot "\${SITE}"

<Directory "\${SITE}">
  Require all granted
</Directory>

TypesConfig /dev/null
AddType text/html .html
AddType text/css .css
AddType text/javascript .js .mjs
AddType text/plain .txt
AddType application/json .json
AddType application/xml .xml
AddType application/manifest+json .webmanifest
AddType application/wasm .wasm
AddType application/octet-stream .bcmap .pfb .onnx .data
AddType image/svg+xml .svg
AddType image/png .png
AddType image/jpeg .jpg .jpeg
AddType image/webp .webp
AddType image/x-icon .ico
AddType font/woff .woff
AddType font/woff2 .woff2
AddType font/ttf .ttf
AddCharset utf-8 .html .css .js .mjs .txt .json .xml .webmanifest .svg

AddOutputFilterByType DEFLATE text/html text/css text/javascript text/plain application/json application/xml application/manifest+json application/wasm image/svg+xml font/ttf

RewriteEngine On
# An error page is already the answer. Without this it would be sent on to /404.
RewriteCond %{ENV:REDIRECT_STATUS} !^$
RewriteRule ^ - [L]
# Meant for the host, not for visitors.
RewriteRule "^/_(headers|redirects)$" - [R=404,L]
# Old addresses.
${moved.join('\n')}
# One address for each page: /json, and not /json.html or /json/.
RewriteRule "^/index(\\.html)?$" "/" [R=307,L]
RewriteRule "^/([^/].*)\\.html$" "/$1" [R=307,L]
RewriteRule "^/([^/].*[^/])/+$" "/$1" [R=307,L]
# /json is the file json.html.
RewriteRule "^/$" "%{DOCUMENT_ROOT}/index.html" [L]
RewriteCond "%{DOCUMENT_ROOT}%{REQUEST_URI}" !-f
RewriteCond "%{DOCUMENT_ROOT}%{REQUEST_URI}.html" -f
RewriteRule "^(.+)$" "%{DOCUMENT_ROOT}$1.html" [L]

ErrorDocument 404 /404.html
<LocationMatch "^/hi(/|$)">
  ErrorDocument 404 /hi/404.html
</LocationMatch>
# A missing script must not turn out to be a page: it fails in confusing ways.
<LocationMatch "^/(assets|og|help)/">
  ErrorDocument 404 "Not found"
</LocationMatch>

# Ask again for anything without a rule of its own, so an update shows at once.
Header always setifempty Cache-Control "no-cache"
Header always set Cache-Control "no-store" "expr=%{REQUEST_STATUS} -ge 400"
${headers.join('\n')}
`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [dist, target] = process.argv.slice(2)
  if (!dist || !target) throw new Error('Usage: node docker/apache-config.mjs <dist> <file to write>')
  const read = (name) => readFileSync(join(dist, name), 'utf8')
  writeFileSync(target, apacheConfig(read('_headers'), read('_redirects')))
}
