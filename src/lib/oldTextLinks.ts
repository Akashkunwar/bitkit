/**
 * Where the parts of the old text tools went. "Text tools", "Text lab" and
 * "Glyphs" held a bit of everything; their jobs now sit in Case converter, Word
 * counter, Clean text, Fancy text, Code formatter, Lorem ipsum and the ciphers page.
 * An address saved with one of their modes still opens the same job.
 */
const OLD: Record<string, Record<string, string>> = {
  '/case-converter': {
    count: '/word-counter',
    csv: '/table',
    dummy: '/lorem-ipsum',
    lines: '/text-extract?mode=clean',
    format: '/code-formatter',
    shape: '/styler?mode=play',
  },
  '/codes': {
    density: '/word-counter?mode=repeats',
    html: '/playground?mode=look',
  },
  '/text-extract': {
    repeats: '/word-counter?mode=repeats',
    accents: '/text-extract?mode=clean&do=accents',
    marks: '/text-extract?mode=clean&do=accents',
    format: '/text-extract?mode=clean&do=invisible',
    nfc: '/text-extract?mode=clean&do=nfc',
    nfd: '/text-extract?mode=clean&do=nfd',
    nfkc: '/text-extract?mode=clean&do=nfkc',
    emails: '/text-extract?find=emails',
    urls: '/text-extract?find=urls',
    points: '/codes?mode=points',
    chars: '/codes?mode=points',
    pig: '/styler?mode=play&play=pig',
    leet: '/styler?mode=play&play=leet',
    palindrome: '/styler?mode=play&play=palindrome',
    acronym: '/styler?mode=play&play=acronym',
    anagram: '/styler?mode=play&play=anagram',
  },
}

/** The new address for a mode this tool no longer has, or null. */
export function oldTextAddress(path: string, mode: string | null): string | null {
  return (mode && OLD[path]?.[mode]) || null
}
