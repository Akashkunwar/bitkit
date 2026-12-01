/**
 * IPv4 and IPv6 address maths for the IP & subnet tool. Addresses are held as
 * bigint so one set of range and split helpers serves both families. The
 * plain IPv4 CIDR breakdown reuses `parseSubnet` from `subnet.ts`.
 */
import { parseSubnet, type Subnet } from './subnet'

export type Family = 4 | 6

const V4_BITS = 32
const V6_BITS = 128
const ALL_V4 = (1n << 32n) - 1n
const ALL_V6 = (1n << 128n) - 1n

function bitsOf(family: Family): number {
  return family === 4 ? V4_BITS : V6_BITS
}

function allOf(family: Family): bigint {
  return family === 4 ? ALL_V4 : ALL_V6
}

export function maskOf(prefix: number, family: Family): bigint {
  const bits = bitsOf(family)
  if (prefix <= 0) return 0n
  return (allOf(family) >> BigInt(bits - prefix)) << BigInt(bits - prefix)
}

/* ---------- IPv4 ---------- */

export function parseIpv4(text: string): bigint | null {
  const parts = text.trim().split('.')
  if (parts.length !== 4) return null
  let value = 0n
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null
    const n = Number(part)
    if (n > 255) return null
    value = (value << 8n) | BigInt(n)
  }
  return value
}

export function formatIpv4(value: bigint): string {
  return [24n, 16n, 8n, 0n].map((shift) => String((value >> shift) & 255n)).join('.')
}

function maskToPrefix(mask: bigint): number | null {
  let prefix = 0
  let seenZero = false
  for (let bit = 31; bit >= 0; bit -= 1) {
    const on = (mask >> BigInt(bit)) & 1n
    if (on && seenZero) return null
    if (on) prefix += 1
    else seenZero = true
  }
  return prefix
}

export type SpecialRange = { cidr: string; label: string; kind: 'private' | 'special' | 'public' }

const V4_SPECIAL: SpecialRange[] = [
  { cidr: '0.0.0.0/8', label: 'This network (RFC 791)', kind: 'special' },
  { cidr: '10.0.0.0/8', label: 'Private (RFC 1918)', kind: 'private' },
  { cidr: '100.64.0.0/10', label: 'Shared address space, carrier NAT (RFC 6598)', kind: 'special' },
  { cidr: '127.0.0.0/8', label: 'Loopback', kind: 'special' },
  { cidr: '169.254.0.0/16', label: 'Link-local (RFC 3927)', kind: 'special' },
  { cidr: '172.16.0.0/12', label: 'Private (RFC 1918)', kind: 'private' },
  { cidr: '192.0.0.0/24', label: 'IETF protocol assignments', kind: 'special' },
  { cidr: '192.0.2.0/24', label: 'Documentation, TEST-NET-1', kind: 'special' },
  { cidr: '192.88.99.0/24', label: '6to4 relay anycast (deprecated)', kind: 'special' },
  { cidr: '192.168.0.0/16', label: 'Private (RFC 1918)', kind: 'private' },
  { cidr: '198.18.0.0/15', label: 'Benchmarking (RFC 2544)', kind: 'special' },
  { cidr: '198.51.100.0/24', label: 'Documentation, TEST-NET-2', kind: 'special' },
  { cidr: '203.0.113.0/24', label: 'Documentation, TEST-NET-3', kind: 'special' },
  { cidr: '224.0.0.0/4', label: 'Multicast', kind: 'special' },
  { cidr: '255.255.255.255/32', label: 'Limited broadcast', kind: 'special' },
  { cidr: '240.0.0.0/4', label: 'Reserved for future use', kind: 'special' },
]

function inCidr(value: bigint, cidr: string, family: Family): boolean {
  const [addr, len] = cidr.split('/')
  const base = family === 4 ? parseIpv4(addr) : parseIpv6(addr)
  if (base == null) return false
  const mask = maskOf(Number(len), family)
  return (value & mask) === (base & mask)
}

export function ipv4Type(value: bigint): SpecialRange {
  return (
    V4_SPECIAL.find((range) => inCidr(value, range.cidr, 4)) ?? {
      cidr: '',
      label: 'Public (globally routable)',
      kind: 'public',
    }
  )
}

