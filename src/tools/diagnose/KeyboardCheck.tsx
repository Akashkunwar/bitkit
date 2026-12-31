import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Segmented } from '../../components/Segmented'
import { getPref, setPref } from '../../lib/db'
import {
  detectKeyboard,
  detectOs,
  EMPTY_KEYS,
  formatKeyName,
  isKeyboardChoice,
  KEYBOARD_OPTIONS,
  keyboardBoard,
  OS_OPTIONS,
  reduceKeys,
  releaseHeld,
  seenOnBoard,
  type KeyCap,
  type KeyboardChoice,
  type KeyboardKind,
  type KeySets,
  type OsKind,
} from '../../lib/diagnose'
import { countableKeys, EMPTY_LOG, pressDown, pressUp, type PressLog } from '../../lib/inputTest'
import { ComboCheck } from './ComboCheck'
import type { Words } from './words'

const PREF = 'diagnose-keyboard'

const KEYBOARD_HI: Record<KeyboardKind, string> = { us: 'US', uk: 'UK', fr: 'फ़्रेंच', de: 'जर्मन' }

type LastKey = { key: string; code: string; repeat: boolean }

const onMac = () => detectOs(typeof navigator === 'undefined' ? '' : navigator.platform) === 'mac'

function detectedChoice(): KeyboardChoice {
  return {
    os: detectOs(typeof navigator === 'undefined' ? '' : navigator.platform),
    keyboard: detectKeyboard(typeof navigator === 'undefined' ? '' : navigator.language),
  }
}

type RowsProps = { rows: KeyCap[][]; held: string[]; seen: string[]; doubled: string[] }

function KeyRows({ rows, held, seen, doubled }: RowsProps) {
  const down = new Set(held)
  const hit = new Set(seen)
  return (
    <div className="diag-rows">
      {rows.map((row, rowIndex) => (
        <div className="diag-row" key={rowIndex}>
          {row.map((key, keyIndex) =>
            key.code ? (
              <span
                key={key.code}
                className="diag-key"
                data-held={down.has(key.code) ? '' : undefined}
                data-seen={hit.has(key.code) ? '' : undefined}
                data-double={doubled.includes(key.code) ? '' : undefined}
                style={{ flexGrow: key.grow ?? 1 }}
              >
                {key.label}
              </span>
            ) : (
              <span key={`gap-${rowIndex}-${keyIndex}`} className="diag-gap" style={{ flexGrow: key.grow ?? 0.4 }} />
            ),
          )}
        </div>
      ))}
    </div>
  )
}

