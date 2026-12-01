import { insertSql, type Cell, type Dialect } from './sqlgen'

/** Seeded fake records. The same seed and fields always give the same rows. */

export type FieldType =
  | 'firstName'
  | 'lastName'
  | 'fullName'
  | 'email'
  | 'phone'
  | 'uuid'
  | 'int'
  | 'decimal'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'city'
  | 'country'
  | 'company'
  | 'product'
  | 'price'
  | 'status'
  | 'sentence'
  | 'paragraph'
  | 'url'
  | 'ipv4'
  | 'hexColor'
  | 'sequence'

export type PhoneStyle = 'in' | 'us' | 'uk' | 'mixed'

export type MockField = {
  id: string
  name: string
  type: FieldType
  min?: number
  max?: number
  decimals?: number
  from?: string
  to?: string
  values?: string
  phone?: PhoneStyle
  start?: number
}

export const FIELD_TYPES: { id: FieldType; label: string; group: string }[] = [
  { id: 'firstName', label: 'First name', group: 'Names' },
  { id: 'lastName', label: 'Last name', group: 'Names' },
  { id: 'fullName', label: 'Full name', group: 'Names' },
  { id: 'email', label: 'Email', group: 'Contact' },
  { id: 'phone', label: 'Phone', group: 'Contact' },
  { id: 'sequence', label: 'Sequence id', group: 'Ids and numbers' },
  { id: 'uuid', label: 'UUID', group: 'Ids and numbers' },
  { id: 'int', label: 'Whole number', group: 'Ids and numbers' },
  { id: 'decimal', label: 'Decimal', group: 'Ids and numbers' },
  { id: 'boolean', label: 'True or false', group: 'Ids and numbers' },
  { id: 'date', label: 'Date', group: 'Dates' },
  { id: 'datetime', label: 'Date and time', group: 'Dates' },
  { id: 'city', label: 'City', group: 'Places and business' },
  { id: 'country', label: 'Country', group: 'Places and business' },
  { id: 'company', label: 'Company', group: 'Places and business' },
  { id: 'product', label: 'Product', group: 'Places and business' },
  { id: 'price', label: 'Price', group: 'Places and business' },
  { id: 'status', label: 'Status (your values)', group: 'Places and business' },
  { id: 'sentence', label: 'Sentence', group: 'Other' },
  { id: 'paragraph', label: 'Paragraph', group: 'Other' },
  { id: 'url', label: 'URL', group: 'Other' },
  { id: 'ipv4', label: 'IPv4 address', group: 'Other' },
  { id: 'hexColor', label: 'Hex colour', group: 'Other' },
]

/* ---------------------------------------------------------------- word lists */

const FIRST = [
  'Aarav',
  'Aditi',
  'Ananya',
  'Arjun',
  'Asha',
  'Dev',
  'Diya',
  'Farhan',
  'Ishaan',
  'Kabir',
  'Kavya',
  'Meera',
  'Neha',
  'Nikhil',
  'Pooja',
  'Priya',
  'Rahul',
  'Riya',
  'Rohan',
  'Sanjay',
  'Sara',
  'Tara',
  'Vikram',
  'Zoya',
  'Amara',
  'Ben',
  'Carlos',
  'Chloe',
  'Daniel',
  'Elena',
  'Emma',
  'Hana',
  'Ivan',
  'James',
  'Kenji',
  'Leila',
  'Lucas',
  'Maya',
  'Mei',
  'Nadia',
  'Noah',
  'Olivia',
  'Omar',
  'Sofia',
  'Thomas',
  'Yara',
  'Yusuf',
  'Zara',
]

