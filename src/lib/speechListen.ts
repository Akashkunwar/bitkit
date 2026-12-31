/**
 * Dictation through the browser's speech recogniser.
 *
 * Unlike on-device text-to-speech, Chrome's recogniser sends audio to the
 * browser vendor, unless the browser has the language on the device. Callers
 * have to say that before the microphone starts. Firefox and some locked-down
 * browsers have no recogniser at all.
 */

type SpeechResult = { isFinal: boolean; 0: { transcript: string } }

type RecognitionEvent = { resultIndex: number; results: ArrayLike<SpeechResult> }

type RecognitionError = { error: string }

type Recognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  /** Newer Chrome only: true keeps the sound on the device. */
  processLocally?: boolean
  onresult: ((event: RecognitionEvent) => void) | null
  onerror: ((event: RecognitionError) => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
  abort: () => void
}

type RecognitionCtor = (new () => Recognition) & {
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>
}

function ctor(): RecognitionCtor | null {
  const w = window as Window & { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export function canDictate(): boolean {
  return typeof window !== 'undefined' && ctor() != null
}

/** True when the browser already has this language on the device, so that the sound need not leave it. */
export async function listensHere(lang: string): Promise<boolean> {
  try {
    return (await ctor()?.available?.({ langs: [lang], processLocally: true })) === 'available'
  } catch {
    return false
  }
}

export type ListenProblem = 'blocked' | 'no-service' | 'no-microphone' | 'network' | 'language' | 'stopped'

const PROBLEMS: Record<string, ListenProblem> = {
  'not-allowed': 'blocked',
  'service-not-allowed': 'no-service',
  'audio-capture': 'no-microphone',
  network: 'network',
  'language-not-supported': 'language',
}

/** Silence, or another page that wanted the microphone for a moment. Listening goes on after these. */
const PASSING = new Set(['no-speech', 'aborted'])

/** A recogniser that ends sooner than this never really started. */
const TOO_SOON = 1000
/** That many of those in a row, and it is not going to work. */
const TRIES = 5
/** How long to wait for the last words after Stop. */
const LAST_WORDS = 2000

export type Dictation = {
  /** Stops listening. The last words can still arrive before `onEnd`. */
  stop: () => void
  /** Ends at once and calls nothing back, for a page that is closing. */
  cancel: () => void
}

/**
 * Listens until `stop`. Browsers end a recogniser after a pause in speech, so a new one takes over each time, and words
 * that were not final yet are kept.
 */
export function startDictation(options: {
  lang: string
  /** Keep the sound on the device. Only when `listensHere` said it can. */
  local?: boolean
  onText: (text: string, final: boolean) => void
  onEnd: () => void
  onError: (problem: ListenProblem) => void
}): Dictation {
  const Ctor = ctor()
  if (!Ctor) throw new Error('This browser has no speech recognition.')
  // On Android the results of a long session repeat what came before, so each sentence gets a session of its own.
  const continuous = !/Android/i.test(navigator.userAgent)
  let current: Recognition | null = null
  let pending = ''
  let problem: ListenProblem | null = null
  let stopping = false
  let over = false
  let quick = 0
  let timer = 0

  const keepPending = () => {
    const words = pending.trim()
    pending = ''
    if (words) options.onText(words, true)
  }

  const end = () => {
    if (over) return
    over = true
    window.clearTimeout(timer)
    document.removeEventListener('visibilitychange', onSeen)
    const last = current
    current = null
    if (last) {
      last.onresult = last.onerror = last.onend = null
      last.abort()
    }
    keepPending()
    if (problem) options.onError(problem)
    options.onEnd()
  }

  const listen = () => {
    if (over || stopping) return end()
    const rec = new Ctor()
    current = rec
    rec.lang = options.lang || navigator.language || 'en'
    rec.continuous = continuous
    rec.interimResults = true
    if (options.local) rec.processLocally = true
    const began = Date.now()
    let heard = false
    /** Results already passed on as final. */
    let settled = 0
    rec.onresult = (event) => {
      if (current !== rec) return
      heard = true
      let ready = ''
      while (settled < event.results.length && event.results[settled].isFinal) {
        ready += event.results[settled][0]?.transcript ?? ''
        settled += 1
      }
      pending = ''
      for (let i = settled; i < event.results.length; i += 1) pending += event.results[i][0]?.transcript ?? ''
      if (ready.trim()) options.onText(ready, true)
      options.onText(pending, false)
    }
    rec.onerror = (event) => {
      if (current !== rec || PASSING.has(event.error)) return
      problem = PROBLEMS[event.error] ?? 'stopped'
    }
    rec.onend = () => {
      if (current !== rec) return
      current = null
      keepPending()
      if (problem || stopping) return end()
      quick = !heard && Date.now() - began < TOO_SOON ? quick + 1 : 0
      if (quick >= TRIES) {
        // A phone gives the microphone to nobody while the page is out of sight. Wait for the return.
        if (document.hidden) return
        problem = 'stopped'
        return end()
      }
      timer = window.setTimeout(listen, 150 * (quick + 1))
    }
    try {
      rec.start()
    } catch {
      problem = 'stopped'
      end()
    }
  }

  const onSeen = () => {
    if (document.hidden || over || current) return
    quick = 0
    window.clearTimeout(timer)
    listen()
  }

  document.addEventListener('visibilitychange', onSeen)
  listen()

  return {
    stop: () => {
      if (over || stopping) return
      stopping = true
      if (!current) return end()
      window.clearTimeout(timer)
      timer = window.setTimeout(end, LAST_WORDS)
      try {
        current.stop()
      } catch {
        end()
      }
    },
    cancel: () => {
      over = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onSeen)
      const last = current
      current = null
      if (!last) return
      last.onresult = last.onerror = last.onend = null
      last.abort()
    },
  }
}

/** Writing that puts no space between words. */
const NO_SPACES =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}ー々。、，！？]/u

