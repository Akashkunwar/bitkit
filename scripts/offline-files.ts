/**
 * Works out, at the end of a build, which files the app needs without a
 * connection, and writes them to offline-files.json:
 *
 * - `shell`: the app itself. The service worker stores these on the first visit
 *   (scripts/pwa-options.ts), and nothing else.
 * - `tools`: what each tool needs. The app stores these once a tool has been
 *   opened, and more of them when the device is idle (src/lib/offlineTools.ts).
 * - `engines`: large parts that a few tools also need. They are stored for the
 *   tool that was opened, not for others.
 * - `extras`: parts a tool works without, such as fonts for rarer scripts. They
 *   are stored when they are used, or when somebody saves everything.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, posix, resolve } from 'node:path'
import type { Plugin } from 'vite'
import type { OfflineFiles } from '../src/lib/offlineTools'

/** What one built file asks for. Only names of other built files are listed. */
export type BuiltFile = {
  size: number
  /** Needed before it can run. */
  needs: string[]
  /** Fetched while it runs. */
  later: string[]
  /** The source file it was made for, relative to the project, when it loads on demand. */
  page?: string
  /** Every source file of ours inside it. */
  sources: string[]
}

/** Parts a tool also works without: a rarer kind of file, or letters of another script. */
const EXTRA = /(?:heic|libheif|harfbuzz|noto-sans-)/i

/** Large parts that a few tools cannot do their work without. */
const ENGINE = /(?:mermaidFrame|mediabunny-\w+-encoder|codeEngine|htmlMinify|\/ort[-.])/i

/** A file bigger than this that nobody sorted yet counts as an engine, so a new one cannot slip into every download. */
const TOO_BIG = 1_500_000

/** Never listed: files from src/lib/engineAssets.ts, copies for browsers without WebAssembly, and letters the site has no text in. */
const LEFT_OUT = /(?:^assets\/engines\/|_nowasm_fallback|inter-(?:cyrillic|greek|vietnamese))/i

const TOOL_STYLES = 'src/toolStyles.ts'

const PDF_ENGINE = /\/pdf\.worker/

/** Everything a file leads to, stopping before what `stop` picks. `later` parts count too, unless told otherwise. */
export function reach(
  from: Iterable<string>,
  built: Map<string, BuiltFile>,
  { later = true, stop }: { later?: boolean; stop?: (name: string, file: BuiltFile) => boolean } = {},
): { found: Set<string>; stopped: Set<string> } {
  const found = new Set<string>()
  const stopped = new Set<string>()
  const queue = [...from]
  while (queue.length) {
    const name = queue.pop()!
    const file = built.get(name)
    if (!file || found.has(name) || LEFT_OUT.test(name) || EXTRA.test(name)) continue
    if (stop?.(name, file)) {
      stopped.add(name)
      continue
    }
    found.add(name)
    queue.push(...file.needs, ...(later ? file.later : []))
  }
  return { found, stopped }
}

const isEngine = (name: string, file: BuiltFile) => ENGINE.test(name) || file.size > TOO_BIG

export function offlineList(
  built: Map<string, BuiltFile>,
  entry: string[],
  toolSources: Record<string, string>,
  pages: [string, number][] = [],
): OfflineFiles {
  // Parts of the frame that load on demand, such as a dialog, belong to the frame, and so does the updater.
  const frame = [...built].filter(
    ([name, file]) => /\/workbox-window/.test(name) || /^src\/(?:app|components)\/[^/]+$/.test(file.page ?? ''),
  )
  const shell = reach([...entry, ...frame.map(([name]) => name)], built, { later: false }).found

  const bySource = new Map([...built].flatMap(([name, file]) => file.sources.map((source) => [source, name] as const)))
  // Every tool page loads this beside its own code (src/catalog/types.ts).
  const styles = bySource.get(TOOL_STYLES)
  if (!styles) throw new Error(`Nothing in the build comes from ${TOOL_STYLES}, so no tool would open offline.`)
  const files: [string, number][] = []
  const position = new Map<string, number>()
  const place = (name: string, size: number) => {
    let at = position.get(name)
    if (at === undefined) {
      at = files.push([name, size]) - 1
      position.set(name, at)
    }
    return at
  }
  const list = (names: Iterable<string>) => [...names].sort().map((name) => place(name, built.get(name)!.size))

  const shellAt = [...list(shell), ...pages.map(([name, size]) => place(name, size))]
  const entrySet = new Set(entry)
  const outside = without(built, entrySet)
  const tools: OfflineFiles['tools'] = {}
  const engines: OfflineFiles['engines'] = {}
  for (const [id, source] of Object.entries(toolSources)) {
    const page = bySource.get(source)
    if (!page) throw new Error(`Nothing in the build comes from ${source}, the page of the tool "${id}".`)
    // The way back into the app leads everywhere, so it is not followed.
    const { found, stopped } = reach([page, styles], outside, { stop: isEngine })
    tools[id] = list([...found].filter((name) => !shell.has(name)))
    if (!stopped.size) continue
    engines[id] = list([...reach(stopped, outside).found].filter((name) => !shell.has(name) && !found.has(name)))
  }
  const extras = list([...built.keys()].filter((name) => !LEFT_OUT.test(name) && EXTRA.test(name)))
  return { files, shell: shellAt, tools, engines, extras }
}

