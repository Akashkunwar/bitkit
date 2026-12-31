/**
 * BitKit on the command line: `bitkit <group> <job> [files]`.
 *
 * It uses the same code as the site (src/lib) and talks to no server. Each job
 * reads the files it is given, or what is piped in, and writes to the screen,
 * a pipe or the file after -o. cli/build.mjs makes the package.
 */
import { convertConfig, CONFIG_FORMATS, detectFormat, type ConfigFormat } from '../lib/config'
import { validateDelimited, parseDelimited, serializeDelimited, tidyRows } from '../lib/csvKit'
import { isJsonObject, parseExactJson, stringifyExact } from '../lib/exactJson'
import { formatJson, jsonStats, minifyJson, validateJson, type FormatOptions } from '../lib/json'
import { flattenJson, unflattenJson } from '../lib/jsonkit'
import { queryJson } from '../lib/jsonQuery'
import { isEncrypted } from '../lib/pdfLock'
import { detectDelimiter } from '../lib/table'
import { decodeText, detectEncoding } from '../lib/textEncoding'
import { parseArgs, type OptionSpec, type Parsed } from './args'
import { CODECS, decode, encode, hash, HASHES } from './codec'
import { csvToJson, jsonToCsv } from './csv'
import { UsageError, type Io, type Say } from './io'
import { info, keep, merge, openPdf, remove, rotate, split } from './pdf'

type Pair = [string, string]

type Context = Parsed & {
  io: Io
  L: Say
  /** The file named at this place, or what was piped in. */
  input: (index?: number) => Promise<{ name: string; bytes: Uint8Array }>
  text: (index?: number) => Promise<string>
  value: (name: string) => string | undefined
  on: (name: string) => boolean
  /** One of a few words, or an error that lists them. */
  oneOf: <T extends string>(name: string, given: string | undefined, allowed: readonly T[]) => T
  print: (text: string) => Promise<void>
  save: (bytes: Uint8Array) => Promise<void>
  /** Makes a file. An existing one is only replaced with --force. */
  write: (path: string, bytes: Uint8Array) => Promise<void>
}

type Command = {
  /** What is typed after `bitkit`, such as `json format`. */
  name: string
  words: string
  help: Pair
  options?: OptionSpec[]
  /** The fewest and the most words it takes after its name. */
  takes: [number, number]
  run: (context: Context) => Promise<number | void>
}

const INDENT: OptionSpec = {
  name: 'indent',
  value: ['2, 4 or tab', '2, 4 या tab'],
  help: ['Spaces at each step. 2 if left out.', 'हर स्तर पर जगह। न लिखें तो 2।'],
}
const DELIMITER: OptionSpec = {
  name: 'delimiter',
  short: 'd',
  value: ['comma, semicolon, tab or pipe', 'comma, semicolon, tab या pipe'],
  help: [
    'What stands between cells. Worked out by itself when reading.',
    'खानों के बीच का चिह्न। पढ़ते समय अपने आप पहचाना जाता है।',
  ],
}
const PASSWORD: OptionSpec = {
  name: 'password',
  value: ['word', 'शब्द'],
  help: [
    'Opens a locked PDF. Other programs on this computer can see it while the job runs. The new file has no password.',
    'लॉक PDF खोलता है। काम चलने तक इस कंप्यूटर के दूसरे प्रोग्राम इसे देख सकते हैं। नई फ़ाइल पर पासवर्ड नहीं होता।',
  ],
}
const TEXT: OptionSpec = {
  name: 'text',
  short: 't',
  value: ['words', 'शब्द'],
  help: ['Use these words instead of a file.', 'फ़ाइल की जगह ये शब्द लें।'],
}

const EVERYWHERE: OptionSpec[] = [
  {
    name: 'output',
    short: 'o',
    value: ['file', 'फ़ाइल'],
    help: ['Write to this file instead of the screen.', 'स्क्रीन की जगह इस फ़ाइल में लिखें।'],
  },
  { name: 'force', short: 'f', help: ['Replace a file that is already there.', 'पहले से मौजूद फ़ाइल को बदल दें।'] },
  { name: 'lang', value: ['en or hi', 'en या hi'], help: ['Language of the messages.', 'संदेशों की भाषा।'] },
  { name: 'help', short: 'h', help: ['Show help.', 'मदद दिखाएँ।'] },
]

