import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { Check, Copy, Delete, History, Keyboard, Trash2 } from 'lucide-react'
import { MiniWindow } from '../../components/MiniWindow'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { getPref, setPref } from '../../lib/db'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import { useTouch } from '../../lib/useMedia'
import { calcMessage, type AngleMode } from '../../lib/calc'
import { combine, packExact, showOutcome, tryWorkOut, unpackExact, workOut, type Outcome } from '../../lib/calcExact'
import { numberLocale, setNumberStyle, useNumberStyle } from '../../lib/numberStyle'
import { useShareLink } from '../../lib/shareLink'
import { useRemoval } from '../../lib/useRemoval'
import './calculator.css'

type Entry = { expr: string; result: number; at: number; exact?: string }
type Answer = Outcome & {
  /** The sum it came from, so that "ans" can be written out in the history and in a link. */
  from: string
}

const HISTORY_KEY = 'calc-history'
const HISTORY_MAX = 60
/** A chain of answers inside answers is cut here and goes on from the number. */
const LONGEST_FROM = 160
const NOTHING: Outcome = { value: 0, exact: { n: 0n, d: 1n } }

const outcomeOf = (entry: Entry): Outcome => ({ value: entry.result, exact: unpackExact(entry.exact) })

type Key = {
  label: string
  /** Text inserted at the cursor, or a command. */
  insert?: string
  action?: 'clear' | 'back' | 'equals' | 'negate' | 'angle' | 'second'
  aria?: [en: string, hi: string]
  tone?: 'op' | 'fn' | 'accent' | 'muted'
}

const BASIC: Key[] = [
  { label: 'AC', action: 'clear', tone: 'muted', aria: ['All clear', 'सब साफ़ करें'] },
  { label: '⌫', action: 'back', tone: 'muted', aria: ['Backspace', 'एक अक्षर मिटाएँ'] },
  { label: '%', insert: '%', tone: 'muted', aria: ['Percent', 'प्रतिशत'] },
  { label: '÷', insert: '÷', tone: 'op', aria: ['Divide', 'भाग'] },
  { label: '7', insert: '7' },
  { label: '8', insert: '8' },
  { label: '9', insert: '9' },
  { label: '×', insert: '×', tone: 'op', aria: ['Multiply', 'गुणा'] },
  { label: '4', insert: '4' },
  { label: '5', insert: '5' },
  { label: '6', insert: '6' },
  { label: '−', insert: '−', tone: 'op', aria: ['Minus', 'घटाएँ'] },
  { label: '1', insert: '1' },
  { label: '2', insert: '2' },
  { label: '3', insert: '3' },
  { label: '+', insert: '+', tone: 'op', aria: ['Plus', 'जोड़ें'] },
  { label: '±', action: 'negate', aria: ['Change sign', 'चिह्न बदलें'] },
  { label: '0', insert: '0' },
  { label: '.', insert: '.', aria: ['Decimal point', 'दशमलव बिंदु'] },
  { label: '=', action: 'equals', tone: 'accent', aria: ['Equals', 'बराबर'] },
]

