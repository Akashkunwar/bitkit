/**
 * RAR, 7z, ISO, CAB and the rarer kinds of TAR, opened by libarchive.
 *
 * It is a WebAssembly file of 1 MB that belongs to BitKit's own pages and is
 * fetched when the first such archive is opened. Only for a worker: unpacking
 * holds up whoever does it.
 */
import type libarchive from 'libarchive.js/src/webworker/wasm-gen/libarchive.js'
import { ArchiveError, type ArchiveProblem } from './archiveError'
import type { ArchiveEntry } from './archiveOpen'
import { rarFacts } from './rarHeaders'
import { crc32 } from './zip'

type Module = Awaited<ReturnType<typeof libarchive>>

type Calls = {
  open: (at: number, size: number, password: string | null, locale: string) => number
  next: (archive: number) => number
  data: (archive: number, size: number) => number
  skip: (archive: number) => number
  close: (archive: number) => void
  size: (entry: number) => number
  name: (entry: number) => string | null
  type: (entry: number) => number
  locked: (entry: number) => number
  problem: (archive: number) => string | null
  anyLocked: (archive: number) => number
}

const FILE = 0x8000
const LINK = 0xa000

async function loadModule(): Promise<Module> {
  try {
    const [{ default: start }, { default: wasmUrl }] = await Promise.all([
      import('libarchive.js/src/webworker/wasm-gen/libarchive.js'),
      import('libarchive.js/dist/libarchive.wasm?url'),
    ])
    const quiet = () => undefined
    return await start({ locateFile: () => new URL(wasmUrl, import.meta.url).href, print: quiet, printErr: quiet })
  } catch {
    throw new ArchiveError('engine')
  }
}

const callsOf = (module: Module): Calls => ({
  open: module.cwrap('archive_open', 'number', ['number', 'number', 'string', 'string']),
  next: module.cwrap('get_next_entry', 'number', ['number']),
  data: module.cwrap('get_filedata', 'number', ['number', 'number']),
  skip: module.cwrap('archive_read_data_skip', 'number', ['number']),
  close: module.cwrap('archive_close', null, ['number']),
  size: module.cwrap('archive_entry_size', 'number', ['number']),
  name: module.cwrap('archive_entry_pathname', 'string', ['number']),
  type: module.cwrap('archive_entry_filetype', 'number', ['number']),
  locked: module.cwrap('archive_entry_is_encrypted', 'number', ['number']),
  problem: module.cwrap('archive_error_string', 'string', ['number']),
  anyLocked: module.cwrap('archive_read_has_encrypted_entries', 'number', ['number']),
})

/** What went wrong, from libarchive's own words. */
function explain(words: string | null, name: string): ArchiveError {
  const said = words ?? ''
  if (/encrypt|crypto|passphrase|password/i.test(said)) return new ArchiveError('sealed')
  if (/multi-?volume|split|next volume/i.test(said) || /\.part\d+\.rar$|\.(?:r|z|7z\.)\d{2,3}$/i.test(name)) {
    return new ArchiveError('parts')
  }
  if (/truncated|unexpected end|premature/i.test(said)) return new ArchiveError('cut')
  if (/unrecognized archive/i.test(said)) return new ArchiveError('unknown')
  if (/unsupported|not supported|unable to run/i.test(said)) return new ArchiveError('method')
  return new ArchiveError('damaged')
}

export type EngineArchive = {
  entries: ArchiveEntry[]
  links: { name: string }[]
  /** Set when the list ends early because the rest of the archive is damaged or missing. */
  trouble?: ArchiveProblem
  /** Hands over the wanted files one after another, in the order they are packed. */
  read: (wanted: ReadonlySet<number>, take: (index: number, data: Uint8Array<ArrayBuffer>) => void) => void
}

export async function openWithEngine(bytes: Uint8Array, fileName: string): Promise<EngineArchive> {
  const rar = rarFacts(bytes)
  if (rar?.locked) throw new ArchiveError('sealed')
  if (rar?.parts) throw new ArchiveError('parts')
  const module = await loadModule()
  const calls = callsOf(module)
  const at = module._malloc(bytes.length)
  if (!at) throw new ArchiveError('large')
  module.HEAPU8.set(bytes, at)

  /** Goes through the archive once. `see` gets every plain file, and must either read or leave its content. */
  const walk = (
    see: (entry: number, index: number, archive: number, place: number) => boolean | void,
    link?: (name: string) => void,
  ) => {
    let archive = 0
    try {
      archive = calls.open(at, bytes.length, null, 'en_US.UTF-8')
      if (!archive) throw new ArchiveError('unknown')
      let index = 0
      for (let place = 0; ; place += 1) {
        const entry = calls.next(archive)
        if (!entry) {
          const problem = calls.problem(archive)
          if (problem) throw explain(problem, fileName)
          if (!index && calls.anyLocked(archive) > 0) throw new ArchiveError('sealed')
          break
        }
        const type = calls.type(entry)
        // A RAR from Windows can leave the type of a plain file out.
        if (type === FILE || !type) {
          if (see(entry, index, archive, place) === false) break
          index += 1
        } else {
          if (type === LINK) link?.(calls.name(entry) ?? '?')
          calls.skip(archive)
        }
      }
    } catch (error) {
      if (error instanceof ArchiveError) throw error
      // Damaged input can break the program inside. The worker is thrown away after any error.
      throw explain('', fileName)
    }
    calls.close(archive)
  }

  const entries: ArchiveEntry[] = []
  const links: { name: string }[] = []
  let trouble: ArchiveProblem | undefined
  try {
    walk(
      (entry, index, archive) => {
        const name = calls.name(entry) || `file-${index + 1}`
        if (calls.locked(entry) > 0) throw new ArchiveError('sealed')
        entries.push({ index, name, size: calls.size(entry), locked: false })
        calls.skip(archive)
      },
      (name) => links.push({ name }),
    )
  } catch (error) {
    // The files before the damage can still be saved.
    if (!entries.length || !(error instanceof ArchiveError) || !['cut', 'damaged'].includes(error.code)) throw error
    trouble = error.code
  }

  return {
    entries,
    links,
    trouble,
    read(wanted, take) {
      let left = wanted.size
      if (!left) return
      walk((entry, index, archive, place) => {
        if (!wanted.has(index)) {
          calls.skip(archive)
          return true
        }
        const size = calls.size(entry)
        if (size) {
          const found = calls.data(archive, size)
          if (found <= 0) throw explain(calls.problem(archive), fileName)
          const data = module.HEAPU8.slice(found, found + size) as Uint8Array<ArrayBuffer>
          module._free(found)
          const sum = rar?.sums[place] ?? null
          if (sum !== null && crc32(data) !== sum) throw new ArchiveError('damaged')
          take(index, data)
        } else take(index, new Uint8Array())
        left -= 1
        return left > 0
      })
    },
  }
}
