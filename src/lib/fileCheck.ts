/**
 * Duplicate finding, byte comparison and folder summaries for local files.
 *
 * Files are read in slices, never all at once, so a folder of large videos
 * does not have to fit in memory. WebCrypto hashes files up to 256 MB in one
 * call; bigger ones go through the streaming SHA-256 below.
 */

import { hashFile, HASH_MAX_BYTES } from './checksum'
import { hexRows } from './hex'

export type FileItem = { file: File; path: string }

export function itemPath(file: File): string {
  return file.webkitRelativePath || file.name
}

// --- streaming SHA-256 ---

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98,
  0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8,
  0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819,
  0xd6990624, 0xf40e3585, 0x106aa070, 0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7,
  0xc67178f2,
])

/** Incremental SHA-256 for inputs too large to hand to WebCrypto in one piece. */
export class Sha256 {
  private h = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ])
  private readonly w = new Uint32Array(64)
  private readonly buf = new Uint8Array(64)
  private bufLen = 0
  private bytes = 0

  update(data: Uint8Array): this {
    let i = 0
    this.bytes += data.length
    if (this.bufLen) {
      const take = Math.min(64 - this.bufLen, data.length)
      this.buf.set(data.subarray(0, take), this.bufLen)
      this.bufLen += take
      i = take
      if (this.bufLen === 64) {
        this.block(this.buf, 0)
        this.bufLen = 0
      }
    }
    for (; i + 64 <= data.length; i += 64) this.block(data, i)
    if (i < data.length) {
      this.buf.set(data.subarray(i), 0)
      this.bufLen = data.length - i
    }
    return this
  }

  hex(): string {
    const bitsHi = Math.floor((this.bytes * 8) / 0x1_0000_0000)
    const bitsLo = (this.bytes * 8) >>> 0
    const padLen = this.bufLen < 56 ? 56 - this.bufLen : 120 - this.bufLen
    const tail = new Uint8Array(padLen + 8)
    tail[0] = 0x80
    const view = new DataView(tail.buffer)
    view.setUint32(padLen, bitsHi, false)
    view.setUint32(padLen + 4, bitsLo, false)
    const saved = this.bytes
    this.update(tail)
    this.bytes = saved
    return [...this.h].map((x) => x.toString(16).padStart(8, '0')).join('')
  }

  private block(data: Uint8Array, at: number): void {
    const w = this.w
    for (let i = 0; i < 16; i += 1) {
      const j = at + i * 4
      w[i] = ((data[j] << 24) | (data[j + 1] << 16) | (data[j + 2] << 8) | data[j + 3]) >>> 0
    }
    for (let i = 16; i < 64; i += 1) {
      const a = w[i - 15]
      const b = w[i - 2]
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, h] = this.h
    for (let i = 0; i < 64; i += 1) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))
      const ch = (e & f) ^ (~e & g)
      const t1 = (h + s1 + ch + K[i] + w[i]) >>> 0
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (s0 + maj) >>> 0
      h = g
      g = f
      f = e
      e = (d + t1) >>> 0
      d = c
      c = b
      b = a
      a = (t1 + t2) >>> 0
    }
    const H = this.h
    H[0] += a
    H[1] += b
    H[2] += c
    H[3] += d
    H[4] += e
    H[5] += f
    H[6] += g
    H[7] += h
  }
}

const SLICE = 8 * 1024 * 1024

/** SHA-256 of a blob as hex; reports progress from 0 to 1. */
export async function sha256Blob(blob: Blob, onProgress?: (fraction: number) => void): Promise<string> {
  if (blob.size <= HASH_MAX_BYTES && typeof crypto !== 'undefined' && crypto.subtle)
    return hashFile(blob, 'SHA-256', onProgress)
  const hash = new Sha256()
  for (let offset = 0; offset < blob.size; offset += SLICE) {
    hash.update(new Uint8Array(await blob.slice(offset, offset + SLICE).arrayBuffer()))
    onProgress?.(Math.min(1, (offset + SLICE) / blob.size))
  }
  onProgress?.(1)
  return hash.hex()
}

// --- duplicates ---

export type DuplicateGroup = { hash: string; size: number; paths: string[]; wasted: number }

/** Groups of two or more same-size items; empty files are left out. */
export function sameSizeGroups<T extends { size: number }>(items: T[]): T[][] {
  const bySize = new Map<number, T[]>()
  for (const item of items) {
    if (!item.size) continue
    const list = bySize.get(item.size)
    if (list) list.push(item)
    else bySize.set(item.size, [item])
  }
  return [...bySize.values()].filter((group) => group.length > 1)
}

export type DupeProgress = { done: number; total: number; bytesDone: number; bytesTotal: number; current: string }

/**
 * Finds files with identical content. Only files that share a size are hashed.
 * `hash` is injectable for tests.
 */