function scientific(second: boolean, angle: AngleMode): Key[] {
  const fn = (label: string, insert: string, en: string, hi: string): Key => ({
    label,
    insert,
    tone: 'fn',
    aria: [en, hi],
  })
  return [
    { label: '2nd', action: 'second', tone: second ? 'accent' : 'fn', aria: ['Second functions', 'दूसरे फ़ंक्शन'] },
    {
      label: angle === 'deg' ? 'DEG' : 'RAD',
      action: 'angle',
      tone: 'fn',
      aria: angle === 'deg' ? ['Angle unit: degrees', 'कोण: डिग्री'] : ['Angle unit: radians', 'कोण: रेडियन'],
    },
    fn('(', '(', 'Open bracket', 'कोष्ठक खोलें'),
    fn(')', ')', 'Close bracket', 'कोष्ठक बंद करें'),
    second ? fn('sin⁻¹', 'asin(', 'Arcsine', 'साइन का उल्टा') : fn('sin', 'sin(', 'Sine', 'साइन'),
    second ? fn('cos⁻¹', 'acos(', 'Arccosine', 'कोसाइन का उल्टा') : fn('cos', 'cos(', 'Cosine', 'कोसाइन'),
    second ? fn('tan⁻¹', 'atan(', 'Arctangent', 'टैन का उल्टा') : fn('tan', 'tan(', 'Tangent', 'टैन'),
    second ? fn('∛', 'cbrt(', 'Cube root', 'घनमूल') : fn('√', '√(', 'Square root', 'वर्गमूल'),
    // ℯ is a sign of its own: "2e+3" would be two thousand.
    second ? fn('eˣ', 'ℯ^', 'e to the power', 'e का घात') : fn('ln', 'ln(', 'Natural log', 'प्राकृतिक लॉग'),
    second ? fn('10ˣ', '10^', 'Ten to the power', '10 का घात') : fn('log', 'log(', 'Log base 10', 'लॉग, आधार 10'),
    fn('x²', '^2', 'Square', 'वर्ग'),
    fn('xʸ', '^', 'Power', 'घात'),
    fn('π', 'π', 'Pi', 'पाई'),
    fn('e', 'ℯ', "Euler's number", 'ऑयलर संख्या e'),
    fn('n!', '!', 'Factorial', 'फ़ैक्टोरियल'),
    fn('1/x', '^(-1)', 'Reciprocal', 'व्युत्क्रम, 1/x'),
    second ? fn('nPr', 'nPr(', 'Permutations', 'क्रमचय') : fn('nCr', 'nCr(', 'Combinations', 'संचय'),
    fn('mod', ' mod ', 'Modulo', 'शेषफल (mod)'),
    fn('|x|', 'abs(', 'Absolute value', 'निरपेक्ष मान'),
    fn('Ans', 'ans', 'Previous answer', 'पिछला जवाब'),
  ]
}