const DELIMITERS = { comma: ',', semicolon: ';', tab: '\t', pipe: '|' }

function delimiter({ value, oneOf }: Context): string | undefined {
  const given = value('delimiter')
  if (given === undefined) return undefined
  if (Object.values(DELIMITERS).includes(given)) return given
  return DELIMITERS[oneOf('delimiter', given, Object.keys(DELIMITERS) as (keyof typeof DELIMITERS)[])]
}

function indent({ value, oneOf }: Context): FormatOptions['indent'] {
  return oneOf('indent', value('indent') ?? '2', ['2', '4', 'tab'] as const)
}

/** The text, after saying where it stops being JSON. */
async function json(context: Context, index = 0): Promise<string> {
  const text = await context.text(index)
  const { error } = validateJson(text)
  if (!error) return text
  const { name } = await context.input(index)
  throw new Error(
    context.L(
      `${name} is not valid JSON. Line ${error.line}, column ${error.column}: ${error.message}`,
      `${name} सही JSON नहीं है। लाइन ${error.line}, कॉलम ${error.column}: ${error.message}`,
    ),
  )
}

/** A name that flattening cannot tell from a path. */
function keyWithDot(value: unknown): string | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = keyWithDot(item)
      if (found !== undefined) return found
    }
  } else if (isJsonObject(value)) {
    for (const [key, item] of Object.entries(value)) {
      const found = /[.[\]]/.test(key) ? key : keyWithDot(item)
      if (found !== undefined) return found
    }
  }
  return undefined
}

async function source(context: Context, index: number): Promise<Uint8Array> {
  const words = context.value('text')
  return words === undefined ? (await context.input(index)).bytes : new TextEncoder().encode(words)
}

async function pdf(context: Context, index = 0): Promise<{ name: string; bytes: Uint8Array }> {
  const { name, bytes } = await context.input(index)
  return { name, bytes: await openPdf(bytes, name, context.value('password'), context.L) }
}

