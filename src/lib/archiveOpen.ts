/** Opens any archive BitKit knows, whatever its name says. Runs in `archiveWorker.ts`. */
import { ArchiveError, type ArchiveProblem } from './archiveError'
import { openWithEngine } from './archiveEngine'
import { isSystemFile } from './archiveNames'
import { isPlainTar, readTar } from './tar'
import { listZip, readZipItem } from './zipOpen'

export type ArchiveEntry = {
  /** Its place among the files of the archive. */
  index: number
  /** With its folders, parted by `/`. */
  name: string
  size: number
  locked: boolean
}

export type ArchiveKind = 'zip' | 'tar' | 'gz' | 'rar' | '7z' | 'iso' | 'cab' | 'other'

export type ArchiveList = {
  kind: ArchiveKind
  entries: ArchiveEntry[]
  /** Links and devices, which have no content of their own. */
  skipped: { name: string; target?: string }[]
  /** How many files were left out because a Mac or Windows adds them for itself. */
  system: number
  trouble?: ArchiveProblem
}

export type OpenArchive = ArchiveList & {
  read: (
    wanted: number[],
    password: string,
    take: (index: number, content: Blob) => Promise<void> | void,
    onBytes?: (index: number, bytes: number) => void,
  ) => Promise<void>
}

/** The bytes each kind starts with. */
const MARKS: [ArchiveKind, number[]][] = [
  ['zip', [0x50, 0x4b, 3, 4]],
  ['zip', [0x50, 0x4b, 5, 6]],
  ['zip', [0x50, 0x4b, 7, 8]],
  ['gz', [0x1f, 0x8b]],
  ['7z', [0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c]],
  ['rar', [0x52, 0x61, 0x72, 0x21, 0x1a, 7]],
  ['cab', [0x4d, 0x53, 0x43, 0x46]],
  // bzip2, xz, compress and lzip. They are read when there is a TAR inside.
  ['other', [0x42, 0x5a, 0x68]],
  ['other', [0xfd, 0x37, 0x7a, 0x58, 0x5a, 0]],
  ['other', [0x1f, 0x9d]],
  ['other', [0x4c, 0x5a, 0x49, 0x50]],
]
/** Stands far into a disc image: "CD001". */
const DISC = [0x43, 0x44, 0x30, 0x30, 0x31]
const startsWith = (bytes: Uint8Array, mark: number[]) => mark.every((byte, i) => bytes[i] === byte)

/** By the first bytes, since names are often wrong. */
export async function archiveKind(file: Blob): Promise<ArchiveKind | null> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
  const known = MARKS.find(([, mark]) => startsWith(head, mark))
  if (known) return known[0]
  if (isPlainTar(head)) return 'tar'
  const disc = new Uint8Array(await file.slice(0x8001, 0x8006).arrayBuffer())
  if (startsWith(disc, DISC)) return 'iso'
  // A program that unpacks itself is a ZIP with something in front.
  if (/\.(?:exe|zip)$/i.test((file as File).name ?? '')) return 'zip'
  return null
}

/** Unpacks a .gz to a Blob, so that a large one does not fill the memory. */
async function unpackGz(file: Blob): Promise<Blob> {
  if (typeof DecompressionStream === 'undefined') throw new ArchiveError('browser')
  try {
    return await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).blob()
  } catch {
    // Browsers stop at a second part, which other programs join. This reads those too.
    const { gunzip } = await import('./tar')
    try {
      return new Blob([(await gunzip(new Uint8Array(await file.arrayBuffer()))) as BlobPart])
    } catch {
      throw new ArchiveError('damaged')
    }
  }
}

/** The name a .gz keeps of the file inside, or its own without the ending. */
async function nameInGz(file: File): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
  if (head[3] & 8 && !(head[3] & 4)) {
    const end = head.indexOf(0, 10)
    const name = end > 10 ? new TextDecoder().decode(head.subarray(10, end)) : ''
    if (name && !name.includes('\ufffd') && !/[\\/]/.test(name)) return name
  }
  return file.name.replace(/\.gz$/i, '') || 'file'
}

type Source = Pick<OpenArchive, 'read'> & Pick<ArchiveList, 'entries' | 'skipped' | 'trouble'>

async function openZip(file: File): Promise<Source> {
  const items = await listZip(file)
  const files = items.filter((item) => !item.folder && !item.link)
  return {
    entries: files.map(({ name, size, locked }, index) => ({ index, name: plain(name), size, locked: !!locked })),
    skipped: items.filter((item) => item.link).map(({ name }) => ({ name })),
    async read(wanted, password, take, onBytes) {
      for (const index of wanted) {
        await take(index, await readZipItem(file, files[index], password, (bytes) => onBytes?.(index, bytes)))
      }
    },
  }
}

/** Some programs write `./` in front of every name. */
const plain = (name: string) => name.replace(/^(?:\.\/)+/, '')

/** What a browser can hold in one piece, with room for the files that come out. */
const IN_MEMORY = 1.5 * 2 ** 30

async function openTar(file: Blob): Promise<Source> {
  if (file.size > IN_MEMORY) throw new ArchiveError('large')
  let found: ReturnType<typeof readTar>
  try {
    found = readTar(new Uint8Array(await file.arrayBuffer()))
  } catch (error) {
    const words = error instanceof Error ? error.message : ''
    throw new ArchiveError(/cut short/.test(words) ? 'cut' : /no files/.test(words) ? 'empty' : 'damaged')
  }
  return {
    entries: found.files.map(({ name, size }, index) => ({
      index,
      name: plain(name),
      size,
      locked: false,
    })),
    skipped: found.skipped,
    async read(wanted, _password, take) {
      for (const index of wanted) await take(index, new Blob([found.files[index].data as BlobPart]))
    },
  }
}

async function openEngine(file: File): Promise<Source> {
  if (file.size > IN_MEMORY) throw new ArchiveError('large')
  const archive = await openWithEngine(new Uint8Array(await file.arrayBuffer()), file.name)
  return {
    entries: archive.entries.map((entry) => ({ ...entry, name: plain(entry.name) })),
    skipped: archive.links,
    trouble: archive.trouble,
    async read(wanted, _password, take) {
      const waiting: Promise<void>[] = []
      archive.read(new Set(wanted), (index, data) => {
        waiting.push(Promise.resolve(take(index, new Blob([data]))))
      })
      await Promise.all(waiting)
    },
  }
}

export async function openArchive(file: File): Promise<OpenArchive> {
  const kind = await archiveKind(file)
  if (!kind) throw new ArchiveError(file.size ? 'unknown' : 'empty')
  let source: Source
  let shown = kind
  if (kind === 'zip') source = await openZip(file)
  else if (kind === 'tar') source = await openTar(file)
  else if (kind === 'gz') {
    const inside = await unpackGz(file)
    if (isPlainTar(new Uint8Array(await inside.slice(0, 512).arrayBuffer()))) {
      source = await openTar(inside)
      shown = 'tar'
    } else {
      source = {
        entries: [{ index: 0, name: await nameInGz(file), size: inside.size, locked: false }],
        skipped: [],
        read: async (_wanted, _password, take) => take(0, inside),
      }
    }
  } else source = await openEngine(file)

  const { entries, skipped, trouble, read } = source
  // A cut-off 7z does not say so: its list stands at the end, and is simply missing.
  if (!entries.length && !skipped.length) throw new ArchiveError(kind === '7z' && file.size > 64 ? 'cut' : 'empty')
  const own = entries.filter(({ name }) => !isSystemFile(name))
  const kept = own.length ? own : entries
  return { kind: shown, entries: kept, skipped, trouble, system: entries.length - kept.length, read }
}
