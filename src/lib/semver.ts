/**
 * Semantic Versioning 2.0.0 parsing, ordering, bumping, and range matching
 * with node-semver's rules (the ones npm uses), including how prereleases are
 * excluded from ranges unless a comparator names the same major.minor.patch.
 */

export type Ident = string | number

export type SemVer = {
  major: number
  minor: number
  patch: number
  prerelease: Ident[]
  build: string[]
}

const NUM = '0|[1-9]\\d*'
const PRE_ID = `(?:${NUM}|\\d*[a-zA-Z-][a-zA-Z0-9-]*)`
const BUILD_ID = '[0-9A-Za-z-]+'
const FULL = new RegExp(
  `^v?(${NUM})\\.(${NUM})\\.(${NUM})(?:-(${PRE_ID}(?:\\.${PRE_ID})*))?(?:\\+(${BUILD_ID}(?:\\.${BUILD_ID})*))?$`,
)

function idents(text: string | undefined): Ident[] {
  if (!text) return []
  return text.split('.').map((id) => (/^\d+$/.test(id) ? Number(id) : id))
}

/** Parses a version; a leading `v` or `=` is allowed. Returns null when it is not valid SemVer. */
export function parse(text: string): SemVer | null {
  const m = FULL.exec(text.trim().replace(/^=\s*/, ''))
  if (!m) return null
  const nums = [m[1], m[2], m[3]].map(Number)
  if (nums.some((n) => n > Number.MAX_SAFE_INTEGER)) return null
  return {
    major: nums[0],
    minor: nums[1],
    patch: nums[2],
    prerelease: idents(m[4]),
    build: m[5] ? m[5].split('.') : [],
  }
}

export function format(v: SemVer, withBuild = false): string {
  let out = `${v.major}.${v.minor}.${v.patch}`
  if (v.prerelease.length) out += `-${v.prerelease.join('.')}`
  if (withBuild && v.build.length) out += `+${v.build.join('.')}`
  return out
}

function compareIdent(a: Ident, b: Ident): number {
  const an = typeof a === 'number'
  const bn = typeof b === 'number'
  if (an && bn) return a === b ? 0 : a < b ? -1 : 1
  if (an) return -1
  if (bn) return 1
  return a === b ? 0 : a < b ? -1 : 1
}

export function comparePre(a: SemVer, b: SemVer): number {
  if (a.prerelease.length && !b.prerelease.length) return -1
  if (!a.prerelease.length && b.prerelease.length) return 1
  for (let i = 0; ; i += 1) {
    const x = a.prerelease[i]
    const y = b.prerelease[i]
    if (x === undefined && y === undefined) return 0
    if (x === undefined) return -1
    if (y === undefined) return 1
    const c = compareIdent(x, y)
    if (c) return c
  }
}

/** -1, 0, or 1. Build metadata does not count, as the spec says. */
export function compare(a: SemVer, b: SemVer): number {
  for (const key of ['major', 'minor', 'patch'] as const) {
    if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1
  }
  return comparePre(a, b)
}

function must(text: string): SemVer {
  const v = parse(text)
  if (!v) throw new Error(`"${text}" is not a valid version.`)
  return v
}

export function compareText(a: string, b: string): number {
  return compare(must(a), must(b))
}

export type SortResult = { sorted: string[]; invalid: string[] }

/** Sorts versions ascending; lines that are not SemVer come back separately. */
export function sortVersions(list: string[], descending = false): SortResult {
  const valid: { text: string; v: SemVer }[] = []
  const invalid: string[] = []
  for (const raw of list) {
    const text = raw.trim()
    if (!text) continue
    const v = parse(text)
    if (v) valid.push({ text, v })
    else invalid.push(text)
  }
  valid.sort((a, b) => compare(a.v, b.v) * (descending ? -1 : 1))
  return { sorted: valid.map((item) => item.text), invalid }
}

export type Release = 'major' | 'minor' | 'patch' | 'premajor' | 'preminor' | 'prepatch' | 'prerelease'

function preStart(id: string | undefined): Ident[] {
  return id ? [id, 0] : [0]
}

