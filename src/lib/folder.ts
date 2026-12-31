/**
 * Reading and writing a real directory via File System Access.
 *
 * Chromium-family browsers support this; Safari and Firefox do not. Rather
 * than hiding the feature there, every entry point reports support so the UI
 * can offer the multi-file fallback instead of failing silently.
 */

export const FOLDER_SUPPORTED = typeof window !== 'undefined' && 'showDirectoryPicker' in window

export type PickedFile = { file: File; relativePath: string }

export type PickOptions = {
  /** Lower-case extensions without the dot, e.g. ['jpg', 'png']. */
  extensions?: string[]
  recursive?: boolean
  /** Stops after this many files. If you set one, tell the visitor when it is reached. */
  limit?: number
}

function matches(name: string, extensions?: string[]): boolean {
  if (!extensions?.length) return true
  const ext = name.split('.').pop()?.toLowerCase() ?? ''
  return extensions.includes(ext)
}

export async function pickDirectory(mode: 'read' | 'readwrite' = 'read'): Promise<FileSystemDirectoryHandle | null> {
  const picker = window.showDirectoryPicker
  if (!picker) return null
  try {
    return await picker({ mode })
  } catch (err) {
    // Dismissing the picker is a normal outcome, not an error to report.
    if (err instanceof DOMException && err.name === 'AbortError') return null
    throw err
  }
}

export async function readDirectory(dir: FileSystemDirectoryHandle, options: PickOptions = {}): Promise<PickedFile[]> {
  const { recursive = false, limit = Infinity } = options
  const out: PickedFile[] = []

  const walk = async (handle: FileSystemDirectoryHandle, prefix: string): Promise<void> => {
    for await (const [name, entry] of handle.entries()) {
      if (out.length >= limit) return
      if (entry.kind === 'file') {
        if (!matches(name, options.extensions)) continue
        const file = await entry.getFile()
        out.push({ file, relativePath: prefix ? `${prefix}/${name}` : name })
      } else if (recursive && entry.kind === 'directory') {
        await walk(entry, prefix ? `${prefix}/${name}` : name)
      }
    }
  }

  await walk(dir, '')
  return out
}

/**
 * Two names a folder may treat as one file: Windows and macOS ignore capitals,
 * and macOS also treats the two ways of writing an accented letter as equal.
 */
export function nameKey(name: string): string {
  return name.normalize('NFC').toLowerCase()
}

/**
 * Gives each file in a batch its own name: "photo.jpg", then "photo (2).jpg".
 * `used` remembers the names already handed out.
 */
export function uniqueName(name: string, used: Set<string>): string {
  const dot = name.lastIndexOf('.')
  const cut = dot > name.lastIndexOf('/') + 1 ? dot : name.length
  let free = name
  for (let n = 2; used.has(nameKey(free)); n += 1) free = `${name.slice(0, cut)} (${n})${name.slice(cut)}`
  used.add(nameKey(free))
  return free
}

export type FolderListing = {
  files: { name: string; handle: FileSystemFileHandle }[]
  /** Subfolder names. They take up a name just as files do. */
  folders: string[]
}

/** Every name directly inside a folder, in natural order. There is no limit, and no file is opened. */
export async function listDirectory(dir: FileSystemDirectoryHandle): Promise<FolderListing> {
  const files: FolderListing['files'] = []
  const folders: string[] = []
  for await (const [name, entry] of dir.entries()) {
    if (entry.kind === 'file') files.push({ name, handle: entry })
    else folders.push(name)
  }
  // The order a disk returns is arbitrary, and numbering follows this order.
  const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  files.sort((a, b) => collator.compare(a.name, b.name) || (a.name < b.name ? -1 : 1))
  return { files, folders: folders.sort(collator.compare) }
}

/** True when a file or a subfolder already uses this name. */
export async function nameTaken(dir: FileSystemDirectoryHandle, name: string): Promise<boolean> {
  try {
    await dir.getFileHandle(name)
    return true
  } catch (err) {
    const kind = err instanceof Error ? err.name : ''
    if (kind === 'NotFoundError') return false
    if (kind === 'TypeMismatchError') return true
    throw err
  }
}

export class NameTakenError extends Error {
  constructor(readonly fileName: string) {
    super(`“${fileName}” already exists in this folder.`)
    this.name = 'NameTakenError'
  }
}

/**
 * Writes a file only when the name is free, checks that all of it arrived, and
 * removes its own unfinished file if anything goes wrong.
 */
export async function writeNewFile(dir: FileSystemDirectoryHandle, name: string, data: Blob): Promise<void> {
  if (await nameTaken(dir, name)) throw new NameTakenError(name)
  const handle = await dir.getFileHandle(name, { create: true })
  try {
    const writable = await handle.createWritable()
    await writable.write(data)
    await writable.close()
    if ((await handle.getFile()).size !== data.size) throw new Error(`“${name}” was not written in full.`)
  } catch (err) {
    await dir.removeEntry(name).catch(() => undefined)
    throw err
  }
}

/** Writes a file, replacing one that has the same name. Use `writeNewFile` when that file may matter. */
export async function writeFile(dir: FileSystemDirectoryHandle, name: string, data: Blob): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true })
  const writable = await handle.createWritable()
  await writable.write(data)
  await writable.close()
}

/** Creates (or opens) a subfolder, which is where batch output should land. */
export async function ensureSubfolder(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<FileSystemDirectoryHandle> {
  return dir.getDirectoryHandle(name, { create: true })
}

/** Verifies the permission is still granted; handles go stale between visits. */
export async function ensurePermission(
  handle: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite' = 'readwrite',
): Promise<boolean> {
  const withPerms = handle as FileSystemDirectoryHandle & {
    queryPermission?: (d: { mode: string }) => Promise<PermissionState>
    requestPermission?: (d: { mode: string }) => Promise<PermissionState>
  }
  if (!withPerms.queryPermission) return true
  if ((await withPerms.queryPermission({ mode })) === 'granted') return true
  return (await withPerms.requestPermission?.({ mode })) === 'granted'
}

// --- batch running ---

export type BatchProgress = {
  done: number
  total: number
  current: string
  failed: { name: string; reason: string }[]
}

export type BatchResult = {
  outputs: { name: string; blob: Blob }[]
  failed: { name: string; reason: string }[]
}

/**
 * Applies `process` to each file in turn, collecting failures instead of
 * aborting: one corrupt image in a folder of two hundred should not throw
 * away the other 199 results.
 */
export async function runBatch(
  files: PickedFile[],
  process: (file: File) => Promise<{ name: string; blob: Blob }>,
  onProgress?: (progress: BatchProgress) => void,
  signal?: AbortSignal,
): Promise<BatchResult> {
  const outputs: { name: string; blob: Blob }[] = []
  const failed: { name: string; reason: string }[] = []

  for (const [index, entry] of files.entries()) {
    if (signal?.aborted) break
    onProgress?.({ done: index, total: files.length, current: entry.relativePath, failed })
    try {
      outputs.push(await process(entry.file))
    } catch (err) {
      failed.push({
        name: entry.relativePath,
        reason: err instanceof Error ? err.message : 'Could not process this file.',
      })
    }
  }

  onProgress?.({ done: files.length, total: files.length, current: '', failed })
  return { outputs, failed }
}