const LAST = [
  'Agarwal',
  'Bose',
  'Chatterjee',
  'Das',
  'Desai',
  'Gupta',
  'Iyer',
  'Joshi',
  'Kapoor',
  'Khan',
  'Kumar',
  'Menon',
  'Mehta',
  'Nair',
  'Patel',
  'Rao',
  'Reddy',
  'Shah',
  'Sharma',
  'Singh',
  'Verma',
  'Anderson',
  'Brown',
  'Chen',
  'Costa',
  'Fischer',
  'Garcia',
  'Kim',
  'Kowalski',
  'Martin',
  'Murphy',
  'Nguyen',
  'Novak',
  'Okafor',
  'Rossi',
  'Sato',
  'Silva',
  'Smith',
  'Taylor',
  'Wilson',
]

const CITIES = [
  'Mumbai',
  'Delhi',
  'Bengaluru',
  'Chennai',
  'Kolkata',
  'Hyderabad',
  'Pune',
  'Ahmedabad',
  'Jaipur',
  'Lucknow',
  'Kochi',
  'Indore',
  'Chandigarh',
  'London',
  'New York',
  'Toronto',
  'Sydney',
  'Singapore',
  'Dubai',
  'Berlin',
  'Paris',
  'Tokyo',
  'Nairobi',
  'São Paulo',
  'Lisbon',
  'Seoul',
  'Cape Town',
  'Amsterdam',
]

const COUNTRIES = [
  'India',
  'India',
  'India',
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'Singapore',
  'United Arab Emirates',
  'Germany',
  'France',
  'Japan',
  'Kenya',
  'Brazil',
  'Portugal',
  'South Korea',
  'South Africa',
  'Netherlands',
  'Nepal',
  'Sri Lanka',
]

const COMPANY_A = [
  'Blue',
  'Bright',
  'Cedar',
  'Coral',
  'Delta',
  'Green',
  'Indigo',
  'Lotus',
  'Maple',
  'Nova',
  'Orbit',
  'Peak',
  'Saffron',
  'Silver',
  'Summit',
  'Swift',
  'True',
  'Zen',
]
const COMPANY_B = [
  'field',
  'leaf',
  'line',
  'path',
  'point',
  'river',
  'rock',
  'stone',
  'wave',
  'works',
  'craft',
  'bridge',
]
const COMPANY_C = [
  'Labs',
  'Traders',
  'Systems',
  'Foods',
  'Studio',
  'Pvt Ltd',
  'Inc',
  'Ltd',
  'Co',
  'Logistics',
  'Health',
  'Retail',
]

const PRODUCT_A = ['Classic', 'Compact', 'Eco', 'Handmade', 'Premium', 'Smart', 'Soft', 'Sturdy', 'Travel', 'Vintage']
const PRODUCT_B = ['Bamboo', 'Brass', 'Ceramic', 'Cotton', 'Glass', 'Leather', 'Linen', 'Steel', 'Teak', 'Wool']
const PRODUCT_C = [
  'Backpack',
  'Bottle',
  'Chair',
  'Desk Lamp',
  'Kettle',
  'Kurta',
  'Mug',
  'Notebook',
  'Pillow',
  'Planter',
  'Scarf',
  'Speaker',
  'Tiffin',
  'Wallet',
  'Watch',
]

const WORDS = [
  'account',
  'after',
  'again',
  'always',
  'answer',
  'around',
  'became',
  'before',
  'better',
  'bring',
  'build',
  'careful',
  'change',
  'clear',
  'close',
  'could',
  'daily',
  'every',
  'final',
  'first',
  'follow',
  'friend',
  'garden',
  'great',
  'group',
  'happy',
  'house',
  'idea',
  'important',
  'kept',
  'large',
  'later',
  'learn',
  'light',
  'little',
  'local',
  'market',
  'might',
  'morning',
  'never',
  'next',
  'number',
  'often',
  'order',
  'other',
  'paper',
  'people',
  'place',
  'plan',
  'quiet',
  'ready',
  'really',
  'road',
  'second',
  'should',
  'simple',
  'small',
  'something',
  'still',
  'story',
  'table',
  'their',
  'there',
  'think',
  'through',
  'today',
  'together',
  'under',
  'until',
  'useful',
  'water',
  'week',
  'while',
  'without',
  'work',
  'world',
  'would',
  'write',
  'year',
  'young',
]