export function KeyboardCheck({ L }: { L: Words }) {
  const [choice, setChoice] = useState<KeyboardChoice>(detectedChoice)
  const [keys, setKeys] = useState<KeySets>(EMPTY_KEYS)
  const [most, setMost] = useState<string[]>([])
  const [logs, setLogs] = useState<Record<string, PressLog>>({})
  const [last, setLast] = useState<LastKey | null>(null)
  const [listening, setListening] = useState(false)
  const [round, setRound] = useState(0)
  const touched = useRef(false)
  const live = useRef<KeySets>(EMPTY_KEYS)
  const boardRef = useRef<HTMLDivElement>(null)
  const board = useMemo(() => keyboardBoard(choice.os, choice.keyboard), [choice])
  const labels = useMemo(
    () =>
      new Map(
        [...board.letters, ...board.nav, ...board.numpad]
          .flat()
          .filter((key) => key.code)
          .map((key) => [key.code, key.label]),
      ),
    [board],
  )
  const responded = seenOnBoard(keys.seen, board.codes)
  const doubled = Object.keys(logs).filter((code) => logs[code].doubles > 0)
  // Without Caps Lock, which on a Mac stays down while its light is on and would block the next set.
  const together = useMemo(() => countableKeys(keys.held, onMac()), [keys.held])

  const apply = (next: KeySets) => {
    live.current = next
    setKeys(next)
  }

  useEffect(() => {
    void getPref<unknown>(PREF, null).then((saved) => {
      if (!touched.current && isKeyboardChoice(saved)) setChoice(saved)
    })
  }, [])

  useEffect(() => {
    const onBlur = () => apply(releaseHeld(live.current))
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
  }, [])

  const choose = (next: KeyboardChoice) => {
    touched.current = true
    setChoice(next)
    void setPref(PREF, next)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const { code, repeat, timeStamp } = event
    setLast({ key: event.key, code, repeat })
    if (code && !repeat) {
      setLogs((all) => ({ ...all, [code]: pressDown(all[code] ?? EMPTY_LOG, timeStamp) }))
      apply(reduceKeys(live.current, code, 'down'))
      const down = countableKeys(live.current.held, onMac())
      setMost((now) => (down.length > now.length ? down : now))
    }
    // Shift+Escape is the way out, because Tab itself has to be testable.
    if (code === 'Escape' && event.shiftKey) event.currentTarget.blur()
  }

  const onKeyUp = (event: KeyboardEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.stopPropagation()
    const { code, timeStamp } = event
    // Windows reports Print Screen only when it is let go.
    const before = code === 'PrintScreen' ? reduceKeys(live.current, code, 'down') : live.current
    let next = reduceKeys(before, code, 'up')
    // A Mac sends no release for keys let go while Command was down.
    if (code.startsWith('Meta') && onMac()) next = releaseHeld(next)
    // With both Shift keys down, Windows reports only one of the two releases.
    if (code.startsWith('Shift') && !event.shiftKey) {
      next = reduceKeys(reduceKeys(next, 'ShiftLeft', 'up'), 'ShiftRight', 'up')
    }
    apply(next)
    setLogs((all) => (all[code] ? { ...all, [code]: pressUp(all[code], timeStamp) } : all))
  }

  const reset = () => {
    apply(EMPTY_KEYS)
    setMost([])
    setLogs({})
    setLast(null)
    setRound((now) => now + 1)
  }

  const name = (code: string) => labels.get(code) ?? code
  const gap = last && !last.repeat ? logs[last.code]?.gap : null
  const rows = { held: keys.held, seen: keys.seen, doubled }

  return (
    <section className="panel" aria-labelledby="diag-keys-title">
      <div className="diag-head">
        <h2 id="diag-keys-title">{L('Keyboard', 'कीबोर्ड')}</h2>
        <button type="button" className="btn" onClick={reset}>
          {L('Reset', 'रीसेट करें')}
        </button>
      </div>
      <div className="diag-picks">
        <Segmented
          label={L('Operating system', 'ऑपरेटिंग सिस्टम')}
          value={choice.os}
          options={OS_OPTIONS}
          onChange={(os: OsKind) => choose({ ...choice, os })}
        />
        <Segmented
          label={L('Keyboard', 'कीबोर्ड')}
          value={choice.keyboard}
          options={KEYBOARD_OPTIONS.map((item) => ({ ...item, label: L(item.label, KEYBOARD_HI[item.value]) }))}
          onChange={(keyboard: KeyboardKind) => choose({ ...choice, keyboard })}
        />
      </div>
      <p className="diag-stats">
        <span>
          <strong>{responded}</strong>{' '}
          {L(`of ${board.codes.length} keys responded`, `चाबियाँ चलीं, कुल ${board.codes.length}`)}
        </span>
        <span title={most.map(name).join(' + ') || undefined}>
          <strong>{most.length}</strong> {L('at once, at most', 'एक साथ, सबसे ज़्यादा')}
        </span>
        <span>
          <strong>{doubled.length}</strong> {L('fired twice', 'दो बार चलीं')}
        </span>
      </p>
      <p className="hint">
        {L(
          'Click the keyboard below, then press every key once. A key that stays filled after you let go is sticking. Brightness, volume and many Fn keys never reach a web page. On a phone, this needs a connected keyboard.',
          'नीचे के कीबोर्ड पर क्लिक करें, फिर हर चाबी एक बार दबाएँ। छोड़ने के बाद भी भरी रहे तो चाबी अटक रही है। चमक, आवाज़ और कई Fn चाबियाँ वेब पेज तक नहीं पहुँचतीं। फ़ोन पर इसके लिए जुड़ा हुआ कीबोर्ड चाहिए।',
        )}
      </p>
      <div
        ref={boardRef}
        className="diag-board"
        tabIndex={0}
        role="group"
        aria-label={L(
          'Keyboard tester. Click here, then press keys. Shift+Escape releases it.',
          'कीबोर्ड जाँच। यहाँ क्लिक करें, फिर चाबियाँ दबाएँ। Shift+Escape से बाहर निकलें।',
        )}
        data-listening={listening ? '' : undefined}
        onPointerDown={(event) => event.currentTarget.focus()}
        onFocus={() => setListening(true)}
        onBlur={() => {
          setListening(false)
          apply(releaseHeld(live.current))
        }}
        onKeyDown={onKeyDown}
        onKeyUp={onKeyUp}
      >
        <p className="diag-prompt">
          {listening
            ? L('Listening. Shift+Escape stops.', 'सुन रहे हैं। Shift+Escape से रुकेगा।')
            : L('Click here to start.', 'शुरू करने के लिए यहाँ क्लिक करें।')}
        </p>
        <div className="diag-layout">
          <div className="diag-main">
            <p className="diag-kicker">{L('Letters', 'अक्षर')}</p>
            <KeyRows rows={board.letters} {...rows} />
          </div>
          <div className="diag-side">
            <div>
              <p className="diag-kicker">{L('Navigation', 'नेविगेशन')}</p>
              <KeyRows rows={board.nav} {...rows} />
            </div>
            <div>
              <p className="diag-kicker">{L('Number pad', 'नंबर पैड')}</p>
              <KeyRows rows={board.numpad} {...rows} />
            </div>
          </div>
        </div>
      </div>
      <p className="diag-legend" aria-hidden="true">
        <span className="diag-key" data-seen="">
          {L('Works', 'ठीक')}
        </span>
        <span className="diag-key" data-held="">
          {L('Held', 'दबी')}
        </span>
        <span className="diag-key" data-double="">
          {L('Fired twice', 'दो बार')}
        </span>
      </p>
      <p className="diag-readout">
        {last
          ? [
              L('Last:', 'पिछली:') + ` ${formatKeyName(last.key)}`,
              last.code || L('no code', 'कोड नहीं'),
              last.repeat ? L('repeating', 'दोहरा रही है') : null,
              gap == null
                ? null
                : L(`${Math.round(gap)} ms since its last press`, `पिछली बार से ${Math.round(gap)} ms`),
            ]
              .filter(Boolean)
              .join(' · ')
          : L('No key yet.', 'अभी कोई चाबी नहीं।')}
      </p>
      <div role="status">
        {doubled.length ? (
          <p className="diag-warn">
            <strong>{L('One press counted twice:', 'एक बार दबाने पर दो बार गिनी गई:')}</strong>{' '}
            {doubled
              .map((code) => {
                const log = logs[code]
                const ms = Math.round(log.worst ?? 0)
                return L(
                  `${name(code)} (${log.doubles} of ${log.presses} presses, back after ${ms} ms)`,
                  `${name(code)} (${log.presses} में से ${log.doubles} बार, ${ms} ms बाद)`,
                )
              })
              .join(', ')}
            .{' '}
            {L(
              'No finger is that fast. Clean under the key, or have its switch replaced.',
              'कोई उँगली इतनी तेज़ नहीं होती। चाबी के नीचे सफ़ाई करें या उसका स्विच बदलवाएँ।',
            )}
          </p>
        ) : null}
      </div>
      <ComboCheck
        key={round}
        held={together}
        labels={labels}
        onPick={() => boardRef.current?.focus({ preventScroll: true })}
        L={L}
      />
      <p className="hint">
        {most.length > 1 ? `${L('Most so far:', 'अब तक सबसे ज़्यादा:')} ${most.map(name).join(' + ')}. ` : ''}
        {L(
          'To find the limit, hold as many keys as you can. Basic keyboards stop at 2 or 3, many stop at 6, and gaming ones often have no limit.',
          'सीमा जानने के लिए जितनी हो सके उतनी चाबियाँ साथ दबाएँ। साधारण कीबोर्ड 2 या 3 पर रुक जाते हैं, कई 6 पर, और गेमिंग वालों में अक्सर सीमा नहीं होती।',
        )}
      </p>
    </section>
  )
}