/** Adds what was heard to what is written: one space, and a capital at the start of a sentence. */
export function addHeard(written: string, heard: string): string {
  const words = heard.trim()
  if (!words) return written
  const fresh = !written.trim() || /[.!?…]["'”’)]*\s*$|\n\s*$/.test(written)
  const said = fresh ? words.replace(/^\p{Ll}/u, (letter) => letter.toLocaleUpperCase()) : words
  const joined = NO_SPACES.test([...written.slice(-2)].pop() ?? '') && NO_SPACES.test([...said][0])
  const tight = !written || joined || /\s$/.test(written) || /^[.,!?;:।。、，！？]/.test(said)
  return written + (tight ? '' : ' ') + said
}

/** Chosen by hand: languages that browsers offer for dictation. Indian ones come first in the menu. */
export const INDIAN_DICTATION = [
  'hi-IN',
  'en-IN',
  'bn-IN',
  'te-IN',
  'mr-IN',
  'ta-IN',
  'ur-IN',
  'gu-IN',
  'kn-IN',
  'ml-IN',
  'pa-Guru-IN',
]

export const OTHER_DICTATION = [
  ...['af-ZA', 'am-ET', 'ar-AE', 'ar-EG', 'ar-SA', 'az-AZ', 'bg-BG', 'bn-BD', 'ca-ES', 'cs-CZ', 'da-DK', 'de-AT'],
  ...['de-CH', 'de-DE', 'el-GR', 'en-AU', 'en-CA', 'en-GB', 'en-KE', 'en-NG', 'en-NZ', 'en-PH', 'en-US', 'en-ZA'],
  ...['es-AR', 'es-CO', 'es-ES', 'es-MX', 'es-US', 'et-EE', 'eu-ES', 'fa-IR', 'fi-FI', 'fil-PH', 'fr-CA', 'fr-CH'],
  ...['fr-FR', 'gl-ES', 'he-IL', 'hr-HR', 'hu-HU', 'hy-AM', 'id-ID', 'is-IS', 'it-IT', 'ja-JP', 'jv-ID', 'ka-GE'],
  ...['km-KH', 'ko-KR', 'lo-LA', 'lt-LT', 'lv-LV', 'ms-MY', 'nb-NO', 'ne-NP', 'nl-BE', 'nl-NL', 'pl-PL', 'pt-BR'],
  ...['pt-PT', 'ro-RO', 'ru-RU', 'si-LK', 'sk-SK', 'sl-SI', 'sr-RS', 'su-ID', 'sv-SE', 'sw-KE', 'sw-TZ', 'ta-LK'],
  ...['th-TH', 'tr-TR', 'uk-UA', 'ur-PK', 'uz-UZ', 'vi-VN', 'zh-CN', 'zh-HK', 'zh-TW', 'zu-ZA'],
]

export const DICTATION_LANGUAGES = [...INDIAN_DICTATION, ...OTHER_DICTATION]

/** The nearest offered language: the page in Hindi means Hindi, otherwise what the browser is set to. */
export function dictationLanguage(page: 'en' | 'hi', browser: readonly string[]): string {
  if (page === 'hi') return 'hi-IN'
  for (const wanted of browser) {
    const exact = DICTATION_LANGUAGES.find((code) => code.toLowerCase() === wanted.toLowerCase())
    if (exact) return exact
    const base = wanted.toLowerCase().split('-')[0]
    if (base === 'en') return 'en-US'
    const near =
      DICTATION_LANGUAGES.find((code) => code.toLowerCase() === `${base}-${base}`) ??
      DICTATION_LANGUAGES.find((code) => code.toLowerCase().split('-')[0] === base)
    if (near) return near
  }
  return 'en-US'
}