export async function findDuplicates(
  items: FileItem[],
  onProgress?: (progress: DupeProgress) => void,
  hash: (file: File, onFraction: (f: number) => void) => Promise<string> = sha256Blob,
  signal?: { cancelled: boolean },
): Promise<DuplicateGroup[]> {
  const candidates = sameSizeGroups(items.map((item) => ({ ...item, size: item.file.size })))
  const flat = candidates.flat()
  const bytesTotal = flat.reduce((sum, item) => sum + item.size, 0)
  let bytesDone = 0
  let done = 0
  const groups: DuplicateGroup[] = []
  for (const group of candidates) {
    const byHash = new Map<string, string[]>()
    for (const item of group) {
      if (signal?.cancelled) return groups
      const digest = await hash(item.file, (f) =>
        onProgress?.({
          done,
          total: flat.length,
          bytesDone: bytesDone + f * item.size,
          bytesTotal,
          current: item.path,
        }),
      )
      bytesDone += item.size
      done += 1
      onProgress?.({ done, total: flat.length, bytesDone, bytesTotal, current: item.path })
      byHash.set(digest, [...(byHash.get(digest) ?? []), item.path])
    }
    for (const [digest, paths] of byHash) {
      if (paths.length < 2) continue
      paths.sort((a, b) => a.localeCompare(b))
      groups.push({ hash: digest, size: group[0].size, paths, wasted: group[0].size * (paths.length - 1) })
    }
  }
  groups.sort((a, b) => b.wasted - a.wasted)
  return groups
}

function csvCell(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

export function duplicatesToCsv(groups: DuplicateGroup[]): string {
  const rows = ['group,path,bytes,sha256']
  groups.forEach((group, i) => {
    for (const path of group.paths) rows.push([String(i + 1), csvCell(path), String(group.size), group.hash].join(','))
  })
  return `${rows.join('\n')}\n`
}

// --- compare ---

export type CompareState = {
  differing: number
  firstDiff: number | null
  /** Offsets of the first few separate differences, at least a row apart. */
  samples: number[]
}

export function newCompareState(): CompareState {
  return { differing: 0, firstDiff: null, samples: [] }
}

/** Compares two equal-length chunks that start at `base`, updating `state`. */
export function compareChunk(a: Uint8Array, b: Uint8Array, base: number, state: CompareState, maxSamples = 4): void {
  const len = Math.min(a.length, b.length)
  for (let i = 0; i < len; i += 1) {
    if (a[i] === b[i]) continue
    const at = base + i
    state.differing += 1
    if (state.firstDiff == null) state.firstDiff = at
    const last = state.samples[state.samples.length - 1]
    if (state.samples.length < maxSamples && (last == null || at - last >= 32)) state.samples.push(at)
  }
}

export type CompareResult = CompareState & {
  identical: boolean
  sizeA: number
  sizeB: number
  /** Bytes past the end of the shorter file. */
  extra: number
}

export async function compareBlobs(
  a: Blob,
  b: Blob,
  onProgress?: (fraction: number) => void,
  chunk = 4 * 1024 * 1024,
): Promise<CompareResult> {
  const state = newCompareState()
  const common = Math.min(a.size, b.size)
  for (let offset = 0; offset < common; offset += chunk) {
    const end = Math.min(common, offset + chunk)
    const [x, y] = await Promise.all([a.slice(offset, end).arrayBuffer(), b.slice(offset, end).arrayBuffer()])
    compareChunk(new Uint8Array(x), new Uint8Array(y), offset, state)
    onProgress?.(end / Math.max(1, common))
  }
  const extra = Math.abs(a.size - b.size)
  if (extra && state.firstDiff == null) state.firstDiff = common
  if (extra && state.samples.length < 4 && !state.samples.includes(common)) state.samples.push(common)
  return {
    ...state,
    identical: state.differing === 0 && extra === 0,
    sizeA: a.size,
    sizeB: b.size,
    extra,
  }
}

export type HexLine = { offset: string; cells: string[]; ascii: string; start: number }

/** Hex rows around `at` (two rows before, two after), with absolute offsets. */
export function hexAround(bytes: Uint8Array, sliceStart: number): HexLine[] {
  return hexRows(bytes).map((row, i) => {
    const start = sliceStart + i * 16
    return {
      offset: start.toString(16).padStart(8, '0'),
      cells: row.hex ? row.hex.split(' ') : [],
      ascii: row.ascii,
      start,
    }
  })
}

export function contextWindow(at: number, size: number): { start: number; end: number } {
  const start = Math.max(0, Math.floor(at / 16) * 16 - 32)
  return { start, end: Math.min(size, start + 80) }
}

// --- folder overview ---

export type BroadType =
  | 'Images'
  | 'Video'
  | 'Audio'
  | 'Documents'
  | 'Spreadsheets'
  | 'Slides'
  | 'Archives'
  | 'Code'
  | 'Text'
  | 'Fonts'
  | 'Other'

const TYPE_EXT: Record<Exclude<BroadType, 'Other'>, string[]> = {
  Images: [
    'jpg',
    'jpeg',
    'png',
    'gif',
    'webp',
    'avif',
    'heic',
    'heif',
    'bmp',
    'tif',
    'tiff',
    'svg',
    'ico',
    'raw',
    'cr2',
    'nef',
    'dng',
    'psd',
  ],
  Video: ['mp4', 'mov', 'mkv', 'webm', 'avi', 'm4v', 'wmv', 'flv', '3gp', 'mts', 'ts'],
  Audio: ['mp3', 'wav', 'flac', 'aac', 'm4a', 'ogg', 'opus', 'wma', 'aiff', 'aif', 'mid', 'midi'],
  Documents: ['pdf', 'doc', 'docx', 'odt', 'rtf', 'pages', 'epub'],
  Spreadsheets: ['xls', 'xlsx', 'ods', 'csv', 'tsv', 'numbers'],
  Slides: ['ppt', 'pptx', 'odp', 'key'],
  Archives: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'dmg', 'iso', 'apk'],
  Code: [
    'js',
    'mjs',
    'cjs',
    'jsx',
    'ts',
    'tsx',
    'py',
    'rb',
    'go',
    'rs',
    'java',
    'kt',
    'swift',
    'c',
    'h',
    'cpp',
    'hpp',
    'cs',
    'php',
    'html',
    'htm',
    'css',
    'scss',
    'json',
    'xml',
    'yml',
    'yaml',
    'toml',
    'sh',
    'sql',
    'vue',
    'svelte',
  ],
  Text: ['txt', 'md', 'markdown', 'log', 'ini', 'cfg', 'conf', 'srt', 'vtt', 'tex'],
  Fonts: ['ttf', 'otf', 'woff', 'woff2', 'eot'],
}