export function ipv4Class(value: bigint): string {
  const first = Number(value >> 24n)
  if (first < 128) return 'A'
  if (first < 192) return 'B'
  if (first < 224) return 'C'
  if (first < 240) return 'D (multicast)'
  return 'E (reserved)'
}

export function binaryIpv4(value: bigint): string {
  return [24n, 16n, 8n, 0n].map((shift) => ((value >> shift) & 255n).toString(2).padStart(8, '0')).join('.')
}

export type Ipv4Cidr = Subnet & {
  integer: number
  className: string
  type: SpecialRange
  binary: { address: string; mask: string; network: string; broadcast: string }
}

/** Accepts `10.0.0.5/24`, `10.0.0.5 255.255.255.0`, `10.0.0.5/255.255.255.0`, or a bare address (/32). */
export function ipv4Cidr(input: string): Ipv4Cidr {
  const raw = input.trim()
  const [addrText, rest] = raw.includes('/') ? raw.split('/') : raw.split(/\s+/)
  const address = parseIpv4(addrText ?? '')
  if (address == null) throw new Error('Use an IPv4 address and a prefix, like 192.168.1.10/24.')
  let prefix = 32
  if (rest != null && rest.trim() !== '') {
    const text = rest.trim()
    if (/^\d{1,2}$/.test(text)) prefix = Number(text)
    else {
      const mask = parseIpv4(text)
      const fromMask = mask == null ? null : maskToPrefix(mask)
      if (fromMask == null) throw new Error('That mask is not contiguous. Use a prefix like /24 or 255.255.255.0.')
      prefix = fromMask
    }
  }
  if (prefix > 32) throw new Error('An IPv4 prefix runs from /0 to /32.')
  const base = parseSubnet(`${formatIpv4(address)}/${prefix}`)
  const mask = maskOf(prefix, 4)
  const network = address & mask
  const broadcast = network | (ALL_V4 ^ mask)
  return {
    ...base,
    integer: Number(address),
    className: ipv4Class(address),
    type: ipv4Type(address),
    binary: {
      address: binaryIpv4(address),
      mask: binaryIpv4(mask),
      network: binaryIpv4(network),
      broadcast: binaryIpv4(broadcast),
    },
  }
}

/* ---------- IPv6 ---------- */

/** Parses an IPv6 address (with `::`, an embedded IPv4 tail, or a `%zone`) to a 128-bit bigint. */
export function parseIpv6(text: string): bigint | null {
  let raw = text.trim().toLowerCase()
  if (raw.startsWith('[') && raw.endsWith(']')) raw = raw.slice(1, -1)
  const zone = raw.indexOf('%')
  if (zone >= 0) raw = raw.slice(0, zone)
  if (!raw || /[^0-9a-f:.]/.test(raw)) return null
  // Turn a dotted IPv4 tail into two hex groups.
  const lastColon = raw.lastIndexOf(':')
  if (raw.includes('.')) {
    const v4 = parseIpv4(raw.slice(lastColon + 1))
    if (v4 == null || lastColon < 0) return null
    raw = `${raw.slice(0, lastColon + 1)}${(v4 >> 16n).toString(16)}:${(v4 & 0xffffn).toString(16)}`
  }
  const halves = raw.split('::')
  if (halves.length > 2) return null
  const head = halves[0] ? halves[0].split(':') : []
  const tail = halves.length === 2 && halves[1] ? halves[1].split(':') : []
  const groups = halves.length === 2 ? head.length + tail.length : head.length
  if (halves.length === 2 ? groups > 7 : groups !== 8) return null
  const fill = halves.length === 2 ? new Array<string>(8 - groups).fill('0') : []
  const all = [...head, ...fill, ...tail]
  let value = 0n
  for (const group of all) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null
    value = (value << 16n) | BigInt(parseInt(group, 16))
  }
  return value
}

function groupsOf(value: bigint): number[] {
  const out: number[] = []
  for (let i = 7; i >= 0; i -= 1) out.push(Number((value >> BigInt(i * 16)) & 0xffffn))
  return out
}