/** Bumps a version the way `npm version` / `semver.inc` does. Build metadata is dropped. */
export function bump(text: string, release: Release, preid?: string): string {
  const v = must(text)
  const next: SemVer = { ...v, prerelease: [...v.prerelease], build: [] }
  const id = preid?.trim() || undefined
  if (id && !/^[0-9A-Za-z-]+$/.test(id)) throw new Error('A prerelease name uses letters, digits, and hyphens.')
  switch (release) {
    case 'major':
      if (v.minor !== 0 || v.patch !== 0 || !v.prerelease.length) next.major += 1
      next.minor = 0
      next.patch = 0
      next.prerelease = []
      break
    case 'minor':
      if (v.patch !== 0 || !v.prerelease.length) next.minor += 1
      next.patch = 0
      next.prerelease = []
      break
    case 'patch':
      if (!v.prerelease.length) next.patch += 1
      next.prerelease = []
      break
    case 'premajor':
      next.major += 1
      next.minor = 0
      next.patch = 0
      next.prerelease = preStart(id)
      break
    case 'preminor':
      next.minor += 1
      next.patch = 0
      next.prerelease = preStart(id)
      break
    case 'prepatch':
      next.patch += 1
      next.prerelease = preStart(id)
      break
    case 'prerelease':
      if (!v.prerelease.length) {
        next.patch += 1
        next.prerelease = preStart(id)
      } else {
        const pre = [...v.prerelease]
        let i = pre.length - 1
        while (i >= 0 && typeof pre[i] !== 'number') i -= 1
        if (i >= 0) pre[i] = (pre[i] as number) + 1
        else pre.push(0)
        if (id && (pre[0] !== id || typeof pre[1] !== 'number')) next.prerelease = [id, 0]
        else next.prerelease = pre
      }
      break
  }
  return format(next)
}

/* ---------- Ranges ---------- */

export type Op = '<' | '<=' | '>' | '>=' | '='
/** `version: null` means "any version". */
export type Comparator = { op: Op; version: SemVer | null }
export type Range = Comparator[][]

const X = /^(?:x|X|\*)$/
const PARTIAL = new RegExp(
  `^v?(\\d+|x|X|\\*)(?:\\.(\\d+|x|X|\\*)(?:\\.(\\d+|x|X|\\*)(?:-(${PRE_ID}(?:\\.${PRE_ID})*))?(?:\\+${BUILD_ID}(?:\\.${BUILD_ID})*)?)?)?$`,
)

type Partial = { M: string; m: string; p: string; pr: string }

function partial(text: string): Partial {
  const match = PARTIAL.exec(text)
  if (!match) throw new Error(`"${text}" is not a version or partial version.`)
  return { M: match[1], m: match[2] ?? 'x', p: match[3] ?? 'x', pr: match[4] ?? '' }
}

const isX = (s: string) => X.test(s)

function cmp(op: Op, text: string): Comparator {
  return { op, version: must(text) }
}

const ANY: Comparator = { op: '>=', version: null }
const NONE: Comparator[] = [cmp('<', '0.0.0-0')]

function tilde(t: Partial): Comparator[] {
  const { M, m, p, pr } = t
  if (isX(M)) return [ANY]
  if (isX(m)) return [cmp('>=', `${M}.0.0`), cmp('<', `${+M + 1}.0.0-0`)]
  if (isX(p)) return [cmp('>=', `${M}.${m}.0`), cmp('<', `${M}.${+m + 1}.0-0`)]
  return [cmp('>=', `${M}.${m}.${p}${pr ? `-${pr}` : ''}`), cmp('<', `${M}.${+m + 1}.0-0`)]
}

function caret(t: Partial): Comparator[] {
  const { M, m, p, pr } = t
  if (isX(M)) return [ANY]
  if (isX(m)) return [cmp('>=', `${M}.0.0`), cmp('<', `${+M + 1}.0.0-0`)]
  if (isX(p)) {
    if (M === '0') return [cmp('>=', `${M}.${m}.0`), cmp('<', `${M}.${+m + 1}.0-0`)]
    return [cmp('>=', `${M}.${m}.0`), cmp('<', `${+M + 1}.0.0-0`)]
  }
  const low = cmp('>=', `${M}.${m}.${p}${pr ? `-${pr}` : ''}`)
  if (M === '0') {
    if (m === '0') return [low, cmp('<', `${M}.${m}.${+p + 1}-0`)]
    return [low, cmp('<', `${M}.${+m + 1}.0-0`)]
  }
  return [low, cmp('<', `${+M + 1}.0.0-0`)]
}