const EMAIL_DOMAINS = ['example.com', 'example.org', 'example.net', 'mail.example.com']

/* ---------------------------------------------------------------- PRNG */

/** A 32-bit hash of a seed string. */
export function hashSeed(seed: string): number {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353)
    h = (h << 13) | (h >>> 19)
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507)
  h = Math.imul(h ^ (h >>> 13), 3266489909)
  return (h ^ (h >>> 16)) >>> 0
}

/** mulberry32: small, fast, and good enough for test data. Not for secrets. */
export function makeRandom(seed: string): () => number {
  let a = hashSeed(seed)
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Rand = () => number

function int(rand: Rand, min: number, max: number): number {
  const lo = Math.ceil(Math.min(min, max))
  const hi = Math.floor(Math.max(min, max))
  return lo + Math.floor(rand() * (hi - lo + 1))
}

function pick<T>(rand: Rand, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)]
}

function digits(rand: Rand, count: number): string {
  let out = ''
  for (let i = 0; i < count; i += 1) out += String(int(rand, 0, 9))
  return out
}

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function sentence(rand: Rand): string {
  const words = Array.from({ length: int(rand, 6, 14) }, () => pick(rand, WORDS))
  return `${capital(words.join(' '))}.`
}

function phone(rand: Rand, style: PhoneStyle): string {
  const kind = style === 'mixed' ? pick(rand, ['in', 'in', 'us', 'uk'] as const) : style
  // US numbers use the 555-01xx range and UK numbers the Ofcom drama range, which are never assigned.
  if (kind === 'us') return `+1 (${int(rand, 201, 989)}) 555-01${digits(rand, 2)}`
  if (kind === 'uk') return `+44 7700 900${digits(rand, 3)}`
  return `+91 ${int(rand, 6, 9)}${digits(rand, 4)} ${digits(rand, 5)}`
}