export function expandIpv6(value: bigint): string {
  return groupsOf(value)
    .map((g) => g.toString(16).padStart(4, '0'))
    .join(':')
}

/** RFC 5952 text: lowercase, no leading zeros, the longest run of two or more zero groups as `::`. */
export function compressIpv6(value: bigint): string {
  const groups = groupsOf(value)
  let bestStart = -1
  let bestLen = 0
  for (let i = 0; i < 8;) {
    if (groups[i] !== 0) {
      i += 1
      continue
    }
    let j = i
    while (j < 8 && groups[j] === 0) j += 1
    if (j - i > bestLen) {
      bestStart = i
      bestLen = j - i
    }
    i = j
  }
  const hex = groups.map((g) => g.toString(16))
  if (bestLen < 2) return hex.join(':')
  const left = hex.slice(0, bestStart).join(':')
  const right = hex.slice(bestStart + bestLen).join(':')
  return `${left}::${right}`
}

const V6_TYPES: { cidr: string; label: string }[] = [
  { cidr: '::/128', label: 'Unspecified' },
  { cidr: '::1/128', label: 'Loopback' },
  { cidr: '::ffff:0:0/96', label: 'IPv4-mapped' },
  { cidr: '64:ff9b::/96', label: 'IPv4/IPv6 translation (NAT64)' },
  { cidr: '100::/64', label: 'Discard-only' },
  { cidr: '2001::/32', label: 'Teredo' },
  { cidr: '2001:db8::/32', label: 'Documentation' },
  { cidr: '2002::/16', label: '6to4' },
  { cidr: 'fc00::/7', label: 'Unique local (ULA)' },
  { cidr: 'fe80::/10', label: 'Link-local' },
  { cidr: 'ff00::/8', label: 'Multicast' },
  { cidr: '2000::/3', label: 'Global unicast' },
]

export function ipv6Type(value: bigint): string {
  return V6_TYPES.find((range) => inCidr(value, range.cidr, 6))?.label ?? 'Reserved'
}

export type Ipv6Cidr = {
  address: string
  expanded: string
  compressed: string
  prefix: number
  network: string
  first: string
  last: string
  /** Addresses in the prefix, exact. */
  count: bigint
  type: string
  /** The dotted IPv4 inside an IPv4-mapped address. */
  mappedIpv4: string | null
  /** The reverse DNS name under ip6.arpa. */
  reverse: string
}

export function ipv6Cidr(input: string): Ipv6Cidr {
  const raw = input.trim()
  const slash = raw.lastIndexOf('/')
  const addrText = slash >= 0 ? raw.slice(0, slash) : raw
  const prefix = slash >= 0 ? Number(raw.slice(slash + 1)) : 128
  const value = parseIpv6(addrText)
  if (value == null) throw new Error('Use an IPv6 address, like 2001:db8::1/64.')
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > 128) throw new Error('An IPv6 prefix runs from /0 to /128.')
  const mask = maskOf(prefix, 6)
  const network = value & mask
  const last = network | (ALL_V6 ^ mask)
  const mapped = inCidr(value, '::ffff:0:0/96', 6) ? formatIpv4(value & ALL_V4) : null
  const nibbles = expandIpv6(value).replace(/:/g, '').split('').reverse().join('.')
  return {
    address: addrText,
    expanded: expandIpv6(value),
    compressed: mapped ? `::ffff:${mapped}` : compressIpv6(value),
    prefix,
    network: `${compressIpv6(network)}/${prefix}`,
    first: compressIpv6(network),
    last: compressIpv6(last),
    count: 1n << BigInt(128 - prefix),
    type: ipv6Type(value),
    mappedIpv4: mapped,
    reverse: `${nibbles}.ip6.arpa`,
  }
}

/* ---------- Generic address helpers ---------- */

export type Parsed = { family: Family; value: bigint }

export function parseAny(text: string): Parsed | null {
  const v4 = parseIpv4(text)
  if (v4 != null) return { family: 4, value: v4 }
  const v6 = parseIpv6(text)
  if (v6 != null) return { family: 6, value: v6 }
  return null
}

export function formatAddress(value: bigint, family: Family): string {
  return family === 4 ? formatIpv4(value) : compressIpv6(value)
}

