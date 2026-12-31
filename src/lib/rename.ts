import { nameKey, writeNewFile } from './folder'

export function splitName(filename: string): { stem: string; ext: string } {
  const base = filename.split(/[/\\]/).pop() ?? filename
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return { stem: base, ext: '' }
  return { stem: base.slice(0, dot), ext: base.slice(dot + 1) }
}

const TOKENS = /\.?\{ext\}|\{(?:name|nn|n|date|time)\}/g

export function applyRename(filename: string, pattern: string, index: number, date = new Date()): string {
  const { stem, ext } = splitName(filename)
  const pad = (value: number) => String(value).padStart(2, '0')
  const n = index + 1
  // One pass, so a file really called "a{n}.txt" or "cost$$.txt" keeps its own characters.
  return pattern.replace(TOKENS, (token) => {
    switch (token) {
      case '{name}':
        return stem
      case '{n}':
        return String(n)
      case '{nn}':
        return pad(n)
      case '{date}':
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
      case '{time}':
        return `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
      default:
        // A file with no extension must not end in a dot: Windows and Chrome refuse such names.
        return ext ? token.replace('{ext}', () => ext) : ''
    }
  })
}

/** Rows keep the order of the files they came from, so row 3 is always file 3 even when names repeat. */
export type RenamePlan = { from: string; to: string }

export class RenameError extends Error {
  constructor(
    readonly code: 'no-token' | 'bad-name' | 'twice',
    message: string,
    readonly from = '',
    readonly to = '',
  ) {
    super(message)
    this.name = 'RenameError'
  }
}

export function planRename(names: string[], pattern: string, date = new Date()): RenamePlan[] {
  if (!pattern.includes('{')) throw new RenameError('no-token', 'Use at least one token, such as {name} or {n}.')
  const planned = names.map((from, index) => ({ from, to: applyRename(from, pattern, index, date).trim() }))
  const seen = new Set<string>()
  for (const { from, to } of planned) {
    if (!to || to === '.' || to === '..' || /[/\\]/.test(to)) {
      throw new RenameError(
        'bad-name',
        `“${from}” would become “${to || 'an empty name'}”, which is not a file name.`,
        from,
        to,
      )
    }
    const key = nameKey(to)
    if (seen.has(key)) {
      throw new RenameError('twice', `“${to}” would be used twice. Put {n} in the pattern.`, from, to)
    }
    seen.add(key)
  }
  return planned
}

/** A planned name that would overwrite a file or folder which is not itself being renamed. */
export function conflictsWithExisting(planned: RenamePlan[], existing: string[]): string | null {
  const leaving = new Set(planned.map((row) => row.from))
  const staying = new Set(existing.filter((name) => !leaving.has(name)).map(nameKey))
  for (const row of planned) {
    if (row.from !== row.to && staying.has(nameKey(row.to))) return row.to
  }
  return null
}

/** Hidden and system files, which a rename would break rather than tidy. */
export function leaveAlone(name: string): boolean {
  // An older version of this tool could stop halfway and leave these behind. List them, so they can be rescued.
  if (name.startsWith('.bitkit-rename-')) return false
  return (
    name.startsWith('.') || /^(desktop\.ini|thumbs\.db|icon\r)$/i.test(name) || /\.(crswap|crdownload)$/i.test(name)
  )
}

/** `row` is the position in the plan. A row in a swap takes two steps, through a spare name. */
export type RenameStep = { row: number; from: string; to: string }

/**
 * Orders the renames so that a name is always free before it is used. When
 * files swap names (a to b, b to a), or only the capitals change, one file
 * waits under a spare name.
 */
export function renameSteps(planned: RenamePlan[], taken: Iterable<string> = []): RenameStep[] {
  const used = new Set([...taken].map(nameKey))
  for (const row of planned) used.add(nameKey(row.from)).add(nameKey(row.to))

  const at = planned.map((row) => row.from)
  const holders = new Map<string, Set<number>>()
  const wantedBy = new Map<string, number>()
  planned.forEach((row, index) => {
    if (row.from === row.to) return
    const key = nameKey(row.from)
    holders.set(key, (holders.get(key) ?? new Set()).add(index))
    wantedBy.set(nameKey(row.to), index)
  })

  const steps: RenameStep[] = []
  const done = new Set<number>()
  const free = (index: number) => !holders.get(nameKey(planned[index].to))?.size
  const ready: number[] = []
  const leave = (index: number) => {
    const key = nameKey(at[index])
    holders.get(key)?.delete(index)
    const waiting = wantedBy.get(key)
    if (waiting !== undefined && !done.has(waiting) && free(waiting)) ready.push(waiting)
  }
  const drain = () => {
    for (let index = ready.pop(); index !== undefined; index = ready.pop()) {
      if (done.has(index)) continue
      done.add(index)
      steps.push({ row: index, from: at[index], to: planned[index].to })
      leave(index)
    }
  }

  const moving = planned.flatMap((row, index) => (row.from === row.to ? [] : [index]))
  for (const index of moving) if (free(index)) ready.push(index)
  ready.reverse()
  drain()
  for (const index of moving) {
    if (done.has(index)) continue
    const spare = spareName(planned[index].from, used)
    steps.push({ row: index, from: at[index], to: spare })
    leave(index)
    at[index] = spare
    if (free(index)) ready.push(index)
    drain()
  }
  return steps
}

/** Readable on purpose: if the power goes out mid-swap, the owner can still tell which file this is. */
function spareName(name: string, used: Set<string>): string {
  for (let n = 1; ; n += 1) {
    const spare = n === 1 ? `renaming ${name}` : `renaming ${n} ${name}`
    if (used.has(nameKey(spare))) continue
    used.add(nameKey(spare))
    return spare
  }
}

export type RenameOutcome = {
  /** Rows that now have their new name. Reversed, they are the undo. */
  renamed: RenamePlan[]
  failed: { from: string; to: string; error: unknown } | null
  stopped: boolean
  /** Files that could be moved neither forward nor back, with the name they have now. */
  stranded: { from: string; now: string }[]
}

/**
 * Renames inside a real folder. The browser has no rename for these files, so
 * each one is copied to its new name and the old one is removed only once the
 * copy is complete. It stops at the first problem, so every file is always
 * whole under one name or the other, and nothing is overwritten.
 */
export async function renameInFolder(
  dir: FileSystemDirectoryHandle,
  planned: RenamePlan[],
  options: { taken?: Iterable<string>; onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {},
): Promise<RenameOutcome> {
  const steps = renameSteps(planned, options.taken)
  const total = new Set(steps.map((step) => step.row)).size
  const renamed: RenamePlan[] = []
  const waiting = new Map<number, string>()
  let failed: RenameOutcome['failed'] = null
  let stopped = false

  for (const step of steps) {
    // A swap that has started is finished first, so stopping never leaves a spare name behind.
    if (options.signal?.aborted && !waiting.size) {
      stopped = true
      break
    }
    const row = planned[step.row]
    try {
      await moveFile(dir, step.from, step.to)
    } catch (error) {
      failed = { ...row, error }
      break
    }
    if (step.to === row.to) {
      waiting.delete(step.row)
      renamed.push(row)
      options.onProgress?.(renamed.length, total)
    } else {
      waiting.set(step.row, step.to)
    }
  }

  const stranded: RenameOutcome['stranded'] = []
  for (const [row, now] of waiting) {
    const { from } = planned[row]
    try {
      await moveFile(dir, now, from)
    } catch {
      stranded.push({ from, now })
    }
  }
  return { renamed, failed, stopped, stranded }
}

async function moveFile(dir: FileSystemDirectoryHandle, from: string, to: string): Promise<void> {
  const source = await dir.getFileHandle(from)
  await writeNewFile(dir, to, await source.getFile())
  try {
    await dir.removeEntry(from)
  } catch (err) {
    await dir.removeEntry(to).catch(() => undefined)
    throw err
  }
}
