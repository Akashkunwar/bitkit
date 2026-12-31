import { listBoxes } from './exifBoxes'
import { latin1, viewOf } from './exifTiff'

/**
 * Reads Content Credentials (C2PA): the signed history that cameras, editors
 * and image generators store in a picture. Only what it says is read. Whether
 * the signature is genuine is not checked, and the page says so.
 */
export type Credentials = {
  /** The program that wrote the last entry. */
  program?: string
  title?: string
  /** The name in the certificate it was signed with. */
  signer?: string
  author?: string
  /** What was done, such as "c2pa.created" and "c2pa.edited". */
  actions: string[]
  /** How the picture was made, such as "trainedAlgorithmicMedia". */
  origins: string[]
}

type Cbor = number | bigint | string | boolean | null | undefined | Uint8Array | Cbor[] | Map<Cbor, Cbor>

const DEEPEST = 32

/** The parts of CBOR (RFC 8949) that credentials use. Throws on anything cut short. */
export function readCbor(bytes: Uint8Array): Cbor {
  const view = viewOf(bytes)
  let at = 0
  const amount = (info: number): number => {
    if (info < 24) return info
    const size = [1, 2, 4, 8][info - 24]
    if (!size) throw new RangeError('Not CBOR.')
    let value = 0
    for (let i = 0; i < size; i += 1) value = value * 256 + view.getUint8(at + i)
    at += size
    return value
  }
  const take = (size: number): Uint8Array => {
    if (at + size > bytes.length) throw new RangeError('The data ends early.')
    at += size
    return bytes.subarray(at - size, at)
  }
  const item = (depth: number): Cbor => {
    if (depth > DEEPEST) throw new RangeError('Nested too deep.')
    const head = view.getUint8(at++)
    const [kind, info] = [head >> 5, head & 31]
    const open = info === 31
    const more = (count: number, i: number) => {
      if (!open) return i < count
      if (view.getUint8(at) !== 0xff) return true
      at += 1
      return false
    }
    if (kind === 7) {
      if (info === 20 || info === 21) return info === 21
      if (info === 26 || info === 27) {
        at += info === 26 ? 4 : 8
        return info === 26 ? view.getFloat32(at - 4) : view.getFloat64(at - 8)
      }
      if (info === 24 || info === 25) at += info - 23
      return null
    }
    const count = open ? 0 : amount(info)
    if (kind === 0) return count
    if (kind === 1) return -1 - count
    if (kind === 6) return item(depth + 1)
    if (kind === 2 || kind === 3) {
      if (!open) return kind === 2 ? take(count) : new TextDecoder().decode(take(count))
      const parts: Cbor[] = []
      while (more(0, 0)) parts.push(item(depth + 1))
      return kind === 3 ? parts.join('') : null
    }
    if (kind === 4) {
      const list: Cbor[] = []
      for (let i = 0; more(count, i); i += 1) list.push(item(depth + 1))
      return list
    }
    const map = new Map<Cbor, Cbor>()
    for (let i = 0; more(count, i); i += 1) {
      const key = item(depth + 1)
      map.set(key, item(depth + 1))
    }
    return map
  }
  return item(0)
}

type Leaf = { label: string; type: string; data: Uint8Array }

/** Walks the nested boxes. Each entry of the history is a box of its own; the last one is the current one. */
function leaves(bytes: Uint8Array, from: number, to: number, label: string, depth = 0): Leaf[] {
  const out: Leaf[] = []
  let name = label
  for (const box of listBoxes(bytes, from, to)) {
    if (box.type === 'jumd') {
      // A 16-byte kind, one byte of switches, and a name when the second switch is on.
      if (bytes[box.start + 16] & 2) name = latin1(bytes, box.start + 17, box.end - box.start - 17).split('\0')[0]
    } else if (box.type === 'jumb') {
      if (depth < DEEPEST) out.push(...leaves(bytes, box.start, box.end, '', depth + 1))
    } else out.push({ label: name, type: box.type, data: bytes.subarray(box.start, box.end) })
  }
  return out
}