const EXT_TYPE = new Map<string, BroadType>()
for (const [type, list] of Object.entries(TYPE_EXT) as [BroadType, string[]][])
  for (const ext of list) if (!EXT_TYPE.has(ext)) EXT_TYPE.set(ext, type)

export function extensionOf(path: string): string {
  const name = path.split('/').pop() ?? path
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : ''
}

export function broadType(path: string): BroadType {
  return EXT_TYPE.get(extensionOf(path)) ?? 'Other'
}

export type Tally = { key: string; files: number; bytes: number }

export type TreeNode = { name: string; path: string; bytes: number; files: number; children: TreeNode[] }

export type Overview = {
  files: number
  bytes: number
  byExtension: Tally[]
  byType: Tally[]
  largest: { path: string; bytes: number }[]
  tree: TreeNode
}

function tallyAdd(map: Map<string, Tally>, key: string, bytes: number) {
  const hit = map.get(key)
  if (hit) {
    hit.files += 1
    hit.bytes += bytes
  } else map.set(key, { key, files: 1, bytes })
}

export function folderOverview(items: { path: string; size: number }[], largestCount = 20): Overview {
  const byExt = new Map<string, Tally>()
  const byType = new Map<string, Tally>()
  const root: TreeNode = { name: '', path: '', bytes: 0, files: 0, children: [] }
  const index = new Map<string, TreeNode>([['', root]])
  let bytes = 0
  for (const item of items) {
    bytes += item.size
    tallyAdd(byExt, extensionOf(item.path) ? `.${extensionOf(item.path)}` : '(none)', item.size)
    tallyAdd(byType, broadType(item.path), item.size)
    const parts = item.path.split('/').slice(0, -1)
    root.bytes += item.size
    root.files += 1
    let path = ''
    let parent = root
    for (const part of parts) {
      path = path ? `${path}/${part}` : part
      let node = index.get(path)
      if (!node) {
        node = { name: part, path, bytes: 0, files: 0, children: [] }
        index.set(path, node)
        parent.children.push(node)
      }
      node.bytes += item.size
      node.files += 1
      parent = node
    }
  }
  const sortTree = (node: TreeNode) => {
    node.children.sort((a, b) => b.bytes - a.bytes || a.name.localeCompare(b.name))
    node.children.forEach(sortTree)
  }
  sortTree(root)
  // A single top folder (the one the user picked) becomes the root.
  const top = root.children.length === 1 && root.children[0].files === root.files ? root.children[0] : root
  const largest = [...items]
    .sort((a, b) => b.size - a.size)
    .slice(0, largestCount)
    .map((item) => ({ path: item.path, bytes: item.size }))
  const order = (a: Tally, b: Tally) => b.bytes - a.bytes || b.files - a.files
  return {
    files: items.length,
    bytes,
    byExtension: [...byExt.values()].sort(order),
    byType: [...byType.values()].sort(order),
    largest,
    tree: top,
  }
}
