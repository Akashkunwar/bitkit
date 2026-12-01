/**
 * Compact reference data for the Dev reference tool: Git commands, HTTP
 * headers, MIME types, and the ASCII table. Rows are packed as `a|b|c`
 * strings to keep the chunk small, then split on first use.
 */

export type GitCommand = { command: string; does: string; example: string; group: string }
export type HttpHeader = { name: string; side: 'Request' | 'Response' | 'Both'; purpose: string; example: string }
export type MimeRow = { ext: string; type: string }
export type AsciiRow = { code: number; char: string; name: string; hex: string; oct: string; bin: string; html: string }

const GIT_RAW = `Setup|git config --global user.name "Name"|Set the name on your commits.|git config --global user.email you@example.com
Setup|git config --list --show-origin|Show every setting and the file it comes from.|git config --get core.editor
Setup|git init|Start a repository in the current folder.|git init -b main
Setup|git clone <url>|Copy a remote repository.|git clone --depth 1 https://example.com/repo.git
Basics|git status|Show staged, unstaged, and untracked files.|git status -sb
Basics|git add <path>|Stage changes for the next commit.|git add -p
Basics|git commit -m "msg"|Record the staged changes.|git commit -am "fix: typo"
Basics|git commit --amend|Change the last commit's message or contents.|git commit --amend --no-edit
Basics|git rm <path>|Delete a file and stage the removal.|git rm --cached secrets.env
Basics|git mv <old> <new>|Rename or move a file and stage it.|git mv app.js main.js
Basics|git restore <path>|Discard unstaged edits in a file.|git restore --staged app.js
Basics|git diff|Show unstaged changes.|git diff --staged
Basics|git diff <a>..<b>|Compare two commits or branches.|git diff main..feature --stat
History|git log|List commits.|git log --oneline --graph --all
History|git log -p <path>|Show each change to one file.|git log -p -- src/app.ts
History|git log -S <text>|Find commits that added or removed a string.|git log -S "apiKey" --oneline
History|git show <commit>|Show one commit's message and diff.|git show HEAD~1
History|git blame <file>|Show who last changed each line.|git blame -L 10,20 app.ts
History|git shortlog -sn|Count commits per author.|git shortlog -sn --no-merges
History|git reflog|Show where HEAD has been, to recover lost commits.|git reflog -n 20
History|git bisect start|Binary-search for the commit that broke something.|git bisect start HEAD v1.2.0
Branches|git branch|List local branches.|git branch -vv
Branches|git branch <name>|Create a branch without switching to it.|git branch hotfix v1.2.0
Branches|git branch -d <name>|Delete a merged branch.|git branch -D old-spike
Branches|git branch -m <new>|Rename the current branch.|git branch -m main
Branches|git switch <branch>|Switch to a branch.|git switch -c feature/login
Branches|git checkout <commit> -- <path>|Restore a file from another commit.|git checkout main -- package.json
Branches|git merge <branch>|Join another branch into the current one.|git merge --no-ff feature/login
Branches|git merge --abort|Stop a merge with conflicts and go back.|git merge --abort
Branches|git rebase <base>|Replay your commits on top of another branch.|git rebase origin/main
Branches|git rebase -i <commit>|Reorder, squash, or edit commits.|git rebase -i HEAD~3
Branches|git rebase --continue|Carry on after fixing a rebase conflict.|git rebase --abort
Branches|git cherry-pick <commit>|Apply one commit onto the current branch.|git cherry-pick -x a1b2c3d
Remotes|git remote -v|List remotes and their URLs.|git remote add upstream <url>
Remotes|git remote set-url origin <url>|Change where a remote points.|git remote set-url origin git@host:me/repo.git
Remotes|git fetch|Download remote commits without merging.|git fetch --all --prune
Remotes|git pull|Fetch and merge (or rebase) the upstream branch.|git pull --rebase
Remotes|git push|Upload commits to the remote.|git push -u origin feature/login
Remotes|git push --force-with-lease|Overwrite a remote branch only if nobody else pushed.|git push --force-with-lease
Remotes|git push origin --delete <branch>|Delete a remote branch.|git push origin --delete old-branch
Undo|git reset <path>|Unstage a file, keeping the edits.|git reset HEAD app.js
Undo|git reset --soft HEAD~1|Undo the last commit, keep its changes staged.|git reset --soft HEAD~1
Undo|git reset --hard <commit>|Move the branch and throw away all local changes.|git reset --hard origin/main
Undo|git revert <commit>|Make a new commit that undoes an old one.|git revert --no-edit a1b2c3d
Undo|git clean -fd|Delete untracked files and folders.|git clean -nd
Stash|git stash|Shelve uncommitted changes.|git stash push -m "wip" -u
Stash|git stash list|List shelved changes.|git stash show -p stash@{1}
Stash|git stash pop|Reapply the latest stash and drop it.|git stash apply stash@{2}
Tags|git tag|List tags.|git tag -l "v1.*"
Tags|git tag -a <name>|Make an annotated tag.|git tag -a v1.4.0 -m "Release 1.4.0"
Tags|git push --tags|Upload tags to the remote.|git push origin v1.4.0
Tags|git describe --tags|Name a commit by its nearest tag.|git describe --tags --abbrev=0
Inspect|git ls-files|List tracked files.|git ls-files --others --exclude-standard
Inspect|git check-ignore -v <path>|Show which ignore rule matches a path.|git check-ignore -v dist/app.js
Inspect|git grep <text>|Search tracked files.|git grep -n "TODO" -- '*.ts'
Inspect|git rev-parse HEAD|Print the full hash of a commit.|git rev-parse --short HEAD
Inspect|git cat-file -p <object>|Print a raw Git object.|git cat-file -p HEAD^{tree}
Advanced|git worktree add <path> <branch>|Check out a second branch in another folder.|git worktree add ../hotfix hotfix
Advanced|git submodule update --init|Fetch the submodules a repository uses.|git submodule update --init --recursive
Advanced|git sparse-checkout set <dir>|Check out only some folders.|git sparse-checkout set apps/web
Advanced|git archive|Export a tree as a zip or tar.|git archive -o release.zip HEAD
Advanced|git gc|Pack and tidy the repository.|git gc --prune=now
Advanced|git maintenance start|Run background upkeep on a schedule.|git maintenance start`

