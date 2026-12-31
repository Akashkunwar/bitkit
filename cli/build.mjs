/**
 * Makes the command line package: cli/dist/bitkit.mjs, one file with everything
 * in it, so that installing it downloads nothing else.
 *
 *   npm run cli
 */
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isBuiltin } from 'node:module'
import { join, resolve } from 'node:path'
import { PDFDocument } from '@cantoo/pdf-lib'
import { build } from 'vite'

const root = resolve(import.meta.dirname, '..')
const out = join(import.meta.dirname, 'dist')
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, 'package.json'), 'utf8'))

const result = await build({
  root,
  configFile: false,
  publicDir: false,
  logLevel: 'warn',
  define: { __CLI_VERSION__: JSON.stringify(version) },
  ssr: { noExternal: true, target: 'node' },
  build: {
    ssr: 'src/cli/main.ts',
    target: 'node20',
    write: false,
    minify: 'esbuild',
    rollupOptions: { output: { format: 'es', inlineDynamicImports: true } },
  },
})
const [chunk] = result.output
if (chunk.imports.some((name) => !isBuiltin(name)))
  throw new Error(`The command line tool would need other packages: ${chunk.imports.join(', ')}`)

/** The packages whose code went in. Their licences ask for the notice to go along. */
const packages = new Set(
  Object.entries(chunk.modules).flatMap(([id, { renderedLength }]) => {
    const match = /^.*\/node_modules\/(?:@[^/]+\/)?[^/]+/.exec(id.replace(/^\0/, ''))
    return match && renderedLength ? [match[0]] : []
  }),
)
const notices = [...packages].sort().map((dir) => {
  const { name, version, license } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))
  const file = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'LICENCE'].find((entry) =>
    existsSync(join(dir, entry)),
  )
  return `${name} ${version} (${license})\n\n${file ? readFileSync(join(dir, file), 'utf8').trim() : 'No licence text in the package.'}\n`
})

mkdirSync(out, { recursive: true })
const program = join(out, 'bitkit.mjs')
writeFileSync(program, `#!/usr/bin/env node\n${chunk.code}`)
chmodSync(program, 0o755)
writeFileSync(join(out, 'LICENSE'), readFileSync(join(root, 'LICENSE'), 'utf8'))
writeFileSync(join(out, 'THIRD-PARTY.txt'), notices.join(`\n${'-'.repeat(72)}\n\n`))

// The tests run the source. This runs the finished file, whose parts are put in another order.
const sample = await PDFDocument.create()
for (const size of [100, 200]) sample.addPage([size, size])
const kept = execFileSync(process.execPath, [program, 'pdf', 'keep', '2'], { input: await sample.save() })
const [page, ...more] = (await PDFDocument.load(kept)).getPages()
if (page.getWidth() !== 200 || more.length) throw new Error('The finished command line tool does not work.')

console.log(`cli/dist/bitkit.mjs: ${Math.round(chunk.code.length / 1024)} KB, ${packages.size} packages inside`)
