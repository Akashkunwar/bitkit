import { useI18n, type Language } from './i18n'
import { useTouch } from './useMedia'

const ENGLISH: [RegExp, string][] = [
  [/\band drop (?=(?:your|the|a) )/g, 'and choose '],
  // "paste" needs a keyboard, or a text box to paste into.
  [/,? or paste(?: (?:it|one|them))?(?: with Ctrl \+ V)?(?=[.,;!]|$)/g, ''],
  [/\bPaste or drop\b/g, 'Choose'],
  [/\bpaste or drop\b/g, 'choose'],
  [/\b(Choose|Pick|Open|Add) or drop\b/g, '$1'],
  [/\b(choose|pick|open|add) or drop\b/g, '$1'],
  [/^(Or d|D)rop\b( files?| (?:an?|the|your|any|some|one)\b[^.,]*?|[^.,]*?) here\b/, '$1rop$2'],
  [/^Drop (?=\S)/g, 'Choose '],
  [/\bDrop (?=(?:an?|the|your|any|one|two|files?|images?|photos?|pictures?|audio|\.|\d)(?:\b|\w))/g, 'Choose '],
  [
    /(?<=\b[Oo]r |: |, )drop (?=(?:an?|the|your|any|one|two|files?|images?|photos?|pictures?|\.|\d)(?:\b|\w))/g,
    'choose ',
  ],
  [/\s*Paste (?:works too|also works)\./g, ''],
  [/\b(Choose|choose) or paste\b/g, '$1'],
  [/,? or paste from the clipboard\b/g, ''],
  [/\bclick or tap\b/g, 'tap'],
  [/\bClick or tap\b/g, 'Tap'],
  // "click-through" and "clicks" are words of their own.
  [/\bClick(?=[ .,])(?! (?:to lead|rate))/g, 'Tap'],
  [/\bclick(?=[ .,])(?! (?:to lead|rate))/g, 'tap'],
]

const HINDI: [RegExp, string][] = [
  [/,? या (?:पेस्ट करें|चिपकाएँ)(?=[।.,]|$)/g, ''],
  [/(?:यहाँ )?(?:छोड़ें|डालें)(?=[।.,]|$)/g, 'चुनें'],
  [/क्लिक करें/g, 'टैप करें'],
]

/** The same sentence for a finger: a phone has nothing to drop, no Ctrl key and no mouse. */
export function touchWords(text: string, language: Language): string {
  // Some sentences on a Hindi page are still in English, and those need the English rules.
  const rules = language === 'hi' && /[\u0900-\u097f]/.test(text) ? HINDI : ENGLISH
  return rules.reduce((words, [from, to]) => words.replace(from, to), text)
}

/** How to play is about pieces and cards, not files, so only the clicks change. */
export function tapWords(text: string, language: Language): string {
  if (language === 'hi') return text.replace(/क्लिक करें/g, 'टैप करें')
  return text
    .replace(/\bPress Space, click or tap\b/g, 'Tap')
    .replace(/\bdouble-click\b/g, 'double-tap')
    .replace(/\bDouble-click\b/g, 'Double-tap')
    .replace(/\b([Cc])lick or tap\b/g, (_, first: string) => (first === 'C' ? 'Tap' : 'tap'))
    .replace(/\bClick(?=[ ,.])/g, 'Tap')
    .replace(/\bclick(?=[ ,.])/g, 'tap')
}

/** Puts a sentence about dropping, pasting or clicking into the visitor's terms. */
export function useTouchWords(): (text: string) => string {
  const { language } = useI18n()
  const touch = useTouch()
  return (text) => (touch ? touchWords(text, language) : text)
}