const HEADERS_RAW = `Accept|Request|Media types the client can handle, with preferences.|Accept: text/html, application/json;q=0.9
Accept-Encoding|Request|Compression the client understands.|Accept-Encoding: gzip, br, zstd
Accept-Language|Request|Preferred languages.|Accept-Language: en-IN, hi;q=0.8
Accept-Ranges|Response|Says the server can serve byte ranges.|Accept-Ranges: bytes
Access-Control-Allow-Credentials|Response|Lets a cross-origin request include cookies.|Access-Control-Allow-Credentials: true
Access-Control-Allow-Headers|Response|Request headers allowed in a CORS request.|Access-Control-Allow-Headers: Content-Type, Authorization
Access-Control-Allow-Methods|Response|Methods allowed in a CORS request.|Access-Control-Allow-Methods: GET, POST, PUT
Access-Control-Allow-Origin|Response|Which origin may read the response.|Access-Control-Allow-Origin: https://app.example.com
Access-Control-Expose-Headers|Response|Response headers a script may read cross-origin.|Access-Control-Expose-Headers: ETag
Access-Control-Max-Age|Response|How long a preflight result may be cached.|Access-Control-Max-Age: 600
Access-Control-Request-Headers|Request|Headers a preflight asks to use.|Access-Control-Request-Headers: content-type
Access-Control-Request-Method|Request|Method a preflight asks to use.|Access-Control-Request-Method: PUT
Age|Response|Seconds the object has been in a proxy cache.|Age: 24
Allow|Response|Methods a resource supports.|Allow: GET, HEAD
Alt-Svc|Response|Another protocol or host for the same service.|Alt-Svc: h3=":443"; ma=86400
Authorization|Request|Credentials for the server.|Authorization: Bearer eyJhbGciOi...
Cache-Control|Both|Caching rules for requests and responses.|Cache-Control: public, max-age=31536000, immutable
Clear-Site-Data|Response|Tells the browser to clear cookies, storage, or cache.|Clear-Site-Data: "cache", "cookies"
Connection|Both|Whether to keep the connection open (HTTP/1.1).|Connection: keep-alive
Content-Disposition|Response|Show inline or download, with a file name.|Content-Disposition: attachment; filename="report.pdf"
Content-Encoding|Both|Compression applied to the body.|Content-Encoding: br
Content-Language|Response|Language of the content.|Content-Language: en
Content-Length|Both|Body size in bytes.|Content-Length: 3495
Content-Range|Response|Which bytes a partial response holds.|Content-Range: bytes 0-1023/146515
Content-Security-Policy|Response|Where scripts, styles, frames, and more may load from.|Content-Security-Policy: default-src 'self'
Content-Security-Policy-Report-Only|Response|Reports CSP violations without blocking.|Content-Security-Policy-Report-Only: script-src 'self'
Content-Type|Both|Media type of the body.|Content-Type: application/json; charset=utf-8
Cookie|Request|Cookies the browser sends back.|Cookie: session=abc123; theme=dark
Cross-Origin-Embedder-Policy|Response|Requires opt-in for cross-origin resources.|Cross-Origin-Embedder-Policy: require-corp
Cross-Origin-Opener-Policy|Response|Isolates the page from cross-origin popups.|Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy|Response|Who may embed this resource.|Cross-Origin-Resource-Policy: same-site
Date|Both|When the message was sent.|Date: Tue, 01 Dec 2026 10:00:00 GMT
ETag|Response|A version tag for the resource.|ETag: "33a64df5"
Expect|Request|Asks the server to confirm before the body is sent.|Expect: 100-continue
Expires|Response|When the response goes stale (older than max-age).|Expires: Wed, 02 Dec 2026 10:00:00 GMT
Forwarded|Request|Client and proxy details added by proxies.|Forwarded: for=192.0.2.60; proto=https
Host|Request|Host and port being requested.|Host: example.com
If-Match|Request|Act only if the ETag still matches.|If-Match: "33a64df5"
If-Modified-Since|Request|Send the body only if it changed since a date.|If-Modified-Since: Mon, 30 Nov 2026 08:00:00 GMT
If-None-Match|Request|Send the body only if the ETag differs.|If-None-Match: "33a64df5"
If-Range|Request|Send a range only if the resource is unchanged.|If-Range: "33a64df5"
Keep-Alive|Both|Timeout and limits for a kept-alive connection.|Keep-Alive: timeout=5, max=100
Last-Modified|Response|When the resource last changed.|Last-Modified: Mon, 30 Nov 2026 08:00:00 GMT
Link|Response|Related resources, preloads, and preconnects.|Link: </app.css>; rel=preload; as=style
Location|Response|Where a redirect or new resource is.|Location: /login
Origin|Request|The origin that started the request.|Origin: https://app.example.com
Permissions-Policy|Response|Which browser features the page and frames may use.|Permissions-Policy: geolocation=(), camera=()
Range|Request|Ask for part of a resource.|Range: bytes=0-1023
Referer|Request|The page that linked here (spelled with one r).|Referer: https://example.com/page
Referrer-Policy|Response|How much referrer information to send.|Referrer-Policy: strict-origin-when-cross-origin
Retry-After|Response|How long to wait before retrying.|Retry-After: 120
Server|Response|Server software.|Server: nginx
Server-Timing|Response|Backend timing metrics for DevTools.|Server-Timing: db;dur=53, app;dur=47.2
Set-Cookie|Response|Store a cookie.|Set-Cookie: id=a3f; Secure; HttpOnly; SameSite=Lax
Strict-Transport-Security|Response|Use HTTPS only for this host.|Strict-Transport-Security: max-age=63072000; includeSubDomains
TE|Request|Transfer encodings the client accepts.|TE: trailers
Trailer|Both|Headers sent after a chunked body.|Trailer: Expires
Transfer-Encoding|Both|How the body is framed (HTTP/1.1).|Transfer-Encoding: chunked
Upgrade|Both|Switch protocol, for example to WebSocket.|Upgrade: websocket
User-Agent|Request|The client software.|User-Agent: Mozilla/5.0 (X11; Linux x86_64) ...
Vary|Response|Request headers that change the response, for caches.|Vary: Accept-Encoding, Origin
Via|Both|Proxies the message passed through.|Via: 1.1 varnish
WWW-Authenticate|Response|How to authenticate after a 401.|WWW-Authenticate: Basic realm="Staging"
X-Content-Type-Options|Response|Stops the browser guessing the media type.|X-Content-Type-Options: nosniff
X-Forwarded-For|Request|Client IP added by proxies (de facto).|X-Forwarded-For: 203.0.113.7, 10.0.0.2
X-Forwarded-Proto|Request|Original protocol seen by a proxy.|X-Forwarded-Proto: https
X-Frame-Options|Response|Whether other sites may frame the page (CSP frame-ancestors is newer).|X-Frame-Options: DENY
X-Requested-With|Request|Marks a script request (de facto).|X-Requested-With: XMLHttp${'Request'}`