export const COMMANDS: Command[] = [
  {
    name: 'json format',
    words: '[file]',
    help: [
      'Lay out JSON so people can read it. Numbers keep every digit.',
      'JSON को पढ़ने लायक बनाएँ। अंक ज्यों के त्यों रहते हैं।',
    ],
    options: [INDENT, { name: 'sort', help: ['Put keys in order.', 'कुंजियों को क्रम में रखें।'] }],
    takes: [0, 1],
    run: async (context) =>
      context.print(formatJson(await json(context), { indent: indent(context), sortKeys: context.on('sort') })),
  },
  {
    name: 'json minify',
    words: '[file]',
    help: ['Remove the spaces.', 'खाली जगह हटाएँ।'],
    takes: [0, 1],
    run: async (context) => context.print(minifyJson(await json(context))),
  },
  {
    name: 'json check',
    words: '[file]',
    help: ['Say whether it is valid JSON, and where it breaks.', 'बताएँ कि JSON सही है या नहीं, और कहाँ टूटता है।'],
    takes: [0, 1],
    run: async (context) => {
      const { bytes, keys, depth } = jsonStats(await json(context))
      await context.print(
        context.L(
          `Valid JSON: ${bytes} bytes, ${keys} keys, ${depth} levels deep.`,
          `JSON सही है: ${bytes} बाइट, ${keys} कुंजियाँ, ${depth} स्तर।`,
        ),
      )
    },
  },
  {
    name: 'json get',
    words: '<path> [file]',
    help: ['Pick values out, for example: json get "$.users[0].name"', 'मान निकालें, जैसे: json get "$.users[0].name"'],
    options: [
      {
        name: 'raw',
        help: ['Print text without quotes, one value on a line.', 'टेक्स्ट बिना उद्धरण के, हर लाइन में एक मान।'],
      },
    ],
    takes: [1, 2],
    run: async (context) => {
      const found = queryJson(parseExactJson(await json(context, 1)), context.words[0])
      if (!found.length) {
        context.io.stderr(context.L('Nothing matches that path.', 'उस पते पर कुछ नहीं मिला।'))
        return 1
      }
      const show = (item: unknown) => (context.on('raw') && typeof item === 'string' ? item : stringifyExact(item))
      await context.print(
        context.on('raw') ? found.map(show).join('\n') : stringifyExact(found.length === 1 ? found[0] : found, 2),
      )
    },
  },
  {
    name: 'json flatten',
    words: '[file]',
    help: ['Turn nested values into one list of paths.', 'अंदर के मानों को पतों की एक सूची में बदलें।'],
    takes: [0, 1],
    run: async (context) => {
      const value = parseExactJson(await json(context))
      const dotted = keyWithDot(value)
      await context.print(stringifyExact(flattenJson(value), 2))
      if (dotted !== undefined)
        context.io.stderr(
          context.L(
            `Some names hold a dot, such as “${dotted}”. They look like paths here, so two values can end up under one name, and unflatten would split them.`,
            `कुछ नामों में बिंदु है, जैसे “${dotted}”। यहाँ वे पते जैसे दिखते हैं, इसलिए दो मान एक ही नाम पर आ सकते हैं, और unflatten उन्हें तोड़ देगा।`,
          ),
        )
    },
  },
  {
    name: 'json unflatten',
    words: '[file]',
    help: ['The other way round.', 'इसका उल्टा।'],
    takes: [0, 1],
    run: async (context) => context.print(stringifyExact(unflattenJson(parseExactJson(await json(context))), 2)),
  },
  {
    name: 'csv to-json',
    words: '[file]',
    help: ['A list with one object for each row.', 'हर पंक्ति के लिए एक ऑब्जेक्ट की सूची।'],
    options: [
      DELIMITER,
      {
        name: 'types',
        help: [
          'Turn cells such as 12.5 and true into numbers and true or false. Cells such as 007 stay text.',
          '12.5 और true जैसे खानों को संख्या और true या false बनाएँ। 007 जैसे खाने टेक्स्ट रहते हैं।',
        ],
      },
    ],
    takes: [0, 1],
    run: async (context) => {
      const text = await context.text()
      await context.print(csvToJson(text, delimiter(context) ?? detectDelimiter(text), context.on('types'), 2))
    },
  },
  {
    name: 'csv from-json',
    words: '[file]',
    help: ['A row for each object in the list.', 'सूची के हर ऑब्जेक्ट के लिए एक पंक्ति।'],
    options: [DELIMITER],
    takes: [0, 1],
    run: async (context) => context.print(jsonToCsv(await json(context), delimiter(context) ?? ',', context.L)),
  },
  {
    name: 'csv tidy',
    words: '[file]',
    help: [
      'Trim cells, drop empty rows, and put quotes only where needed.',
      'खानों के आसपास की जगह और खाली पंक्तियाँ हटाएँ, और उद्धरण सिर्फ़ ज़रूरत पर रखें।',
    ],
    options: [DELIMITER, { name: 'unique', help: ['Drop repeated rows too.', 'दोहराई गई पंक्तियाँ भी हटाएँ।'] }],
    takes: [0, 1],
    run: async (context) => {
      const text = await context.text()
      const mark = delimiter(context) ?? detectDelimiter(text)
      const tidy = tidyRows(parseDelimited(text, mark).rows, {
        trim: true,
        dropEmptyRows: true,
        dedupe: context.on('unique'),
      })
      await context.print(serializeDelimited(tidy.rows, { delimiter: mark }))
      context.io.stderr(
        context.L(
          `${tidy.trimmed} cells trimmed, ${tidy.emptyRemoved} empty and ${tidy.duplicatesRemoved} repeated rows removed.`,
          `${tidy.trimmed} खाने साफ़ किए, ${tidy.emptyRemoved} खाली और ${tidy.duplicatesRemoved} दोहराई गई पंक्तियाँ हटाईं।`,
        ),
      )
    },
  },
  {
    name: 'csv check',
    words: '[file]',
    help: [
      'List broken rows, repeated headers and odd cells.',
      'टूटी पंक्तियाँ, दोहराए शीर्षक और अलग तरह के खाने दिखाएँ।',
    ],
    options: [DELIMITER],
    takes: [0, 1],
    run: async (context) => {
      const text = await context.text()
      const { issues, total, records, columns } = validateDelimited(text, delimiter(context) ?? detectDelimiter(text))
      const size = context.L(`${records} rows, ${columns} columns`, `${records} पंक्तियाँ, ${columns} कॉलम`)
      const verdict = total
        ? context.L(`${total} things to look at.`, `${total} बातें देखने लायक।`)
        : context.L('No problems found.', 'कोई दिक्कत नहीं मिली।')
      await context.print([...issues.map(({ message }) => message), `${size}. ${verdict}`].join('\n'))
      return total ? 1 : 0
    },
  },
  {
    name: 'convert',
    words: '[file]',
    help: ['Change between JSON, YAML and TOML.', 'JSON, YAML और TOML के बीच बदलें।'],
    options: [
      { name: 'to', value: ['json, yaml or toml', 'json, yaml या toml'], help: ['The new format.', 'नया फ़ॉर्मैट।'] },
      {
        name: 'from',
        value: ['json, yaml or toml', 'json, yaml या toml'],
        help: [
          'The old format. Worked out by itself if left out.',
          'पुराना फ़ॉर्मैट। न लिखें तो अपने आप पहचाना जाता है।',
        ],
      },
    ],
    takes: [0, 1],
    run: async (context) => {
      const formats: ConfigFormat[] = CONFIG_FORMATS.map(({ value }) => value)
      const to = context.oneOf('to', context.value('to'), formats)
      const text = await context.text()
      const { name } = await context.input()
      const from = context.oneOf('from', context.value('from') ?? detectFormat(text, name), formats)
      const { output, error, errorHi } = convertConfig(text, from, to)
      if (error) throw new Error(context.L(error, errorHi ?? error))
      await context.print(output)
    },
  },
  {
    name: 'encode',
    words: `<${CODECS.join('|')}> [file]`,
    help: ['Write a file or text in another alphabet.', 'फ़ाइल या टेक्स्ट को दूसरी लिखावट में बदलें।'],
    options: [TEXT],
    takes: [1, 2],
    run: async (context) => {
      const codec = context.oneOf('encode', context.words[0], CODECS)
      await context.print(encode(await source(context, 1), codec))
    },
  },
  {
    name: 'decode',
    words: `<${CODECS.join('|')}> [file]`,
    help: ['Turn it back into the file or text it was.', 'उसे वापस मूल फ़ाइल या टेक्स्ट बनाएँ।'],
    options: [TEXT],
    takes: [1, 2],
    run: async (context) => {
      const codec = context.oneOf('decode', context.words[0], CODECS)
      await context.save(decode(await source(context, 1), codec, context.L))
    },
  },
  {
    name: 'hash',
    words: '[files]',
    help: [
      'A fingerprint of each file, to check that nothing changed.',
      'हर फ़ाइल की पहचान, यह जाँचने के लिए कि कुछ बदला तो नहीं।',
    ],
    options: [
      {
        name: 'algo',
        value: [HASHES.join(', '), HASHES.join(', ')],
        help: ['sha256 if left out.', 'न लिखें तो sha256।'],
      },
      {
        name: 'expect',
        value: ['fingerprint', 'पहचान'],
        help: [
          'Compare one file with this. Ends with code 1 if they differ.',
          'एक फ़ाइल को इससे मिलाएँ। अलग हो तो कोड 1 आता है।',
        ],
      },
      TEXT,
    ],
    takes: [0, Infinity],
    run: async (context) => {
      const { words, L } = context
      const algo = context.oneOf('algo', context.value('algo') ?? 'sha256', HASHES)
      const expected = context.value('expect')?.trim().toLowerCase()
      if (expected !== undefined) {
        if (words.length > 1) throw new UsageError(L('--expect compares one file.', '--expect एक ही फ़ाइल मिलाता है।'))
        const same = hash(await source(context, 0), algo) === expected
        await context.print(same ? L('Same.', 'एक जैसी है।') : L('Different.', 'अलग है।'))
        return same ? 0 : 1
      }
      const lines: string[] = []
      for (let i = 0; i < Math.max(1, words.length); i += 1)
        lines.push(hash(await source(context, i), algo) + (words[i] && !context.value('text') ? `  ${words[i]}` : ''))
      await context.print(lines.join('\n'))
    },
  },
  {
    name: 'pdf info',
    words: '<file>',
    help: ['Pages, paper sizes, title and more, as JSON.', 'पेज, काग़ज़ के आकार, शीर्षक और बाकी, JSON में।'],
    options: [PASSWORD],
    takes: [0, 1],
    run: async (context) => {
      const { bytes } = await pdf(context)
      const original = (await context.input()).bytes
      const report = await info(bytes, await isEncrypted(original), original.length)
      await context.print(JSON.stringify(report, null, 2))
    },
  },
  {
    name: 'pdf merge',
    words: '<file> <file> ... -o <new file>',
    help: ['Join files, in the order you name them.', 'फ़ाइलें उसी क्रम में जोड़ें जिसमें लिखी हैं।'],
    options: [PASSWORD],
    takes: [2, Infinity],
    run: async (context) => {
      const files: Uint8Array[] = []
      for (let i = 0; i < context.words.length; i += 1) files.push((await pdf(context, i)).bytes)
      await context.save(await merge(files))
    },
  },
  {
    name: 'pdf keep',
    words: '<pages> <file> -o <new file>',
    help: ['Keep only these pages, for example 1-3,5.', 'सिर्फ़ ये पेज रखें, जैसे 1-3,5।'],
    options: [PASSWORD],
    takes: [1, 2],
    run: async (context) => context.save(await keep((await pdf(context, 1)).bytes, context.words[0], context.L)),
  },
  {
    name: 'pdf remove',
    words: '<pages> <file> -o <new file>',
    help: ['Take these pages out.', 'ये पेज हटा दें।'],
    options: [PASSWORD],
    takes: [1, 2],
    run: async (context) => context.save(await remove((await pdf(context, 1)).bytes, context.words[0], context.L)),
  },
  {
    name: 'pdf rotate',
    words: '<90|180|270> <file> -o <new file>',
    help: ['Turn pages clockwise.', 'पेज घड़ी की दिशा में घुमाएँ।'],
    options: [
      {
        name: 'pages',
        value: ['1-3,5', '1-3,5'],
        help: ['Only these pages. All of them if left out.', 'सिर्फ़ ये पेज। न लिखें तो सारे।'],
      },
      PASSWORD,
    ],
    takes: [1, 2],
    run: async (context) => {
      const angle = context.oneOf('rotate', context.words[0], ['90', '180', '270'] as const)
      const { bytes } = await pdf(context, 1)
      await context.save(await rotate(bytes, context.value('pages'), Number(angle) / 90, context.L))
    },
  },
  {
    name: 'pdf split',
    words: '<file>',
    help: [
      'Cut into several files: report.pdf becomes report-1.pdf, report-2.pdf and so on.',
      'कई फ़ाइलों में बाँटें: report.pdf से report-1.pdf, report-2.pdf और आगे।',
    ],
    options: [
      {
        name: 'every',
        value: ['number', 'संख्या'],
        help: ['Pages in each file. 1 if left out.', 'हर फ़ाइल में कितने पेज। न लिखें तो 1।'],
      },
      PASSWORD,
    ],
    takes: [1, 1],
    run: async (context) => {
      const { L, value, words } = context
      const every = Number(value('every') ?? 1)
      if (!Number.isInteger(every) || every < 1)
        throw new UsageError(L('--every needs a whole number above 0.', '--every के साथ 0 से बड़ी पूरी संख्या लिखें।'))
      const { bytes } = await pdf(context)
      const base = (value('output') ?? words[0]).replace(/\.pdf$/i, '')
      const made: string[] = []
      for await (const part of split(bytes, every)) {
        const pages = part.from === part.to ? String(part.from) : `${part.from}-${part.to}`
        const name = `${base}-${pages}.pdf`
        await context.write(name, part.bytes)
        made.push(name)
      }
      // The names go to the screen even when -o sets the first part of them.
      await context.io.stdout(new TextEncoder().encode(made.join('\n') + '\n'))
    },
  },
]