function uuid(rand: Rand): string {
  const bytes = Array.from({ length: 16 }, () => int(rand, 0, 255))
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function parseDay(value: string | undefined, fallback: string): number {
  const time = Date.parse(`${value || fallback}T00:00:00Z`)
  return Number.isFinite(time) ? time : Date.parse(`${fallback}T00:00:00Z`)
}

function round(value: number, decimals: number): number {
  const f = 10 ** decimals
  return Math.round(value * f) / f
}

/* ---------------------------------------------------------------- rows */

export type MockRow = Record<string, string | number | boolean>

type Person = { first: string; last: string }

function fieldValue(field: MockField, rand: Rand, index: number, person: () => Person): string | number | boolean {
  switch (field.type) {
    case 'firstName':
      return person().first
    case 'lastName':
      return person().last
    case 'fullName': {
      const p = person()
      return `${p.first} ${p.last}`
    }
    case 'email': {
      const p = person()
      const sep = pick(rand, ['.', '_', ''])
      const tail = rand() < 0.4 ? String(int(rand, 1, 99)) : ''
      return `${slug(p.first)}${sep}${slug(p.last)}${tail}@${pick(rand, EMAIL_DOMAINS)}`
    }
    case 'phone':
      return phone(rand, field.phone ?? 'in')
    case 'uuid':
      return uuid(rand)
    case 'int':
      return int(rand, field.min ?? 0, field.max ?? 100)
    case 'decimal': {
      const lo = field.min ?? 0
      const hi = field.max ?? 100
      return round(lo + rand() * (hi - lo), field.decimals ?? 2)
    }
    case 'price': {
      const lo = field.min ?? 99
      const hi = field.max ?? 4999
      const value = lo + rand() * (hi - lo)
      // Prices land on .00, .49, .99 the way shop prices usually do.
      return round(Math.floor(value) + pick(rand, [0, 0.49, 0.99]), 2)
    }
    case 'boolean':
      return rand() < 0.5
    case 'date':
    case 'datetime': {
      const from = parseDay(field.from, '2023-01-01')
      const to = parseDay(field.to, '2025-12-31') + (field.type === 'datetime' ? 86_399_000 : 0)
      const lo = Math.min(from, to)
      const hi = Math.max(from, to)
      if (field.type === 'date') {
        const days = Math.floor((hi - lo) / 86_400_000)
        return new Date(lo + int(rand, 0, days) * 86_400_000).toISOString().slice(0, 10)
      }
      const seconds = Math.floor((hi - lo) / 1000)
      return new Date(lo + int(rand, 0, seconds) * 1000).toISOString().replace('.000Z', 'Z')
    }
    case 'city':
      return pick(rand, CITIES)
    case 'country':
      return pick(rand, COUNTRIES)
    case 'company': {
      const name = `${pick(rand, COMPANY_A)}${pick(rand, COMPANY_B)}`
      return `${name} ${pick(rand, COMPANY_C)}`
    }
    case 'product':
      return `${pick(rand, PRODUCT_A)} ${pick(rand, PRODUCT_B)} ${pick(rand, PRODUCT_C)}`
    case 'status': {
      const values = (field.values ?? '')
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean)
      return values.length ? pick(rand, values) : pick(rand, ['active', 'pending', 'inactive'])
    }
    case 'sentence':
      return sentence(rand)
    case 'paragraph':
      return Array.from({ length: int(rand, 3, 5) }, () => sentence(rand)).join(' ')
    case 'url': {
      const host = `${slug(pick(rand, COMPANY_A))}${slug(pick(rand, COMPANY_B))}`
      return `https://${host}.example.com/${pick(rand, WORDS)}/${int(rand, 1, 9999)}`
    }
    case 'ipv4':
      return [int(rand, 1, 223), int(rand, 0, 255), int(rand, 0, 255), int(rand, 1, 254)].join('.')
    case 'hexColor':
      return `#${int(rand, 0, 0xffffff).toString(16).padStart(6, '0')}`
    case 'sequence':
      return (field.start ?? 1) + index
  }
}

export const MAX_ROWS = 10_000

/** Makes `count` rows. Rows come from one seeded stream, so the first rows do not change when you ask for more. */
export function generateRows(fields: MockField[], count: number, seed: string): MockRow[] {
  const rand = makeRandom(seed)
  const total = Math.max(0, Math.min(MAX_ROWS, Math.floor(count)))
  const rows: MockRow[] = []
  for (let index = 0; index < total; index += 1) {
    let cached: Person | null = null
    const person = () => {
      cached ??= { first: pick(rand, FIRST), last: pick(rand, LAST) }
      return cached
    }
    const row: MockRow = {}
    for (const field of fields) {
      const name = field.name.trim() || field.type
      row[name] = fieldValue(field, rand, index, person)
    }
    rows.push(row)
  }
  return rows
}

/* ---------------------------------------------------------------- presets */

let nextId = 0
function f(name: string, type: FieldType, extra: Partial<MockField> = {}): MockField {
  nextId += 1
  return { id: `f${nextId}`, name, type, ...extra }
}

export type PresetId = 'users' | 'orders' | 'products'