/** extension(s) separated by spaces, then the media type. The first type listed for an extension is its usual one. */
const MIME_RAW = `aac|audio/aac
abw|application/x-abiword
apng|image/apng
arc|application/x-freearc
avif|image/avif
avi|video/x-msvideo
azw|application/vnd.amazon.ebook
bin|application/octet-stream
bmp|image/bmp
bz|application/x-bzip
bz2|application/x-bzip2
cda|application/x-cdf
csh|application/x-csh
css|text/css
csv|text/csv
doc|application/msword
docx|application/vnd.openxmlformats-officedocument.wordprocessingml.document
dotx|application/vnd.openxmlformats-officedocument.wordprocessingml.template
eot|application/vnd.ms-fontobject
epub|application/epub+zip
gz|application/gzip
gif|image/gif
htm html|text/html
ico|image/vnd.microsoft.icon
ics|text/calendar
jar|application/java-archive
jpeg jpg jpe|image/jpeg
jfif|image/jpeg
js mjs cjs|text/javascript
json|application/json
jsonld|application/ld+json
map|application/json
mid midi|audio/midi
mp3|audio/mpeg
mp4|video/mp4
m4a|audio/mp4
m4v|video/x-m4v
mpeg mpg|video/mpeg
mpkg|application/vnd.apple.installer+xml
odp|application/vnd.oasis.opendocument.presentation
ods|application/vnd.oasis.opendocument.spreadsheet
odt|application/vnd.oasis.opendocument.text
oga ogg|audio/ogg
ogv|video/ogg
ogx|application/ogg
opus|audio/opus
otf|font/otf
png|image/png
pdf|application/pdf
php|application/x-httpd-php
ppt|application/vnd.ms-powerpoint
pptx|application/vnd.openxmlformats-officedocument.presentationml.presentation
potx|application/vnd.openxmlformats-officedocument.presentationml.template
rar|application/vnd.rar
rtf|application/rtf
sh|application/x-sh
svg svgz|image/svg+xml
tar|application/x-tar
tif tiff|image/tiff
ts|video/mp2t
ts mts cts|text/typescript
ttf|font/ttf
txt text|text/plain
vsd|application/vnd.visio
wav|audio/wav
weba|audio/webm
webm|video/webm
webp|image/webp
webmanifest|application/manifest+json
woff|font/woff
woff2|font/woff2
xhtml|application/xhtml+xml
xls|application/vnd.ms-excel
xlsx|application/vnd.openxmlformats-officedocument.spreadsheetml.sheet
xltx|application/vnd.openxmlformats-officedocument.spreadsheetml.template
xlsm|application/vnd.ms-excel.sheet.macroEnabled.12
docm|application/vnd.ms-word.document.macroEnabled.12
pptm|application/vnd.ms-powerpoint.presentation.macroEnabled.12
xml|application/xml
xsl xslt|application/xslt+xml
xul|application/vnd.mozilla.xul+xml
zip|application/zip
3gp|video/3gpp
3g2|video/3gpp2
7z|application/x-7z-compressed
heic|image/heic
heif|image/heif
jxl|image/jxl
jp2|image/jp2
psd|image/vnd.adobe.photoshop
ai eps ps|application/postscript
dng|image/x-adobe-dng
cr2|image/x-canon-cr2
nef|image/x-nikon-nef
raw|image/x-panasonic-raw
tga|image/x-tga
qoi|image/qoi
flac|audio/flac
aif aiff|audio/aiff
amr|audio/amr
wma|audio/x-ms-wma
mka|audio/x-matroska
mkv|video/x-matroska
mov qt|video/quicktime
wmv|video/x-ms-wmv
flv|video/x-flv
m3u8|application/vnd.apple.mpegurl
m3u|audio/x-mpegurl
mpd|application/dash+xml
srt|application/x-subrip
vtt|text/vtt
md markdown|text/markdown
yaml yml|application/yaml
toml|application/toml
ini|text/plain
log|text/plain
tsv|text/tab-separated-values
sql|application/sql
graphql gql|application/graphql
wasm|application/wasm
jsx|text/jsx
tsx|text/tsx
py|text/x-python
rb|text/x-ruby
java|text/x-java-source
c h|text/x-c
cpp cc hpp|text/x-c++
cs|text/x-csharp
go|text/x-go
rs|text/x-rust
swift|text/x-swift
kt|text/x-kotlin
pl|text/x-perl
lua|text/x-lua
r|text/x-r
bat cmd|application/x-bat
ps1|text/plain
apk|application/vnd.android.package-archive
ipa|application/octet-stream
exe|application/vnd.microsoft.portable-executable
msi|application/x-msi
dmg|application/x-apple-diskimage
deb|application/vnd.debian.binary-package
rpm|application/x-rpm
iso|application/x-iso9660-image
img|application/octet-stream
xz|application/x-xz
zst|application/zstd
lz|application/x-lzip
tgz|application/gzip
cab|application/vnd.ms-cab-compressed
pem|application/x-pem-file
crt cer|application/x-x509-ca-cert
der|application/x-x509-ca-cert
p12 pfx|application/x-pkcs12
csr|application/pkcs10
asc sig|application/pgp-signature
gpg|application/pgp-encrypted
eml|message/rfc822
msg|application/vnd.ms-outlook
vcf vcard|text/vcard
mbox|application/mbox
gpx|application/gpx+xml
kml|application/vnd.google-earth.kml+xml
kmz|application/vnd.google-earth.kmz
geojson|application/geo+json
stl|model/stl
obj|model/obj
gltf|model/gltf+json
glb|model/gltf-binary
usdz|model/vnd.usdz+zip
fbx|application/octet-stream
blend|application/x-blender
sqlite db|application/vnd.sqlite3
parquet|application/vnd.apache.parquet
avro|application/avro
ndjson jsonl|application/x-ndjson
proto|text/plain
atom|application/atom+xml
rss|application/rss+xml
torrent|application/x-bittorrent
swf|application/x-shockwave-flash
xpi|application/x-xpinstall
crx|application/x-chrome-extension
pages|application/vnd.apple.pages
numbers|application/vnd.apple.numbers
key|application/vnd.apple.keynote
indd|application/x-indesign
sketch|application/x-sketch
fig|application/octet-stream`

