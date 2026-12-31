import { useMemo } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { NumberSlider } from '../../components/NumberSlider'
import { SendTo } from '../../components/SendTo'
import { acronym, anagrams, isPalindrome, pigLatin, plainLetters, toLeet } from '../../lib/glyphs'
import { useI18n } from '../../lib/i18n'
import { bionicPieces, repeatText, reverseText } from '../../lib/shape'
import { useCopied } from '../../lib/useCopied'
import { useQueryMode } from '../../lib/useQueryMode'

const PLAY_IDS = ['repeat', 'reverse', 'bionic', 'leet', 'pig', 'acronym', 'anagram', 'palindrome'] as const
type Play = (typeof PLAY_IDS)[number]

const JOBS: Record<Play, { en: string; hi: string; hint: string; hintHi: string }> = {
  repeat: {
    en: 'Repeat text',
    hi: 'टेक्स्ट दोहराएँ',
    hint: 'The same words as many times as you like.',
    hintHi: 'वही शब्द, जितनी बार चाहें।',
  },
  reverse: {
    en: 'Write backwards',
    hi: 'उल्टा लिखें',
    hint: 'The last letter comes first.',
    hintHi: 'आख़िरी अक्षर सबसे पहले।',
  },
  bionic: {
    en: 'Bold word starts',
    hi: 'शब्दों की शुरुआत मोटी',
    hint: 'The first letters of each word are bold, which some people find easier to read. Copies as Markdown.',
    hintHi: 'हर शब्द के पहले अक्षर मोटे होते हैं, जो कुछ लोगों को पढ़ने में आसान लगता है। Markdown में कॉपी होता है।',
  },
  leet: {
    en: 'Leet',
    hi: 'Leet',
    hint: 'Numbers stand in for a, e, i, o, s and t.',
    hintHi: 'a, e, i, o, s और t की जगह अंक।',
  },
  pig: {
    en: 'Pig Latin',
    hi: 'Pig Latin',
    hint: 'The first sounds of each English word move to its end.',
    hintHi: 'हर अंग्रेज़ी शब्द की पहली आवाज़ आख़िर में चली जाती है।',
  },
  acronym: { en: 'Acronym', hi: 'संक्षेप', hint: 'The first letter of each word.', hintHi: 'हर शब्द का पहला अक्षर।' },
  anagram: {
    en: 'Letter arrangements',
    hi: 'अक्षरों के क्रम',
    hint: 'Up to 24 ways to order two to seven letters.',
    hintHi: 'दो से सात अक्षरों को लगाने के 24 तक तरीके।',
  },
  palindrome: {
    en: 'Same both ways?',
    hi: 'दोनों ओर से एक जैसा?',
    hint: 'Checks whether it reads the same backwards, leaving out spaces, marks and capitals.',
    hintHi: 'देखता है कि उल्टा पढ़ने पर भी वही है या नहीं। स्पेस, निशान और बड़े अक्षर नहीं गिनता।',
  },
}

export function PlayPanel({ text, times, setTimes }: { text: string; times: number; setTimes: (n: number) => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [play, setPlay] = useQueryMode<Play>(PLAY_IDS, 'repeat', 'play')
  const { copied, copy } = useCopied()
  const letters = play === 'anagram' ? plainLetters(text).filter((letter) => /\p{L}/u.test(letter)).length : 0
  const wrong = play === 'anagram' && !!text.trim() && (letters < 2 || letters > 7)

  const output = useMemo(() => {
    if (!text.trim() || wrong) return ''
    switch (play) {
      case 'repeat':
        return repeatText(text, times, /\n/.test(text) ? '\n' : ' ')
      case 'reverse':
        return reverseText(text)
      case 'bionic':
        return bionicPieces(text)
          .map((piece) => (piece.bold ? `**${piece.text}**` : piece.text))
          .join('')
      case 'leet':
        return toLeet(text)
      case 'pig':
        return pigLatin(text)
      case 'acronym':
        return /[\p{L}\p{N}]/u.test(text) ? acronym(text) : ''
      case 'anagram':
        return anagrams(text)
      default:
        return ''
    }
  }, [play, text, times, wrong])

  return (
    <>
      <label className="field">
        <span>{L('What to do', 'क्या करना है')}</span>
        <select className="text-input" value={play} onChange={(event) => setPlay(event.target.value as Play)}>
          {PLAY_IDS.map((id) => (
            <option key={id} value={id}>
              {L(JOBS[id].en, JOBS[id].hi)}
            </option>
          ))}
        </select>
        <span className="hint">{L(JOBS[play].hint, JOBS[play].hintHi)}</span>
      </label>
      {play === 'repeat' ? (
        <NumberSlider label={L('How many times', 'कितनी बार')} min={1} max={200} value={times} onChange={setTimes} />
      ) : null}
      {wrong ? (
        <ErrorText>{L('Type two to seven letters.', 'दो से सात अक्षर लिखें।')}</ErrorText>
      ) : play === 'palindrome' ? (
        <p className="big-answer" role="status">
          {!/[\p{L}\p{N}]/u.test(text)
            ? null
            : isPalindrome(text)
              ? L('Yes, it reads the same both ways.', 'हाँ, दोनों ओर से एक जैसा है।')
              : L('No, it changes when read backwards.', 'नहीं, उल्टा पढ़ने पर बदल जाता है।')}
        </p>
      ) : (
        <>
          {play === 'bionic' && output ? (
            <p className="bionic-preview">
              {bionicPieces(text).map((piece, index) =>
                piece.bold ? <strong key={index}>{piece.text}</strong> : <span key={index}>{piece.text}</span>,
              )}
            </p>
          ) : (
            <label className="field">
              <span>{L('Result', 'नतीजा')}</span>
              <textarea className="text-input" rows={6} readOnly value={output} />
            </label>
          )}
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={!output} onClick={() => void copy(output)}>
              {copied ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
            </button>
          </div>
          <SendTo from="styler" text={output} />
        </>
      )}
    </>
  )
}