function without(built: Map<string, BuiltFile>, names: Set<string>): Map<string, BuiltFile> {
  return new Map([...built].filter(([name]) => !names.has(name)))
}

/** The page of every tool, read from src/catalog the same way scripts/tool-paths.mjs reads their addresses. */
export function toolSources(root: string): Record<string, string> {
  const dir = resolve(root, 'src/catalog')
  const found: Record<string, string> = {}
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.ts'))) {
    const text = readFileSync(join(dir, name), 'utf8')
    for (const entry of text.matchAll(/^ {4}id: '([^']+)',$([\s\S]*?)^ {2}\},$/gm)) {
      const page = /import\(\s*'\.\.\/([^']+)'\s*\)/.exec(entry[2])
      if (page) found[entry[1]] = `src/${page[1]}.tsx`
    }
  }
  return found
}

/** Reads what a built file refers to. The names come from its text, so workers and their parts are found as well. */
export function references(
  file: string,
  code: string,
  names: Map<string, string>,
): { needs: string[]; later: string[] } {
  // Vite lists what every import() of a file will need at its top. Those are not needs of the file itself.
  const own = code.replace(/m\.f\|\|\(m\.f=\[[^\]]*\]\)/g, '')
  const at = (path: string) => names.get(posix.basename(path))
  const later = [...own.matchAll(/import\(\s*["'`]([^"'`]+)["'`]/g)].map((match) => at(match[1]))
  // A part that is only styles has no script left to import. Its place in the list at the top is all there is.
  const top = [...(/m\.f=\[([^\]]*)\]/.exec(code)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((match) => match[1])
  for (const [, places] of own.matchAll(/Promise\.resolve\(\{\}\),\s*__vite__mapDeps\(\[([\d,\s]*)\]/g))
    for (const place of places.split(',')) if (top[Number(place)]) later.push(at(top[Number(place)]))
  const rest = own.replace(/import\(\s*["'`][^"'`]+["'`]/g, '')
  // The length is limited because some files hold megabytes of data in one unbroken word.
  const needs = [...rest.matchAll(/["'`/(]([\w.@-]{1,120}\.(?:m?js|css|wasm|woff2?|ttf|pfb))\b/g)].map((match) =>
    at(match[1]),
  )
  const clean = (list: (string | undefined)[]) => [
    ...new Set(list.filter((name): name is string => name !== undefined && name !== file)),
  ]
  return { needs: clean(needs), later: clean(later) }
}

/** Picture decoders, and the two fonts pdf.js never takes from the device: it draws the ticks in a form with them. */
const PDF_COMPANIONS = /^assets\/pdfjs-[^/]+\/(?:wasm\/[^/]+\.wasm|standard_fonts\/Foxit(?:Symbol|Dingbats)\.pfb)$/

/** Filled in when a build ends, before the service worker is written. */
export const shellFiles = new Set<string>()

const LIST = 'offline-files.json'

export function offlineFiles(): Plugin {
  let root = ''
  return {
    name: 'bitkit-offline-files',
    apply: 'build',
    configResolved(config) {
      root = config.root
    },
    writeBundle: {
      sequential: true,
      handler(options, bundle) {
        const index = bundle['index.html']
        if (!options.dir || !index) return
        const names = new Map(Object.keys(bundle).map((name) => [posix.basename(name), name]))
        const built = new Map<string, BuiltFile>()
        for (const [name, item] of Object.entries(bundle)) {
          if (!name.startsWith('assets/')) continue
          const body = item.type === 'chunk' ? item.code : item.source
          const text = /\.(?:m?js|css)$/.test(name) ? body.toString() : ''
          const { needs, later } = references(name, text, names)
          const ours = (id: string) => id.split('?')[0].replace(`${root}/`, '')
          const file: BuiltFile = { size: Buffer.byteLength(body), needs, later, sources: [] }
          // A page part that is only styles leaves no script behind, just the stylesheet.
          if (item.type === 'asset' && name.endsWith('.css')) file.sources = item.originalFileNames.map(ours)
          if (item.type === 'chunk') {
            file.needs = [...needs, ...(item.viteMetadata?.importedCss ?? [])]
            file.page = item.facadeModuleId ? ours(item.facadeModuleId) : undefined
            file.sources = item.moduleIds.map(ours).filter((id) => id.startsWith('src/'))
          }
          built.set(name, file)
        }
        // pdf.js finds these by folder, so nothing in the code names them.
        const companions = Object.keys(bundle).filter((name) => PDF_COMPANIONS.test(name))
        for (const [name, file] of built) if (PDF_ENGINE.test(name)) file.needs.push(...companions)
        const page = 'source' in index ? index.source.toString() : ''
        const entry = [...page.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map((match) => match[1])
        const size = (file: string) => readFileSync(join(options.dir!, file)).length
        const list = offlineList(built, entry, toolSources(root), [['app-shell.html', size('app-shell.html')]])
        writeFileSync(join(options.dir, LIST), JSON.stringify(list))
        shellFiles.clear()
        for (const at of list.shell) shellFiles.add(list.files[at][0])
        shellFiles.add(LIST)
      },
    },
  }
}