const at = ([en, hi]: Pair, L: Say) => L(en, hi)

function optionLines(options: OptionSpec[], L: Say): string[] {
  const rows = options.map((option) => [
    `${option.short ? `-${option.short}, ` : ''}--${option.name}${option.value ? ` <${at(option.value, L)}>` : ''}`,
    at(option.help, L),
  ])
  return rows.map(([left, right]) => (left.length > 30 ? `  ${left}\n      ${right}` : `  ${left.padEnd(32)}${right}`))
}

function overview(L: Say, commands = COMMANDS): string {
  return [
    L(
      'BitKit on the command line. Files stay on this computer.',
      'कमांड लाइन पर BitKit। फ़ाइलें इसी कंप्यूटर पर रहती हैं।',
    ),
    '',
    ...commands.map(({ name, words, help }) => `  bitkit ${name} ${words}\n      ${at(help, L)}`),
    '',
    L('Everywhere:', 'हर जगह:'),
    ...optionLines(EVERYWHERE, L),
    `  --version`,
    '',
    L(
      'Leave the file out, or write -, to use what is piped in. Add --help after a job for its options.',
      'पाइप से आई चीज़ लेने के लिए फ़ाइल का नाम न लिखें, या - लिखें। किसी काम के विकल्प देखने के लिए उसके बाद --help लिखें।',
    ),
  ].join('\n')
}

