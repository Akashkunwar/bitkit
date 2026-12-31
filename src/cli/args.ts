import { UsageError, type Say } from './io'

export type OptionSpec = {
  name: string
  short?: string
  /** What stands after it, as [English, Hindi]. An option without one is a switch. */
  value?: [string, string]
  help: [string, string]
}

export type Parsed = { words: string[]; options: Map<string, string | true> }

/** Reads --name value, --name=value, -o value, switches, and -- before names that start with a dash. */
export function parseArgs(args: string[], specs: OptionSpec[], L: Say): Parsed {
  const words: string[] = []
  const options = new Map<string, string | true>()
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i]
    if (arg === '--') {
      words.push(...args.slice(i + 1))
      break
    }
    if (!arg.startsWith('-') || arg === '-') {
      words.push(arg)
      continue
    }
    const [, dashes, name, inline] = /^(--?)([^=]*)(?:=([\s\S]*))?$/.exec(arg)!
    const spec = specs.find((item) => (dashes === '--' ? item.name : item.short) === name)
    if (!spec) throw new UsageError(L(`Unknown option ${arg}.`, `${arg} नाम का विकल्प नहीं है।`))
    if (!spec.value) {
      if (inline !== undefined)
        throw new UsageError(L(`--${spec.name} takes no value.`, `--${spec.name} के साथ कुछ नहीं लिखा जाता।`))
      options.set(spec.name, true)
      continue
    }
    const value = inline ?? args[(i += 1)]
    if (value === undefined)
      throw new UsageError(L(`--${spec.name} needs a value.`, `--${spec.name} के बाद कुछ लिखना ज़रूरी है।`))
    options.set(spec.name, value)
  }
  return { words, options }
}