/** Large counts with thousands separators; bigint keeps IPv6 exact. */
export function groupDigits(value: bigint | number): string {
  return value.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
}

/* ---------- Range to CIDR ---------- */

/** The smallest set of CIDR blocks that exactly covers `start`..`end` (inclusive). */
export function rangeToCidrs(startText: string, endText: string): string[] {
  const start = parseAny(startText)
  const end = parseAny(endText)
  if (!start || !end) throw new Error('Enter a start and an end address.')
  if (start.family !== end.family) throw new Error('Both ends must be IPv4, or both IPv6.')
  if (start.value > end.value) throw new Error('The start address comes after the end address.')
  const family = start.family
  const bits = bitsOf(family)
  const out: string[] = []
  let cur = start.value
  while (cur <= end.value) {
    // Largest block aligned at `cur`.
    let size = 0
    while (size < bits && ((cur >> BigInt(size)) & 1n) === 0n) size += 1
    // Shrink until it fits inside the range.
    while (size > 0 && cur + (1n << BigInt(size)) - 1n > end.value) size -= 1
    out.push(`${formatAddress(cur, family)}/${bits - size}`)
    cur += 1n << BigInt(size)
    if (out.length > 4096) throw new Error('That range needs more than 4,096 blocks.')
  }
  return out
}

/* ---------- Splitting ---------- */

export type Block = { family: Family; network: bigint; prefix: number }

export function parseBlock(input: string): Block {
  const raw = input.trim()
  const [addr, len] = raw.split('/')
  const parsed = parseAny(addr ?? '')
  if (!parsed) throw new Error('Use a block like 10.0.0.0/16 or 2001:db8::/48.')
  const bits = bitsOf(parsed.family)
  const prefix = len == null ? bits : Number(len)
  if (!Number.isInteger(prefix) || prefix < 0 || prefix > bits) throw new Error(`The prefix runs from /0 to /${bits}.`)
  return { family: parsed.family, network: parsed.value & maskOf(prefix, parsed.family), prefix }
}

export type SplitRow = { cidr: string; first: string; last: string; size: bigint }

export type SplitResult = { newPrefix: number; count: bigint; rows: SplitRow[]; truncated: boolean }

/** Splits a block at a longer prefix. Lists at most `limit` subnets. */
export function splitByPrefix(blockText: string, newPrefix: number, limit = 512): SplitResult {
  const block = parseBlock(blockText)
  const bits = bitsOf(block.family)
  if (!Number.isInteger(newPrefix) || newPrefix < block.prefix || newPrefix > bits) {
    throw new Error(`The new prefix must be between /${block.prefix} and /${bits}.`)
  }
  const count = 1n << BigInt(newPrefix - block.prefix)
  const size = 1n << BigInt(bits - newPrefix)
  const rows: SplitRow[] = []
  const shown = count < BigInt(limit) ? Number(count) : limit
  for (let i = 0; i < shown; i += 1) {
    const net = block.network + BigInt(i) * size
    rows.push({
      cidr: `${formatAddress(net, block.family)}/${newPrefix}`,
      first: formatAddress(net, block.family),
      last: formatAddress(net + size - 1n, block.family),
      size,
    })
  }
  return { newPrefix, count, rows, truncated: count > BigInt(shown) }
}

/** Splits into at least `parts` equal subnets (rounded up to a power of two). */
export function splitIntoParts(blockText: string, parts: number, limit = 512): SplitResult {
  if (!Number.isInteger(parts) || parts < 1) throw new Error('Ask for one or more subnets.')
  const block = parseBlock(blockText)
  const extra = Math.ceil(Math.log2(parts))
  if (block.prefix + extra > bitsOf(block.family)) throw new Error('That block is too small to split that many ways.')
  return splitByPrefix(blockText, block.prefix + extra, limit)
}

export type VlsmRow = {
  label: string
  needed: number
  prefix: number
  network: string
  first: string
  last: string
  broadcast: string
  usable: number
  spare: number
}

export type VlsmPlan = { rows: VlsmRow[]; used: number; total: number; free: string[] }

/**
 * Classic IPv4 VLSM: largest request first, each sized to the smallest prefix
 * whose usable hosts (size minus network and broadcast) cover the request.
 * Requests are lines like `Sales 50` or just `50`.
 */
