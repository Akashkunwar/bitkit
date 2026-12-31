/**
 * A yes to voices that send the text to another company. Each voice has a yes of its own. Kept apart from the tool's
 * settings, because a link can fill those in and must never be able to answer this for the visitor.
 */

/** Starts like the answers about downloads, which stay on this device and out of backups. */
const KEY = 'bitkit-cdn-voices'

/** Holds the answers when the browser refuses to store them, as some private windows do. */
let answers: string[] | null = null

function agreed(): string[] {
  if (answers) return answers
  try {
    const found: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    answers = Array.isArray(found) ? found.filter((item) => typeof item === 'string') : []
  } catch {
    answers = []
  }
  return answers
}

function store(next: string[]): void {
  answers = next
  try {
    if (next.length) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    // Remembered until the page closes.
  }
}

export const hasVoiceYes = (voiceURI: string) => agreed().includes(voiceURI)

export const giveVoiceYes = (voiceURI: string) => store([...agreed().filter((item) => item !== voiceURI), voiceURI])

export const takeVoiceYes = (voiceURI: string) => store(agreed().filter((item) => item !== voiceURI))