function commandHelp({ name, words, help, options = [] }: Command, L: Say): string {
  return [`bitkit ${name} ${words}`, `  ${at(help, L)}`, '', ...optionLines([...options, ...EVERYWHERE], L)].join('\n')
}

const code = (error: unknown): unknown => (error as { code?: unknown } | null)?.code

function explain(error: unknown, L: Say): string {
  const path = String((error as { path?: unknown } | null)?.path ?? '')
  if (code(error) === 'ENOENT') return L(`There is no ${path}.`, `${path} नहीं मिला।`)
  if (code(error) === 'EISDIR') return L(`${path || 'That'} is a folder.`, `${path || 'यह'} एक फ़ोल्डर है।`)
  if (code(error) === 'EACCES')
    return L(`This computer does not allow using ${path}.`, `यह कंप्यूटर ${path} इस्तेमाल नहीं करने देता।`)
  if (code(error) === 'EEXIST')
    return L(`${path} is already there. Add --force to replace it.`, `${path} पहले से है। बदलने के लिए --force जोड़ें।`)
  return error instanceof Error ? error.message : String(error)
}

/** Runs one job and gives the code the program ends with: 0 done, 1 failed, 2 typed wrongly. */
export async function run(args: string[], io: Io, version = ''): Promise<number> {
  const spoken = args.findIndex((arg) => arg === '--lang' || arg.startsWith('--lang='))
  const asked = args[spoken]?.split('=')[1] ?? args[spoken + 1]
  const hindi = spoken >= 0 ? asked === 'hi' : io.language === 'hi'
  const L: Say = (en, hi) => (hindi ? hi : en)
  const out = (text: string) => io.stdout(new TextEncoder().encode(text.endsWith('\n') ? text : `${text}\n`))

  const rest = [...args]
  if (spoken === 0) rest.splice(0, args[0].includes('=') ? 1 : 2)
  try {
    if (rest[0] === '--version' || rest[0] === '-v') {
      await out(version)
      return 0
    }
    const group = COMMANDS.filter(({ name }) => name.split(' ')[0] === rest[0])
    const command = group.find(({ name }) => name === rest[0] || name === `${rest[0]} ${rest[1]}`)
    if (!command) {
      if (
        !rest.length ||
        ['--help', '-h', 'help'].includes(rest[0]) ||
        (group.length && [undefined, '--help', '-h'].includes(rest[1]))
      ) {
        await out(overview(L, group.length ? group : COMMANDS))
        return 0
      }
      throw new UsageError(
        L(
          `There is no job called “${rest.slice(0, group.length ? 2 : 1).join(' ')}”. Type bitkit --help for the list.`,
          `“${rest.slice(0, group.length ? 2 : 1).join(' ')}” नाम का कोई काम नहीं है। सूची के लिए bitkit --help लिखें।`,
        ),
      )
    }

    const parsed = parseArgs(rest.slice(command.name.split(' ').length), [...(command.options ?? []), ...EVERYWHERE], L)
    if (parsed.options.has('help')) {
      await out(commandHelp(command, L))
      return 0
    }
    const { words, options } = parsed
    const [least, most] = command.takes
    if (words.length < least || words.length > most)
      throw new UsageError(
        L(`Use: bitkit ${command.name} ${command.words}`, `ऐसे लिखें: bitkit ${command.name} ${command.words}`),
      )

    const value = (name: string) => {
      const found = options.get(name)
      return typeof found === 'string' ? found : undefined
    }
    const write = async (path: string, bytes: Uint8Array) => {
      try {
        await io.writeFile(path, bytes, options.has('force'))
      } catch (error) {
        if (code(error) !== 'ENOENT') throw error
        throw new Error(
          L(`The folder for ${path} does not exist. Make it first.`, `${path} के लिए फ़ोल्डर नहीं है। पहले उसे बनाएँ।`),
        )
      }
    }
    const read = new Map<string, Uint8Array>()
    const context: Context = {
      ...parsed,
      io,
      L,
      value,
      write,
      on: (name) => options.has(name),
      oneOf: (name, given, allowed) => {
        const match = allowed.find((item) => item === given)
        if (match) return match
        throw new UsageError(
          L(`${name}: choose one of ${allowed.join(', ')}.`, `${name}: इनमें से एक चुनें: ${allowed.join(', ')}।`),
        )
      },
      input: async (index = 0) => {
        const path = words[index] ?? '-'
        const name = path === '-' ? L('The input', 'यह इनपुट') : path
        let bytes = read.get(path)
        if (!bytes) {
          if (path === '-' && io.stdinIsScreen)
            throw new UsageError(
              L('Name a file, or pipe something in.', 'फ़ाइल का नाम लिखें, या पाइप से कुछ भेजें।') +
                `\nbitkit ${command.name} ${command.words}`,
            )
          bytes = path === '-' ? await io.readStdin() : await io.readFile(path)
          read.set(path, bytes)
        }
        return { name, bytes }
      },
      text: async (index = 0) => {
        const { bytes } = await context.input(index)
        return decodeText(bytes, detectEncoding(bytes))
      },
      save: async (bytes) => {
        const path = value('output')
        if (path !== undefined && path !== '-') return write(path, bytes)
        // Bytes that are not text would only make noise on a screen.
        const isPdf = new TextDecoder().decode(bytes.subarray(0, 4)) === '%PDF'
        if (io.stdoutIsScreen && (isPdf || bytes.subarray(0, 8192).includes(0)))
          throw new UsageError(L('Add -o and a name for the new file.', '-o के बाद नई फ़ाइल का नाम लिखें।'))
        await io.stdout(bytes)
      },
      print: async (text) => context.save(new TextEncoder().encode(text.endsWith('\n') || !text ? text : `${text}\n`)),
    }
    return (await command.run(context)) ?? 0
  } catch (error) {
    io.stderr(explain(error, L))
    return error instanceof UsageError ? 2 : 1
  }
}