const CONTROL = [
  'NUL Null',
  'SOH Start of heading',
  'STX Start of text',
  'ETX End of text',
  'EOT End of transmission',
  'ENQ Enquiry',
  'ACK Acknowledge',
  'BEL Bell',
  'BS Backspace',
  'HT Horizontal tab',
  'LF Line feed',
  'VT Vertical tab',
  'FF Form feed',
  'CR Carriage return',
  'SO Shift out',
  'SI Shift in',
  'DLE Data link escape',
  'DC1 Device control 1 (XON)',
  'DC2 Device control 2',
  'DC3 Device control 3 (XOFF)',
  'DC4 Device control 4',
  'NAK Negative acknowledge',
  'SYN Synchronous idle',
  'ETB End of transmission block',
  'CAN Cancel',
  'EM End of medium',
  'SUB Substitute',
  'ESC Escape',
  'FS File separator',
  'GS Group separator',
  'RS Record separator',
  'US Unit separator',
]

const NAMED_ENTITY: Record<number, string> = {
  34: '&quot;',
  38: '&amp;',
  39: '&apos;',
  60: '&lt;',
  62: '&gt;',
  160: '&nbsp;',
}

let gitCache: GitCommand[] | null = null
let headerCache: HttpHeader[] | null = null
let mimeCache: MimeRow[] | null = null
let asciiCache: AsciiRow[] | null = null