export default function CalculatorTool() {
  const takeOut = useRemoval()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [expr, setExpr] = useState('')
  const [angle, setAngle] = useState<AngleMode>('deg')
  const [second, setSecond] = useState(false)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const [memory, setMemory] = useState<Outcome>(NOTHING)
  const [history, setHistory] = useState<Entry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [justEvaluated, setJustEvaluated] = useState(false)
  const [full, setFull] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const touch = useTouch()
  // On a phone the keys on the page are the keyboard, until letters are asked for.
  const [typing, setTyping] = useState(false)
  useNumberStyle()
  const lakhs = numberLocale() === 'en-IN'
  const { copied, copy } = useCopied(1400)

  useEffect(() => {
    void getPref<Entry[]>(HISTORY_KEY, []).then((stored) => {
      const list = Array.isArray(stored)
        ? stored.filter((entry) => typeof entry?.expr === 'string' && typeof entry.result === 'number')
        : []
      setHistory(list)
      if (list[0]) setAnswer((now) => now ?? { ...outcomeOf(list[0]), from: list[0].expr })
    })
  }, [])

  const scope = useMemo(() => ({ ans: answer?.value, ansExact: answer?.exact, angle }), [answer, angle])
  const preview = useMemo(() => tryWorkOut(expr, scope), [expr, scope])

  /** The sum with "ans" written out, so that it means the same tomorrow or on another device. */
  const written = useMemo(() => (answer ? expr.replace(/\bans(?![a-z])/gi, `(${answer.from})`) : expr), [expr, answer])
  useShareLink({ sum: [written, setExpr], angle: [angle, setAngle, ['deg', 'rad']] })

  const change = (next: string) => {
    setExpr(next)
    setError(null)
    setJustEvaluated(false)
    setFull(false)
  }

  const focusAt = (position: number) => {
    window.requestAnimationFrame(() => {
      const input = inputRef.current
      if (!input) return
      // Pressing a key must not move the keys away from under the thumb.
      input.focus({ preventScroll: true })
      input.setSelectionRange(position, position)
    })
  }

  /** What a sum goes on from after "=": the number itself, or "ans" where the number was shortened. */
  const carried = () => {
    if (!answer) return expr
    if (showOutcome(answer).rounded) return 'ans'
    return expr.startsWith('-') ? `(${expr})` : expr
  }

  const insert = useCallback(
    (text: string) => {
      const input = inputRef.current
      // After "=", typing a digit starts fresh; an operator continues from the answer.
      const continuing = justEvaluated && /^[\s+\-−×÷*/^%!)]/.test(text)
      const base = justEvaluated ? (continuing ? carried() : '') : expr
      const start = justEvaluated ? base.length : (input?.selectionStart ?? base.length)
      const end = justEvaluated ? base.length : (input?.selectionEnd ?? base.length)
      const before = base.slice(0, start)
      // "ans" and "sin(" side by side would read as one word.
      const joined = /[a-z]$/i.test(before) && /^[a-z]/i.test(text) && text.length > 1 ? `×${text}` : text
      change(before + joined + base.slice(end))
      focusAt(start + joined.length)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- carried and change only read what is listed
    [expr, justEvaluated, answer],
  )

  const evaluate = () => {
    if (!expr.trim()) return
    try {
      const outcome = workOut(expr, scope)
      const { text } = showOutcome(outcome)
      const entry: Entry = { expr: written, result: outcome.value, at: Date.now(), exact: packExact(outcome.exact) }
      const next = [entry, ...history.filter((h) => h.expr !== written)].slice(0, HISTORY_MAX)
      setHistory(next)
      void setPref(HISTORY_KEY, next)
      setAnswer({ ...outcome, from: written.length <= LONGEST_FROM ? written : text })
      setExpr(text)
      setError(null)
      setJustEvaluated(true)
    } catch (err) {
      setError(calcMessage(err, language))
    }
  }

  const press = (key: Key) => {
    if (key.insert) {
      insert(key.insert)
      return
    }
    switch (key.action) {
      case 'clear':
        change('')
        focusAt(0)
        break
      case 'back': {
        const input = inputRef.current
        const start = input?.selectionStart ?? expr.length
        const end = input?.selectionEnd ?? expr.length
        if (start !== end) {
          change(expr.slice(0, start) + expr.slice(end))
          focusAt(start)
        } else if (start > 0) {
          change(expr.slice(0, start - 1) + expr.slice(start))
          focusAt(start - 1)
        }
        break
      }
      case 'equals':
        evaluate()
        break
      case 'negate':
        if (expr.trim()) {
          const now = justEvaluated && carried() === 'ans' ? 'ans' : expr
          change(/^-\([^()]*\)$/.test(now) ? now.slice(2, -1) : `-(${now})`)
        }
        break
      case 'angle':
        setAngle((a) => (a === 'deg' ? 'rad' : 'deg'))
        break
      case 'second':
        setSecond((s) => !s)
        break
    }
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || (event.key === '=' && !event.shiftKey)) {
      event.preventDefault()
      evaluate()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      change('')
    } else if (justEvaluated && event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
      event.preventDefault()
      insert(event.key === '*' ? '×' : event.key === '/' ? '÷' : event.key)
    }
  }

  const current: Outcome | null = justEvaluated ? answer : preview
  const memoryValue = current ?? answer ?? NOTHING
  const shown = current ? showOutcome(current, { group: true, full }) : null
  const hasMemory = memory.value !== 0
  const memoryText = hasMemory ? showOutcome(memory, { group: true }).text : ''

  const toggleTyping = () => {
    // The keyboard only follows a new inputmode when the box is entered again, and only within the press.
    flushSync(() => setTyping(!typing))
    inputRef.current?.blur()
    inputRef.current?.focus()
  }

  const clearHistory = () => {
    let list = history
    takeOut(
      history,
      (change) => {
        list = change(list)
        setHistory(list)
        void setPref(HISTORY_KEY, list)
      },
      [],
    )
  }

  return (
    <ToolLayout
      title="Calculator"
      lede="A scientific calculator you can type into: 2π, 200 + 18%, 10% of 200, sin 30, 5!, √2. It shows the answer as you type, keeps every digit of long numbers, and has a memory and a history."
    >
      <div className="calc-layout">
        <MiniWindow title={L('Calculator', 'कैलकुलेटर')} width={360} height={620}>
          <section className="panel calc" aria-label={L('Calculator', 'कैलकुलेटर')}>
            <div className="calc-display">
              <div className="calc-status">
                <span className="badge">{angle === 'deg' ? L('Degrees', 'डिग्री') : L('Radians', 'रेडियन')}</span>
                {hasMemory ? <span className="badge">M = {memoryText}</span> : null}
                {second ? <span className="badge">2nd</span> : null}
                <span className="calc-tools">
                  <button
                    type="button"
                    className="calc-tool"
                    aria-label={L(
                      `Commas as in ${lakhs ? '12,34,567' : '1,234,567'}. Press for ${lakhs ? '1,234,567' : '12,34,567'}, in every tool.`,
                      `अल्पविराम ${lakhs ? '12,34,567' : '1,234,567'} की तरह हैं। हर टूल में ${lakhs ? '1,234,567' : '12,34,567'} के लिए दबाएँ।`,
                    )}
                    title={L('Change how digits are grouped', 'अंकों के समूह बदलें')}
                    onClick={() => setNumberStyle(lakhs ? 'international' : 'indian')}
                  >
                    {lakhs ? '1,00,000' : '100,000'}
                  </button>
                  {touch ? (
                    <button
                      type="button"
                      className="calc-tool"
                      aria-pressed={typing}
                      aria-label={L('Type with the phone keyboard', 'फ़ोन के कीबोर्ड से लिखें')}
                      onClick={toggleTyping}
                    >
                      <Keyboard size={18} aria-hidden="true" />
                    </button>
                  ) : null}
                </span>
              </div>
              <label className="visually-hidden" htmlFor="calc-expression">
                {L('Expression', 'हिसाब')}
              </label>
              <input
                id="calc-expression"
                ref={inputRef}
                className="calc-input"
                value={expr}
                placeholder="0"
                inputMode={touch && !typing ? 'none' : 'text'}
                enterKeyHint="go"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                autoFocus
                onChange={(e) => change(e.target.value)}
                onKeyDown={onKeyDown}
              />
              <div className="calc-result" aria-live="polite">
                {error ? (
                  <ErrorText as="span">{error}</ErrorText>
                ) : current && shown ? (
                  <>
                    <output htmlFor="calc-expression" className="calc-value">
                      {shown.rounded ? '≈ ' : justEvaluated ? '' : '= '}
                      {shown.text.split(',').map((part, index) => (
                        <Fragment key={index}>
                          {index ? ',' : null}
                          <wbr />
                          {part}
                        </Fragment>
                      ))}
                    </output>
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm btn-ghost"
                      aria-label={copied ? L('Copied', 'कॉपी हो गया') : L('Copy result', 'जवाब कॉपी करें')}
                      onClick={() => void copy(showOutcome(current, { full }).text)}
                    >
                      {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                    </button>
                  </>
                ) : (
                  <span className="muted">&nbsp;</span>
                )}
              </div>
              {shown && shown.more !== null && !error ? (
                <button type="button" className="btn btn-sm btn-ghost calc-more" onClick={() => setFull(!full)}>
                  {full
                    ? L('Short answer', 'छोटा जवाब')
                    : shown.more
                      ? L(`Show all ${shown.more} digits`, `सभी ${shown.more} अंक दिखाएँ`)
                      : L('Show more digits', 'और अंक दिखाएँ')}
                </button>
              ) : null}
            </div>

            <div className="calc-memory" role="group" aria-label={L('Memory', 'मेमोरी')}>
              <button
                type="button"
                className="calc-mem"
                onClick={() => setMemory(NOTHING)}
                disabled={!hasMemory}
                aria-label={L('Clear memory', 'मेमोरी साफ़ करें')}
              >
                MC
              </button>
              <button
                type="button"
                className="calc-mem"
                onClick={() => insert(showOutcome(memory).text)}
                disabled={!hasMemory}
                aria-label={L('Memory recall', 'मेमोरी से लाएँ')}
              >
                MR
              </button>
              <button
                type="button"
                className="calc-mem"
                onClick={() => setMemory((m) => combine(m, memoryValue, '+'))}
                aria-label={L('Add to memory', 'मेमोरी में जोड़ें')}
              >
                M+
              </button>
              <button
                type="button"
                className="calc-mem"
                onClick={() => setMemory((m) => combine(m, memoryValue, '-'))}
                aria-label={L('Subtract from memory', 'मेमोरी में से घटाएँ')}
              >
                M−
              </button>
            </div>

            <div className="calc-keys">
              <div className="calc-grid calc-grid-sci">
                {scientific(second, angle).map((key) => (
                  <button
                    key={key.label}
                    type="button"
                    className="calc-key"
                    data-tone={key.tone}
                    aria-label={key.aria ? L(...key.aria) : key.label}
                    aria-pressed={key.action === 'second' ? second : undefined}
                    onClick={() => press(key)}
                  >
                    {key.label}
                  </button>
                ))}
              </div>
              <div className="calc-grid calc-grid-basic">
                {BASIC.map((key) => (
                  <button
                    key={key.label}
                    type="button"
                    className="calc-key"
                    data-tone={key.tone}
                    aria-label={key.aria ? L(...key.aria) : key.label}
                    onClick={() => press(key)}
                  >
                    {key.label === '⌫' ? <Delete size={18} aria-hidden="true" /> : key.label}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </MiniWindow>

        <aside className="panel calc-history">
          <div className="panel-title">
            <h2>
              <History size={16} aria-hidden="true" /> {L('History', 'इतिहास')}
            </h2>
            {history.length ? (
              <button type="button" className="btn btn-sm btn-ghost" onClick={clearHistory}>
                <Trash2 size={14} aria-hidden="true" />
                {L('Clear', 'साफ़ करें')}
              </button>
            ) : null}
          </div>
          {history.length ? (
            <ol className="calc-history-list">
              {history.map((entry) => (
                <li key={entry.at}>
                  <button
                    type="button"
                    onClick={() => {
                      change(entry.expr)
                      focusAt(entry.expr.length)
                    }}
                    title={L('Use this again', 'इसे फिर इस्तेमाल करें')}
                  >
                    <span className="calc-history-expr">{entry.expr}</span>
                    <HistoryResult entry={entry} />
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="hint">
              {L(
                'Results you calculate show up here. Tap one to reuse it.',
                'आपके जवाब यहाँ जुड़ते जाएँगे। फिर इस्तेमाल करने के लिए किसी को दबाएँ।',
              )}
            </p>
          )}
          <details className="calc-help">
            <summary>{L('What you can type', 'क्या-क्या लिख सकते हैं')}</summary>
            <ul className="plain-list">
              <li>
                <code>+ − × ÷ ^ %</code>, {L('brackets, and', 'कोष्ठक, और')} <code>mod</code>
              </li>
              <li>
                <code>10% of 200</code> {L('is 20, and', '20 है, और')} <code>10% off 200</code> {L('is 180', '180 है')}
              </li>
              <li>
                <code>200 + 10%</code> {L('is 220, like a shop calculator', '220 है, जैसे दुकान के कैलकुलेटर में')}
              </li>
              <li>
                <code>12,34,567</code> {L('or', 'या')} <code>1,234,567</code>
                {L(', with or without commas', ', अल्पविराम के साथ या बिना')}
              </li>
              <li>
                <code>sin cos tan</code> {L('and', 'और')} <code>asin acos atan</code>{' '}
                {L('(degrees or radians)', '(डिग्री या रेडियन)')}
              </li>
              <li>
                <code>sqrt cbrt root(x, n) ln log log(x, base) exp |x|</code>
              </li>
              <li>
                <code>5!</code>, <code>nCr(5, 2)</code>, <code>gcd</code>, <code>lcm</code>, <code>round(x, 2)</code>
              </li>
              <li>
                <code>π e φ</code> {L('and', 'और')} <code>ans</code>{' '}
                {L(
                  'for the previous answer. A typed 2e+3 is 2000; the e key is 2.718…',
                  'पिछले जवाब के लिए। लिखा हुआ 2e+3 यानी 2000; e बटन यानी 2.718…',
                )}
              </li>
            </ul>
          </details>
        </aside>
      </div>
    </ToolLayout>
  )
}

function HistoryResult({ entry }: { entry: Entry }) {
  const { text, rounded } = showOutcome(outcomeOf(entry), { group: true })
  return (
    <span className="calc-history-result">
      {rounded ? '≈' : '='} {text}
    </span>
  )
}