function xrange(opText: string, t: Partial): Comparator[] {
  let op = opText === '=' ? '' : opText
  let { M, m, p } = t
  const { pr } = t
  const xM = isX(M)
  const xm = xM || isX(m)
  const xp = xm || isX(p)
  if (xM) return op === '>' || op === '<' ? NONE : [ANY]
  if (!xp) {
    const version = `${M}.${m}.${p}${pr ? `-${pr}` : ''}`
    return [cmp((op || '=') as Op, version)]
  }
  if (op) {
    if (xm) m = '0'
    p = '0'
    if (op === '>') {
      op = '>='
      if (xm) {
        M = String(+M + 1)
        m = '0'
      } else {
        m = String(+m + 1)
      }
    } else if (op === '<=') {
      op = '<'
      if (xm) M = String(+M + 1)
      else m = String(+m + 1)
    }
    return [cmp(op as Op, `${M}.${m}.${p}${op === '<' ? '-0' : ''}`)]
  }
  if (xm) return [cmp('>=', `${M}.0.0`), cmp('<', `${+M + 1}.0.0-0`)]
  return [cmp('>=', `${M}.${m}.0`), cmp('<', `${M}.${+m + 1}.0-0`)]
}

function hyphen(fromText: string, toText: string): Comparator[] {
  const f = partial(fromText)
  const t = partial(toText)
  const out: Comparator[] = []
  if (!isX(f.M)) {
    if (isX(f.m)) out.push(cmp('>=', `${f.M}.0.0`))
    else if (isX(f.p)) out.push(cmp('>=', `${f.M}.${f.m}.0`))
    else out.push(cmp('>=', `${f.M}.${f.m}.${f.p}${f.pr ? `-${f.pr}` : ''}`))
  }
  if (!isX(t.M)) {
    if (isX(t.m)) out.push(cmp('<', `${+t.M + 1}.0.0-0`))
    else if (isX(t.p)) out.push(cmp('<', `${t.M}.${+t.m + 1}.0-0`))
    else out.push(cmp('<=', `${t.M}.${t.m}.${t.p}${t.pr ? `-${t.pr}` : ''}`))
  }
  return out.length ? out : [ANY]
}

function comparatorSet(text: string): Comparator[] {
  const trimmed = text.trim()
  const hy = /^(\S+)\s+-\s+(\S+)$/.exec(trimmed)
  if (hy) return hyphen(hy[1], hy[2])
  const tokens = trimmed
    .replace(/(~>?|\^|[<>]=?|=)\s+/g, '$1')
    .split(/\s+/)
    .filter(Boolean)
  if (!tokens.length) return [ANY]
  const out: Comparator[] = []
  for (const token of tokens) {
    const m = /^(~>?|\^|[<>]=?|=)?(.*)$/.exec(token)
    const op = m?.[1] ?? ''
    const rest = m?.[2] ?? ''
    if (!rest) throw new Error(`"${token}" is missing a version.`)
    const t = partial(rest)
    if (op.startsWith('~')) out.push(...tilde(t))
    else if (op === '^') out.push(...caret(t))
    else out.push(...xrange(op, t))
  }
  return out
}

/** Parses a range like `^1.2.3 || >=2.0.0 <3`. Throws a readable error when it cannot. */
export function parseRange(text: string): Range {
  return text.split('||').map(comparatorSet)
}

function testComparator(c: Comparator, v: SemVer): boolean {
  if (!c.version) return true
  const r = compare(v, c.version)
  switch (c.op) {
    case '<':
      return r < 0
    case '<=':
      return r <= 0
    case '>':
      return r > 0
    case '>=':
      return r >= 0
    default:
      return r === 0
  }
}

function testSet(set: Comparator[], v: SemVer, includePrerelease: boolean): boolean {
  if (!set.every((c) => testComparator(c, v))) return false
  if (v.prerelease.length && !includePrerelease) {
    // A prerelease only matches when some comparator names a prerelease of the same version.
    return set.some(
      (c) =>
        c.version != null &&
        c.version.prerelease.length > 0 &&
        c.version.major === v.major &&
        c.version.minor === v.minor &&
        c.version.patch === v.patch,
    )
  }
  return true
}

export function satisfies(version: string, range: string, includePrerelease = false): boolean {
  const v = parse(version)
  if (!v) return false
  return parseRange(range).some((set) => testSet(set, v, includePrerelease))
}

/** The comparators a range expands to, in node-semver's notation. */
export function describeRange(range: string): string {
  return parseRange(range)
    .map(
      (set) =>
        set
          .map((c) => (c.version ? `${c.op === '=' ? '' : c.op}${format(c.version)}` : '*'))
          .join(' ')
          .replace(/^(?:\* )+|(?: \*)+$/g, '') || '*',
    )
    .join(' || ')
}

export function maxSatisfying(list: string[], range: string): string | null {
  let best: { text: string; v: SemVer } | null = null
  for (const text of list) {
    const v = parse(text)
    if (!v || !satisfies(text, range)) continue
    if (!best || compare(v, best.v) > 0) best = { text: text.trim(), v }
  }
  return best?.text ?? null
}