export function gitCommands(): GitCommand[] {
  gitCache ??= GIT_RAW.split('\n').map((line) => {
    const [group, command, does, example] = line.split('|')
    return { group, command, does, example }
  })
  return gitCache
}

export function httpHeaders(): HttpHeader[] {
  headerCache ??= HEADERS_RAW.split('\n').map((line) => {
    const [name, side, purpose, example] = line.split('|')
    return { name, side: side as HttpHeader['side'], purpose, example }
  })
  return headerCache
}

/** One row per extension. */
export function mimeRows(): MimeRow[] {
  mimeCache ??= MIME_RAW.split('\n').flatMap((line) => {
    const [exts, type] = line.split('|')
    return exts.split(' ').map((ext) => ({ ext, type }))
  })
  return mimeCache
}

/** Every type listed for an extension; the first is the usual one. */
export function mimeForExtension(ext: string): string[] {
  const clean = ext.trim().toLowerCase().replace(/^.*\./, '')
  return mimeRows()
    .filter((row) => row.ext === clean)
    .map((row) => row.type)
}

export function extensionsForMime(type: string): string[] {
  const clean = type.trim().toLowerCase().split(';')[0].trim()
  return mimeRows()
    .filter((row) => row.type === clean)
    .map((row) => row.ext)
}

export function asciiTable(): AsciiRow[] {
  asciiCache ??= Array.from({ length: 128 }, (_, code) => {
    const control = code < 32 ? CONTROL[code] : code === 127 ? 'DEL Delete' : null
    const char = control ? control.split(' ')[0] : code === 32 ? 'SP' : String.fromCharCode(code)
    const name = control ? control.slice(control.indexOf(' ') + 1) : code === 32 ? 'Space' : ''
    return {
      code,
      char,
      name,
      hex: code.toString(16).toUpperCase().padStart(2, '0'),
      oct: code.toString(8).padStart(3, '0'),
      bin: code.toString(2).padStart(8, '0'),
      html: NAMED_ENTITY[code] ?? `&#${code};`,
    }
  })
  return asciiCache
}

/** Case-insensitive match against any of the given fields. */
export function matches(query: string, ...fields: string[]): boolean {
  const q = query.trim().toLowerCase()
  if (!q) return true
  return fields.some((field) => field.toLowerCase().includes(q))
}
