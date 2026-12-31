import { useCallback, useEffect, useRef, useState } from 'react'
import { Pause, Play, Undo2 } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { showClock } from '../../lib/captions'
import { addTapped, closeLine, linesToTime } from '../../lib/tapAlong'
import { usePlayerValue, type Player } from '../../lib/usePlayer'
import type { Translate } from '../audio/messages'
import { newRowId, type CueHistory } from './useCueHistory'

type Props = {
  history: CueHistory
  player: Player
  waiting: string[]
  setWaiting: (lines: string[]) => void
  L: Translate
}

const isPlaying = (player: Player) => player.playing
const tenths = (player: Player) => Math.floor(player.now() * 10) / 10

/** Times lines while the video plays: one press for each line. */
export function TapPanel({ history, player, waiting, setWaiting, L }: Props) {
  const [way, setWay] = useState<'tap' | 'hold'>('tap')
  const [speed, setSpeed] = useState('1')
  const [open, setOpen] = useState<{ start: number; text: string } | null>(null)
  const [made, setMade] = useState<number[]>([])
  const playing = usePlayerValue(player, isPlaying)
  const time = usePlayerValue(player, tenths)
  const { rows, change } = history

  // Read by the key handlers, which outlive a single drawing of this panel.
  const live = useRef({ open, waiting, way })
  live.current = { open, waiting, way }

  const finish = useCallback(() => {
    const line = live.current.open
    if (!line) return
    const id = newRowId()
    const cue = { ...closeLine(line.start, player.now(), line.text), id }
    change((list) => addTapped(list, cue))
    setMade((ids) => [...ids, id])
    live.current.open = null
    setOpen(null)
  }, [change, player])

  const press = useCallback(() => {
    if (!player.playing) {
      player.play()
      // The first press only starts the video, so nobody loses a line to the wait.
      return
    }
    finish()
    const [text = '', ...rest] = live.current.waiting
    const next = { start: player.now(), text }
    live.current.open = next
    live.current.waiting = rest
    setOpen(next)
    setWaiting(rest)
  }, [finish, player, setWaiting])

  const release = useCallback(() => {
    if (live.current.way === 'hold') finish()
  }, [finish])

  useEffect(() => {
    let held = false
    const own = (event: KeyboardEvent) => {
      if (event.key !== ' ' && event.key !== 'Enter') return false
      const target = event.target as HTMLElement | null
      return !target?.closest(
        'input, textarea, select, button:not(.cap-tap), a, video, audio, summary, [role="dialog"]',
      )
    }
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || !own(event)) return
      event.preventDefault()
      if (event.repeat || held) return
      held = true
      press()
    }
    const up = (event: KeyboardEvent) => {
      if (!held || (event.key !== ' ' && event.key !== 'Enter')) return
      held = false
      event.preventDefault()
      release()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [press, release])

  // Leaving with a line still open keeps it.
  useEffect(() => () => finish(), [finish])

  const back = () => {
    if (open) {
      setOpen(null)
      if (open.text) setWaiting([open.text, ...waiting])
      player.seek(open.start - 1)
      return
    }
    const last = rows.find((row) => row.id === made[made.length - 1])
    setMade((ids) => ids.slice(0, -1))
    if (!last) return
    change((list) => list.filter((row) => row.id !== last.id))
    if (last.text) setWaiting([last.text, ...waiting])
    player.seek(last.start - 1)
  }

  const next = waiting[0]

  return (
    <section className="panel cap-panel" aria-label={L('Tap along', 'सुनकर टैप करें')}>
      <p className="hint">
        {L(
          'Write or paste the words, one subtitle on each row. Then play, and press the big button as each line begins. With no words, you get empty lines to fill in later.',
          'शब्द लिखें या चिपकाएँ, हर पंक्ति में एक सबटाइटल। फिर चलाएँ और हर लाइन शुरू होते ही बड़ा बटन दबाएँ। शब्द न हों तो खाली लाइनें बनेंगी, जिन्हें बाद में भरें।',
        )}
      </p>
      <label className="field">
        <span>
          {L(
            `Lines still to time${waiting.length ? ` (${waiting.length})` : ''}`,
            `जिन लाइनों का समय बाकी है${waiting.length ? ` (${waiting.length})` : ''}`,
          )}
        </span>
        <WaitingBox waiting={waiting} setWaiting={setWaiting} L={L} />
      </label>
      <div className="cap-tap-options">
        <Segmented
          label={L('How to press', 'कैसे दबाएँ')}
          value={way}
          onChange={setWay}
          options={[
            { value: 'tap', label: L('Tap at each line', 'हर लाइन पर टैप') },
            { value: 'hold', label: L('Hold while spoken', 'बोलते समय दबाए रखें') },
          ]}
        />
        <Segmented
          label={L('Speed', 'गति')}
          value={speed}
          onChange={(value) => {
            setSpeed(value)
            player.setRate(Number(value))
          }}
          options={[
            { value: '0.5', label: '0.5×' },
            { value: '0.75', label: '0.75×' },
            { value: '1', label: '1×' },
          ]}
        />
      </div>
      <button
        type="button"
        className="cap-tap"
        data-open={Boolean(open)}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.currentTarget.setPointerCapture(event.pointerId)
          press()
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onContextMenu={(event) => event.preventDefault()}
        // A screen reader sends only a click, with no pointer or key before it.
        onClick={(event) => {
          if (event.detail === 0) press()
        }}
      >
        <span className="cap-tap-now">
          {!playing
            ? L('Press to play', 'चलाने के लिए दबाएँ')
            : open
              ? open.text || L('Line is open', 'लाइन चल रही है')
              : way === 'hold'
                ? L('Hold while it is said', 'बोले जाने तक दबाए रखें')
                : L('Press when it starts', 'शुरू होते ही दबाएँ')}
        </span>
        <span className="cap-tap-next">
          {next ? L(`Next: ${next}`, `अगली: ${next}`) : L('Next: an empty line', 'अगली: खाली लाइन')}
        </span>
        <span className="cap-tap-key">{L('Space or Enter works too', 'Space या Enter भी चलेगा')}</span>
      </button>
      <div className="row cap-actions">
        <button type="button" className="btn" onClick={() => player.toggle()}>
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {playing ? L('Pause', 'रोकें') : L('Play', 'चलाएँ')}
        </button>
        <button type="button" className="btn" disabled={!open} onClick={finish}>
          {L('End this line', 'यह लाइन खत्म')}
        </button>
        <button type="button" className="btn" disabled={!open && !made.length} onClick={back}>
          <Undo2 size={16} aria-hidden="true" />
          {L('Redo the last line', 'पिछली लाइन दोबारा')}
        </button>
        <span className="cap-now">{showClock(time, 1)}</span>
      </div>
      <p className="visually-hidden" role="status">
        {made.length ? L(`${made.length} lines timed`, `${made.length} लाइनों का समय हो गया`) : ''}
      </p>
    </section>
  )
}

/** Keeps the text as typed, blank rows and all, and hands on the lines in it. */
function WaitingBox({ waiting, setWaiting, L }: Pick<Props, 'waiting' | 'setWaiting' | 'L'>) {
  const [draft, setDraft] = useState<string | null>(null)
  return (
    <textarea
      rows={5}
      value={draft ?? waiting.join('\n')}
      placeholder={L('First line\nSecond line', 'पहली लाइन\nदूसरी लाइन')}
      onChange={(e) => {
        setDraft(e.target.value)
        setWaiting(linesToTime(e.target.value))
      }}
      onBlur={() => setDraft(null)}
    />
  )
}