export function presetFields(preset: PresetId): MockField[] {
  if (preset === 'orders') {
    return [
      f('order_id', 'sequence', { start: 1001 }),
      f('customer', 'fullName'),
      f('email', 'email'),
      f('product', 'product'),
      f('quantity', 'int', { min: 1, max: 5 }),
      f('price', 'price', { min: 99, max: 4999 }),
      f('status', 'status', { values: 'pending, paid, shipped, delivered, cancelled' }),
      f('ordered_on', 'date', { from: '2024-01-01', to: '2025-12-31' }),
    ]
  }
  if (preset === 'products') {
    return [
      f('id', 'uuid'),
      f('name', 'product'),
      f('brand', 'company'),
      f('price', 'price', { min: 199, max: 9999 }),
      f('stock', 'int', { min: 0, max: 500 }),
      f('colour', 'hexColor'),
      f('url', 'url'),
      f('description', 'sentence'),
    ]
  }
  return [
    f('id', 'sequence', { start: 1 }),
    f('first_name', 'firstName'),
    f('last_name', 'lastName'),
    f('email', 'email'),
    f('phone', 'phone', { phone: 'in' }),
    f('city', 'city'),
    f('country', 'country'),
    f('signed_up_at', 'datetime', { from: '2023-01-01', to: '2025-12-31' }),
    f('active', 'boolean'),
  ]
}

export function newField(type: FieldType = 'firstName', name = ''): MockField {
  return f(name, type)
}

/* ---------------------------------------------------------------- output */

export type OutputFormat = 'json' | 'csv' | 'sql' | 'ts'

function csvCell(value: string | number | boolean): string {
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

export function rowsToCsv(rows: MockRow[], columns: string[]): string {
  return [
    columns.map(csvCell).join(','),
    ...rows.map((row) => columns.map((c) => csvCell(row[c] ?? '')).join(',')),
  ].join('\n')
}

function pascal(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const joined = words.map((word) => capital(word.toLowerCase())).join('')
  const single = joined.endsWith('ies')
    ? `${joined.slice(0, -3)}y`
    : joined.endsWith('s')
      ? joined.slice(0, -1)
      : joined
  return /^[A-Za-z_]/.test(single) ? single : `Row${single}`
}

function camel(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  const joined = words.map((word, i) => (i ? capital(word.toLowerCase()) : word.toLowerCase())).join('')
  return /^[A-Za-z_]/.test(joined) ? joined : `rows${joined}`
}

function tsKey(key: string): string {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(key) ? key : JSON.stringify(key)
}

export function rowsToTypeScript(rows: MockRow[], fields: MockField[], table: string): string {
  const type = pascal(table || 'row') || 'Row'
  const seen = new Set<string>()
  const props: string[] = []
  for (const field of fields) {
    const name = field.name.trim() || field.type
    if (seen.has(name)) continue
    seen.add(name)
    const value = rows[0]?.[name]
    const kind =
      typeof value === 'number'
        ? 'number'
        : typeof value === 'boolean'
          ? 'boolean'
          : field.type === 'status' && field.values
            ? field.values
                .split(',')
                .map((v) => v.trim())
                .filter(Boolean)
                .map((v) => JSON.stringify(v))
                .join(' | ')
            : 'string'
    props.push(`  ${tsKey(name)}: ${kind}`)
  }
  const body = rows
    .map((row) => {
      const entries = Object.entries(row).map(([key, value]) => `${tsKey(key)}: ${JSON.stringify(value)}`)
      return `  { ${entries.join(', ')} },`
    })
    .join('\n')
  return `export interface ${type} {\n${props.join('\n')}\n}\n\nexport const ${camel(table || 'rows') || 'rows'}: ${type}[] = [\n${body}\n]\n`
}

export type FormatOptions = { table: string; dialect: Dialect }

export function formatRows(rows: MockRow[], fields: MockField[], format: OutputFormat, options: FormatOptions): string {
  const columns = [...new Set(fields.map((field) => field.name.trim() || field.type))]
  if (format === 'json') return JSON.stringify(rows, null, 2)
  if (format === 'csv') return rowsToCsv(rows, columns)
  if (format === 'ts') return rowsToTypeScript(rows, fields, options.table)
  return insertSql(
    { columns, rows: rows.map((row) => columns.map((c) => (row[c] ?? null) as Cell)), source: 'json' },
    {
      table: options.table || 'mock_data',
      dialect: options.dialect,
      emptyAsNull: true,
      rowsPerStatement: 100,
      createTable: true,
    },
  )
}