/** The boxes of one entry of the history. */
function entries(bytes: Uint8Array): Leaf[][] {
  const store = listBoxes(bytes, 0, bytes.length).find((box) => box.type === 'jumb')
  if (!store) return []
  return listBoxes(bytes, store.start, store.end)
    .filter((box) => box.type === 'jumb')
    .map((box) => leaves(bytes, box.start, box.end, ''))
}

const asMap = (value: Cbor) => (value instanceof Map ? value : null)
const asText = (value: Cbor) => (typeof value === 'string' && value.trim() ? value.trim() : undefined)
const asList = (value: Cbor) => (Array.isArray(value) ? value : [])

function decoded(leaf: Leaf | undefined): Cbor {
  if (!leaf) return null
  try {
    return readCbor(leaf.data)
  } catch {
    return null
  }
}

/** "Adobe_Photoshop/26.0 adobe_c2pa/0.7" is written for programs. */
const readable = (name: string | undefined) => name?.split(' ')[0].replaceAll('_', ' ').replace('/', ' ')

async function signerOf(signature: Cbor): Promise<string | undefined> {
  const [head, open] = asList(signature)
  const chains = [open, head instanceof Uint8Array && head.length ? decoded({ label: '', type: '', data: head }) : null]
  for (const map of chains.map(asMap)) {
    const chain = map?.get(33) ?? map?.get('x5chain')
    const first = Array.isArray(chain) ? chain[0] : chain
    if (!(first instanceof Uint8Array)) continue
    try {
      const { readCertificate } = await import('./certs/certificate')
      const { organisation, name } = readCertificate(first).owner
      return organisation || name || undefined
    } catch {
      return undefined
    }
  }
  return undefined
}

/** Some formats put a few bytes of their own before the first box. */
function fromFirstBox(bytes: Uint8Array): Uint8Array {
  const at = latin1(bytes, 0, 64).indexOf('jumb')
  return at > 4 ? bytes.subarray(at - 4) : bytes
}

export async function readCredentials(bytes: Uint8Array): Promise<Credentials | null> {
  const all = entries(fromFirstBox(bytes))
  const last = all.at(-1)
  if (!last) return null
  const find = (list: Leaf[], start: string) =>
    list.find((leaf) => leaf.label.startsWith(start) && leaf.type === 'cbor')
  const claim = asMap(decoded(find(last, 'c2pa.claim')))
  const info = claim?.get('claim_generator_info')
  const program = asMap(Array.isArray(info) ? info[0] : (info ?? null))

  const actions = new Set<string>()
  const origins = new Set<string>()
  for (const entry of all) {
    for (const leaf of entry.filter(({ label }) => label.startsWith('c2pa.actions'))) {
      for (const action of asList(asMap(decoded(leaf))?.get('actions'))) {
        const name = asText(asMap(action)?.get('action'))
        const origin = asText(asMap(action)?.get('digitalSourceType'))
        if (name) actions.add(name)
        if (origin) origins.add(origin.split('/').at(-1)!)
      }
    }
  }

  let author: string | undefined
  const work = last.find((leaf) => leaf.type === 'json' && leaf.label.startsWith('stds.schema-org.CreativeWork'))
  if (work) {
    try {
      const made = (JSON.parse(new TextDecoder().decode(work.data)) as { author?: { name?: unknown }[] }).author
      if (typeof made?.[0]?.name === 'string') author = made[0].name
    } catch {
      // Not JSON after all.
    }
  }
  return {
    program: asText(program?.get('name')) ?? readable(asText(claim?.get('claim_generator'))),
    title: asText(claim?.get('dc:title')),
    signer: await signerOf(decoded(find(last, 'c2pa.signature'))),
    author,
    actions: [...actions],
    origins: [...origins],
  }
}
