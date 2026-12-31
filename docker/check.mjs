/**
 * Asks a running copy of BitKit for a few addresses and fails when an answer is
 * wrong. The Docker workflow runs it against the new image before publishing.
 *
 *   node docker/check.mjs http://localhost:8080
 */
const base = (process.argv[2] ?? 'http://localhost:8080').replace(/\/$/, '')
const problems = []

async function ask(path, status, headers = {}, body) {
  const response = await fetch(base + path, { redirect: 'manual', headers: { 'accept-encoding': 'gzip' } })
  const text = await response.text()
  const expect = (what, right, got) => {
    if (!right) problems.push(`${path}: ${what}, got ${got}`)
  }
  expect(`status ${status}`, response.status === status, response.status)
  for (const [name, wanted] of Object.entries(headers)) {
    const got = response.headers.get(name) ?? ''
    expect(`${name} with "${wanted}"`, got.includes(wanted), `"${got}"`)
  }
  if (body) expect(`text "${body}"`, text.includes(body), `"${text.slice(0, 80)}"`)
  return text
}

const page = { 'content-type': 'text/html', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' }

const home = await ask('/', 200, { ...page, 'content-encoding': 'gzip' }, '<html')
await ask('/json', 200, page, 'JSON')
await ask('/hi', 200, page, 'lang="hi"')
await ask('/hi/json', 200, page, 'lang="hi"')
await ask('/json.html', 307, { location: '/json' })
await ask('/json/', 307, { location: '/json' })
await ask('/pong', 301, { location: '/paddle' })
await ask('/share-target', 303, { location: '/share?arrived=no' })
await ask('/no-such-page', 404, { 'content-type': 'text/html', 'cache-control': 'no-store' }, '<html')
await ask('/hi/no-such-page', 404, { 'content-type': 'text/html' }, 'lang="hi"')
await ask('/_headers', 404)
await ask('/assets/no-such-file.js', 404, { 'cache-control': 'no-store' }, 'Not found')
await ask('/sw.js', 200, { 'content-type': 'text/javascript', 'cache-control': 'must-revalidate' })
await ask('/manifest.webmanifest', 200, { 'content-type': 'application/manifest+json' })
const script = /\/assets\/[\w.-]+\.js/.exec(home)?.[0]
const framed = async (path) => (await fetch(base + path)).headers.get('x-frame-options')
for (const path of ['/', '/json', '/embed', '/embed/no-such-calculator'])
  if ((await framed(path)) !== 'DENY') problems.push(`${path}: may be shown in a frame, and must not`)
for (const path of ['/embed/bmi', '/hi/embed/bmi'])
  if ((await framed(path)) !== null) problems.push(`${path}: refuses to be shown in a frame`)
await ask('/embed/bmi', 200, page, 'BMI')
await ask('/.well-known/security.txt', 200, { 'content-type': 'text/plain' }, 'Contact:')
if (script) await ask(script, 200, { 'content-type': 'text/javascript', 'cache-control': 'immutable' })
else problems.push('/: no script from /assets in the page')

if (problems.length) {
  console.error(problems.join('\n'))
  process.exit(1)
}
console.log(`${base} answers as it should`)