export function vlsmPlan(blockText: string, requestsText: string): VlsmPlan {
  const block = parseBlock(blockText)
  if (block.family !== 4) throw new Error('VLSM planning works on an IPv4 block.')
  const requests = requestsText
    .split(/\n|,|;/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const match = /^(.*?)[\s:=]*(\d+)$/.exec(line)
      if (!match) throw new Error(`Line ${index + 1} needs a host count, like "Sales 50".`)
      const needed = Number(match[2])
      if (needed < 1) throw new Error(`Line ${index + 1} asks for no hosts.`)
      return { label: match[1].trim() || `Subnet ${index + 1}`, needed, order: index }
    })
  if (!requests.length) throw new Error('Add at least one host count.')
  const sorted = [...requests].sort((a, b) => b.needed - a.needed || a.order - b.order)
  const total = 2 ** (32 - block.prefix)
  let offset = 0
  const rows: VlsmRow[] = []
  for (const req of sorted) {
    let hostBits = 2
    while (2 ** hostBits - 2 < req.needed) hostBits += 1
    const size = 2 ** hostBits
    if (offset + size > total || hostBits > 32 - block.prefix) {
      throw new Error(`"${req.label}" (${req.needed} hosts) does not fit in what is left of the block.`)
    }
    const net = block.network + BigInt(offset)
    const bcast = net + BigInt(size - 1)
    rows.push({
      label: req.label,
      needed: req.needed,
      prefix: 32 - hostBits,
      network: `${formatIpv4(net)}/${32 - hostBits}`,
      first: formatIpv4(net + 1n),
      last: formatIpv4(bcast - 1n),
      broadcast: formatIpv4(bcast),
      usable: size - 2,
      spare: size - 2 - req.needed,
    })
    offset += size
  }
  const free =
    offset < total
      ? rangeToCidrs(formatIpv4(block.network + BigInt(offset)), formatIpv4(block.network + BigInt(total - 1)))
      : []
  return { rows, used: offset, total, free }
}

/* ---------- Converter ---------- */

export type Ipv4Forms = {
  dotted: string
  integer: string
  hex: string
  binary: string
  mapped: string
  mappedHex: string
  octal: string
}

/** Reads dotted, integer, hex (`0x…` or 8 digits), 32-bit binary, or IPv4-mapped IPv6, and returns every form. */
export function convertIpv4(input: string): Ipv4Forms {
  const raw = input.trim()
  let value: bigint | null = parseIpv4(raw)
  if (value == null && /^\d+$/.test(raw)) value = BigInt(raw)
  if (value == null && /^0x[0-9a-f]{1,8}$/i.test(raw)) value = BigInt(raw)
  if (value == null && /^[01]{8}(\.?[01]{8}){3}$/.test(raw)) value = BigInt(`0b${raw.replace(/\./g, '')}`)
  if (value == null && /^[0-9a-f]{8}$/i.test(raw)) value = BigInt(`0x${raw}`)
  if (value == null && raw.includes(':')) {
    const v6 = parseIpv6(raw)
    if (v6 != null && v6 >> 32n === 0xffffn) value = v6 & ALL_V4
    else if (v6 != null) throw new Error('That IPv6 address is not IPv4-mapped (::ffff:a.b.c.d).')
  }
  if (value == null) throw new Error('Enter an IPv4 address as dotted, integer, hex, binary, or ::ffff: form.')
  if (value > ALL_V4) throw new Error('That number is bigger than 4,294,967,295, the last IPv4 address.')
  const dotted = formatIpv4(value)
  const hex = value.toString(16).padStart(8, '0')
  return {
    dotted,
    integer: value.toString(),
    hex: `0x${hex.toUpperCase()}`,
    binary: binaryIpv4(value),
    mapped: `::ffff:${dotted}`,
    mappedHex: `::ffff:${hex.slice(0, 4).replace(/^0+(?=.)/, '')}:${hex.slice(4).replace(/^0+(?=.)/, '')}`,
    octal: [24n, 16n, 8n, 0n].map((shift) => `0${((value >> shift) & 255n).toString(8)}`).join('.'),
  }
}
