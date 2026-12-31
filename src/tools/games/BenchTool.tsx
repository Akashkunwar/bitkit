import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Segmented } from '../../components/Segmented'
import {
  AIM_ROUNDS,
  aimPoint,
  benchLine,
  CHIMP_GRID,
  CHIMP_STRIKES,
  clickChimp,
  dealChimp,
  digitsFor,
  freshSequence,
  freshVerbal,
  freshVisual,
  holdForDigits,
  judgeVerbal,
  pickVisual,
  pressSequence,
  revealVisual,
  typingScore,
  type Chimp,
  type Sequence,
  type Verbal,
  type Visual,
} from '../../lib/games/bench'
import { mulberry32 } from '../../lib/games/random'
import { askFirst, buzz, GameShell, sfx, useKeys, usePrompt, useSetting, type HudItem, type Phase } from './engine'
import { useI18n } from '../../lib/i18n'
import type { BestMode } from './engine/store'
import { tone } from './partyAudio'

type Mode = 'reaction' | 'sequence' | 'aim' | 'number' | 'verbal' | 'chimp' | 'visual' | 'typing'

const MODES: { value: Mode; label: [en: string, hi: string] }[] = [
  { value: 'reaction', label: ['Reaction', 'फुर्ती'] },
  { value: 'sequence', label: ['Sequence', 'क्रम'] },
  { value: 'aim', label: ['Aim', 'निशाना'] },
  { value: 'number', label: ['Numbers', 'संख्या'] },
  { value: 'verbal', label: ['Words', 'शब्द'] },
  { value: 'chimp', label: ['Chimp', 'संख्या क्रम'] },
  { value: 'visual', label: ['Squares', 'खाने'] },
  { value: 'typing', label: ['Typing', 'टाइपिंग'] },
]

const NOTES = [262, 294, 330, 392, 440, 523, 587, 659, 784]
const seed = () => (Date.now() % 1_000_000_000) + 1

type DrillProps = { picker: ReactNode }

/** Picks the text for the language on show. */
function useL() {
  const { language } = useI18n()
  return (en: string, hi: string) => (language === 'hi' ? hi : en)
}

/** A click from the keyboard, a controller or a screen reader. Fingers and mice were answered on the way down. */
const fromKeys = (event: { detail: number }) => event.detail === 0

export default function BenchTool() {
  const [mode, setMode] = useSetting<Mode>('bench', 'drill', 'reaction')
  const L = useL()
  const picker = (
    <Segmented
      label={L('Test', 'टेस्ट')}
      value={mode}
      options={MODES.map(({ value, label }) => ({ value, label: L(...label) }))}
      onChange={(next) => askFirst(() => setMode(next), { lost: next !== mode })}
    />
  )
  const props = { picker }
  if (mode === 'sequence') return <SequenceDrill key={mode} {...props} />
  if (mode === 'aim') return <Aim key={mode} {...props} />
  if (mode === 'number') return <Numbers key={mode} {...props} />
  if (mode === 'verbal') return <Words key={mode} {...props} />
  if (mode === 'chimp') return <ChimpDrill key={mode} {...props} />
  if (mode === 'visual') return <Squares key={mode} {...props} />
  if (mode === 'typing') return <TypingLine key={mode} {...props} />
  return <Reaction key="reaction" {...props} />
}

function Frame(
  props: DrillProps & {
    id: Mode
    phase: Phase
    score?: number
    bestMode?: BestMode
    unit?: string
    /** Tries are done that another drill would throw away, in a drill that shows no score until its end. */
    begun?: boolean
    hud?: HudItem[]
    onStart: () => void
    /**
     * Stops the clock when the phone is locked or the tab is left. The try under
     * way is thrown out: seeing the board for longer, or coming back late, would
     * spoil the result.
     */
    onPause: () => void
    /** Deals the same step again. */
    onResume: () => void
    /** What the paused screen says, for a drill where nothing is thrown out. */
    pauseNote?: string
    intro: ReactNode
    help?: Array<[string, string]>
    overTitle?: string
    wonTitle?: string
    message?: ReactNode
    children: ReactNode
  },
) {
  const unit = props.unit
  const L = useL()
  return (
    <GameShell
      id={`bench.${props.id}`}
      title="Skill Tests"
      lede="Eight quick drills for reaction, memory, aim, and typing. Each keeps its own best on this device."
      phase={props.phase}
      score={props.score}
      bestMode={props.bestMode ?? 'high'}
      begun={props.begun}
      formatScore={unit ? (value) => `${value} ${unit}` : undefined}
      hud={props.hud}
      onStart={props.onStart}
      onRestart={props.onStart}
      onPause={props.onPause}
      onResume={props.onResume}
      pauseNote={
        props.pauseNote ??
        L(
          'This try does not count. You get a new one when you resume.',
          'यह कोशिश नहीं गिनी जाएगी। जारी रखने पर नई मिलेगी।',
        )
      }
      intro={props.intro}
      help={props.help}
      overTitle={props.overTitle}
      wonTitle={props.wonTitle}
      message={props.message}
      toolbar={props.picker}
      maxWidth={560}
    >
      {props.children}
    </GameShell>
  )
}

/* ---------- Reaction ---------- */

const REACTION_TRIES = 5

function Reaction(props: DrillProps) {
  const L = useL()
  const say = usePrompt()
  const [phase, setPhase] = useState<Phase>('ready')
  const [state, setState] = useState<'wait' | 'go' | 'early' | 'shown'>('wait')
  const [times, setTimes] = useState<number[]>([])
  const started = useRef(0)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const arm = () => {
    window.clearTimeout(timer.current)
    setState('wait')
    timer.current = window.setTimeout(
      () => {
        started.current = performance.now()
        setState('go')
      },
      1200 + Math.random() * 2800,
    )
  }

  const start = () => {
    setTimes([])
    setPhase('playing')
    arm()
  }

  const pause = () => {
    window.clearTimeout(timer.current)
    setPhase('paused')
  }
  const resume = () => {
    setPhase('playing')
    arm()
  }

  const tap = () => {
    if (phase !== 'playing') return
    if (state === 'wait') {
      window.clearTimeout(timer.current)
      setState('early')
      sfx('error')
      buzz(80)
      return
    }
    if (state === 'go') {
      const ms = Math.round(performance.now() - started.current)
      const next = times.concat(ms)
      setTimes(next)
      sfx('coin')
      if (next.length >= REACTION_TRIES) {
        setPhase('won')
        return
      }
      setState('shown')
      return
    }
    arm()
  }

  useKeys((key, event) => {
    if (key !== ' ' && key !== 'Enter') return false
    if (!event.repeat) tap()
    return true
  }, phase === 'playing')

  const average = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0
  const last = times[times.length - 1]
  return (
    <Frame
      {...props}
      id="reaction"
      phase={phase}
      begun={times.length > 0}
      score={phase === 'won' ? average : undefined}
      bestMode="low"
      unit="ms"
      hud={[
        { label: 'Try', value: `${Math.min(times.length + 1, REACTION_TRIES)}/${REACTION_TRIES}`, tone: 'accent' },
        { label: 'Average', value: times.length ? `${average} ms` : '—' },
      ]}
      onStart={start}
      onPause={pause}
      onResume={resume}
      pauseNote={
        state === 'wait' || state === 'go'
          ? undefined
          : L(
              'Your tries so far are kept. The next one starts when you resume.',
              'अब तक की कोशिशें गिनी रहेंगी। जारी रखने पर अगली शुरू होगी।',
            )
      }
      intro={
        <p>
          {say(
            [
              'When the red box turns green, tap as fast as you can. Five tries, averaged.',
              'लाल डिब्बा हरा होते ही जितनी जल्दी हो सके टैप करें। पाँच बार, फिर औसत।',
            ],
            [
              'When the red box turns green, click as fast as you can. Five tries, averaged.',
              'लाल डिब्बा हरा होते ही जितनी जल्दी हो सके क्लिक करें। पाँच बार, फिर औसत।',
            ],
          )}
        </p>
      }
      help={[['Space', L('tap (or click)', 'दबाएँ (या क्लिक करें)')]]}
      wonTitle={`${average} ms`}
      message={
        <p>
          {L(
            `${times.join(' · ')} ms. Most people average about 250–300 ms.`,
            `${times.join(' · ')} ms। ज़्यादातर लोगों का औसत 250–300 ms होता है।`,
          )}
        </p>
      }
    >
      <button
        type="button"
        className="bench-react"
        data-state={phase === 'playing' ? state : 'idle'}
        onPointerDown={(event) => {
          event.preventDefault()
          tap()
        }}
        onClick={(event) => fromKeys(event) && tap()}
        aria-label={L('Reaction pad', 'फुर्ती का पैड')}
      >
        {phase !== 'playing' ? (
          <span className="bench-big">{L('Ready', 'तैयार')}</span>
        ) : state === 'wait' ? (
          <>
            <span className="bench-big">{L('Wait for green', 'हरे का इंतज़ार करें')}</span>
            <span>{say(['Don’t tap yet', 'अभी टैप न करें'], ['Don’t click yet', 'अभी क्लिक न करें'])}</span>
          </>
        ) : state === 'go' ? (
          <span className="bench-big">{say(['Tap!', 'टैप करें!'], ['Click!', 'क्लिक करें!'])}</span>
        ) : state === 'early' ? (
          <>
            <span className="bench-big">{L('Too soon', 'बहुत जल्दी')}</span>
            <span>
              {say(
                ['Tap to try again', 'फिर कोशिश के लिए टैप करें'],
                ['Click to try again', 'फिर कोशिश के लिए क्लिक करें'],
              )}
            </span>
          </>
        ) : (
          <>
            <span className="bench-big">{last} ms</span>
            <span>
              {say(
                ['Tap to keep going', 'आगे बढ़ने के लिए टैप करें'],
                ['Click to keep going', 'आगे बढ़ने के लिए क्लिक करें'],
              )}
            </span>
          </>
        )}
        {phase === 'playing' ? (
          <span className="bench-dots" aria-hidden="true">
            {Array.from({ length: REACTION_TRIES }, (_, index) => (
              <i key={index} data-on={index < times.length || undefined} />
            ))}
          </span>
        ) : null}
      </button>
    </Frame>
  )
}

/* ---------- Sequence ---------- */

function SequenceDrill(props: DrillProps) {
  const L = useL()
  const rand = useRef(mulberry32(seed()))
  const [phase, setPhase] = useState<Phase>('ready')
  const [game, setGame] = useState<Sequence>(() => freshSequence(rand.current))
  const [lit, setLit] = useState(-1)
  const [step, setStep] = useState<'show' | 'play'>('show')
  const [flash, setFlash] = useState<'good' | 'bad' | null>(null)
  const timers = useRef<number[]>([])
  const clear = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }
  useEffect(() => clear, [])

  const show = (state: Sequence, delay: number) => {
    clear()
    setStep('show')
    const gap = Math.max(380, 560 - state.order.length * 10)
    state.order.forEach((cell, index) => {
      timers.current.push(
        window.setTimeout(
          () => {
            setLit(cell)
            tone(NOTES[cell], 260)
          },
          delay + index * gap,
        ),
      )
      timers.current.push(window.setTimeout(() => setLit(-1), delay + index * gap + 300))
    })
    timers.current.push(window.setTimeout(() => setStep('play'), delay + state.order.length * gap))
  }

  const start = () => {
    rand.current = mulberry32(seed())
    const fresh = freshSequence(rand.current)
    setGame(fresh)
    setFlash(null)
    setPhase('playing')
    show(fresh, 600)
  }

  const pause = () => {
    // The run is lost already; the result is on its way.
    if (game.failed) return
    clear()
    setLit(-1)
    setFlash(null)
    setPhase('paused')
  }
  const resume = () => {
    // A new order of the same length: the old one could have been written down meanwhile.
    const again: Sequence = { order: game.order.map(() => Math.floor(rand.current() * 9)), pos: 0, failed: false }
    setGame(again)
    setPhase('playing')
    show(again, 600)
  }

  const press = (cell: number) => {
    if (phase !== 'playing' || step !== 'play') return
    const next = pressSequence(game, cell, rand.current)
    setGame(next)
    setLit(cell)
    timers.current.push(window.setTimeout(() => setLit((value) => (value === cell ? -1 : value)), 160))
    if (next.failed) {
      clear()
      setFlash('bad')
      sfx('lose')
      buzz(120)
      timers.current.push(window.setTimeout(() => setPhase('over'), 700))
      return
    }
    tone(NOTES[cell], 160)
    if (next.order.length > game.order.length) {
      setFlash('good')
      timers.current.push(window.setTimeout(() => setFlash(null), 400))
      show(next, 900)
    }
  }

  const level = game.order.length
  const score = level - 1
  return (
    <Frame
      {...props}
      id="sequence"
      phase={phase}
      score={score}
      hud={[{ label: 'Level', value: level, tone: 'accent' }]}
      onStart={start}
      onPause={pause}
      onResume={resume}
      pauseNote={L(
        'This order does not count. You get a new one of the same length when you resume.',
        'यह क्रम नहीं गिना जाएगा। जारी रखने पर उतना ही लंबा नया क्रम मिलेगा।',
      )}
      intro={
        <p>
          {L(
            'Squares flash in order. Repeat the order. Each level adds one more.',
            'खाने एक क्रम में चमकते हैं। वही क्रम दोहराएँ। हर लेवल में एक और जुड़ता है।',
          )}
        </p>
      }
      overTitle={L(`Level ${level}`, `लेवल ${level}`)}
      message={
        <p>
          {L(
            `You repeated ${score === 1 ? 'one sequence' : `${score} sequences`}. Most people reach 8–9.`,
            `आपने ${score} क्रम सही दोहराए। ज़्यादातर लोग 8–9 तक पहुँचते हैं।`,
          )}
        </p>
      }
    >
      <div className="bench-board" data-flash={flash ?? undefined}>
        <p className="bench-status">
          {phase !== 'playing' ? '\u00a0' : step === 'show' ? L('Watch', 'देखें') : L('Your turn', 'आपकी बारी')}
        </p>
        <div className="bench-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {Array.from({ length: 9 }, (_, index) => (
            <button
              key={index}
              type="button"
              className="bench-cell"
              data-lit={lit === index || undefined}
              disabled={phase !== 'playing' || step !== 'play'}
              aria-label={L(`Square ${index + 1}`, `खाना ${index + 1}`)}
              onPointerDown={(event) => {
                event.preventDefault()
                press(index)
              }}
              onClick={(event) => fromKeys(event) && press(index)}
            />
          ))}
        </div>
      </div>
    </Frame>
  )
}

/* ---------- Aim ---------- */

function Aim(props: DrillProps) {
  const L = useL()
  const rand = useRef(mulberry32(seed()))
  const [phase, setPhase] = useState<Phase>('ready')
  const [point, setPoint] = useState(() => aimPoint(rand.current))
  const [times, setTimes] = useState<number[]>([])
  const [misses, setMisses] = useState(0)
  const [pops, setPops] = useState<{ id: number; x: number; y: number }[]>([])
  const last = useRef(0)

  const start = () => {
    rand.current = mulberry32(seed())
    setPoint({ x: 50, y: 50 })
    setTimes([])
    setMisses(0)
    setPops([])
    last.current = 0
    setPhase('playing')
  }

  const pause = () => setPhase('paused')
  const resume = () => {
    // The clock starts again on the next target, so the time away is in no average.
    last.current = 0
    setPops([])
    setPoint({ x: 50, y: 50 })
    setPhase('playing')
  }

  const hit = () => {
    if (phase !== 'playing') return
    const now = performance.now()
    const first = last.current === 0
    const next = first ? times : times.concat(Math.round(now - last.current))
    last.current = now
    setTimes(next)
    setPops((list) => list.slice(-4).concat({ id: now, x: point.x, y: point.y }))
    sfx('hit', 1.2)
    if (next.length >= AIM_ROUNDS) {
      sfx('win')
      setPhase('won')
      return
    }
    setPoint(aimPoint(rand.current))
  }

  const average = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0
  const accuracy = Math.round((times.length / Math.max(1, times.length + misses)) * 100)
  return (
    <Frame
      {...props}
      id="aim"
      phase={phase}
      begun={times.length > 0}
      score={phase === 'won' ? average : undefined}
      bestMode="low"
      unit="ms"
      hud={[
        { label: L('Left', 'बचे'), value: AIM_ROUNDS - times.length, tone: 'accent' },
        { label: 'Average', value: times.length ? `${average} ms` : '—' },
      ]}
      onStart={start}
      onPause={pause}
      onResume={resume}
      pauseNote={
        times.length
          ? L(
              'The targets you hit so far are kept. The clock starts again on the next one.',
              'अब तक मारे गए निशाने गिने रहेंगे। घड़ी अगले निशाने से फिर चलेगी।',
            )
          : L('The clock starts on the first target.', 'घड़ी पहले निशाने से चलेगी।')
      }
      intro={
        <p>
          {L(
            `Hit ${AIM_ROUNDS} targets as fast as you can. The clock starts on the first one.`,
            `${AIM_ROUNDS} निशाने जितनी जल्दी हो सके मारें। घड़ी पहले निशाने से चलती है।`,
          )}
        </p>
      }
      wonTitle={`${average} ms`}
      message={
        <p>
          {L(
            `Average time per target, with ${accuracy}% accuracy. Most people land around 400–500 ms.`,
            `एक निशाने का औसत समय, ${accuracy}% सटीकता के साथ। ज़्यादातर लोगों को 400–500 ms लगते हैं।`,
          )}
        </p>
      }
    >
      <div
        className="bench-aim"
        onPointerDown={() => {
          if (phase !== 'playing' || last.current === 0) return
          setMisses((n) => n + 1)
          sfx('blip', 0.6)
        }}
      >
        {pops.map((pop) => (
          <span key={pop.id} className="bench-pop" style={{ left: `${pop.x}%`, top: `${pop.y}%` }} />
        ))}
        {phase === 'playing' ? (
          <button
            key={`${times.length}-${last.current === 0}`}
            type="button"
            className="bench-target"
            aria-label={last.current === 0 ? L('Starts the clock', 'घड़ी चालू करता है') : L('Target', 'निशाना')}
            style={{ left: `${point.x}%`, top: `${point.y}%` }}
            onPointerDown={(event) => {
              event.preventDefault()
              event.stopPropagation()
              hit()
            }}
            onClick={(event) => fromKeys(event) && hit()}
          />
        ) : null}
        {phase === 'playing' && last.current === 0 ? (
          <p className="bench-aim-hint">{L('Hit the target to start', 'शुरू करने के लिए निशाना मारें')}</p>
        ) : null}
      </div>
    </Frame>
  )
}

/* ---------- Number memory ---------- */

function Numbers(props: DrillProps) {
  const L = useL()
  const rand = useRef(mulberry32(seed()))
  const [phase, setPhase] = useState<Phase>('ready')
  const [level, setLevel] = useState(1)
  const [value, setValue] = useState('')
  const [step, setStep] = useState<'show' | 'type' | 'right'>('show')
  const [typed, setTyped] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const next = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (phase !== 'playing' || step !== 'show') return
    const id = window.setTimeout(() => setStep('type'), holdForDigits(level))
    return () => window.clearTimeout(id)
  }, [phase, step, level, value])

  useEffect(() => {
    if (phase !== 'playing') return
    if (step === 'type') input.current?.focus()
    if (step === 'right') next.current?.focus()
  }, [phase, step])

  const deal = (n: number) => {
    setLevel(n)
    setValue(digitsFor(n, rand.current))
    setTyped('')
    setStep('show')
  }

  const start = () => {
    rand.current = mulberry32(seed())
    setPhase('playing')
    deal(1)
  }

  const pause = () => setPhase('paused')
  const resume = () => {
    // A right answer keeps its place; a number seen or half typed is dealt again.
    if (step !== 'right') deal(level)
    setPhase('playing')
  }

  const submit = () => {
    if (step !== 'type' || !typed) return
    if (typed === value) {
      sfx('score')
      if (level >= 20) {
        setPhase('won')
        return
      }
      setStep('right')
      return
    }
    sfx('lose')
    setPhase('over')
  }

  const score = phase === 'over' ? level - 1 : level >= 20 && phase === 'won' ? 20 : level - 1
  return (
    <Frame
      {...props}
      id="number"
      phase={phase}
      score={score}
      unit={L('digits', 'अंक')}
      hud={[{ label: 'Digits', value: level, tone: 'accent' }]}
      onStart={start}
      onPause={pause}
      onResume={resume}
      pauseNote={
        step === 'right'
          ? L('Your place is kept.', 'आप जहाँ थे वहीं से आगे बढ़ेंगे।')
          : L(
              'This number does not count. You get a new one of the same length when you resume.',
              'यह संख्या नहीं गिनी जाएगी। जारी रखने पर उतनी ही लंबी नई संख्या मिलेगी।',
            )
      }
      intro={
        <p>
          {L(
            'Remember the number while it is on screen, then type it. Each round adds a digit.',
            'संख्या जब तक दिखे, उसे याद करें, फिर लिखें। हर राउंड में एक अंक बढ़ता है।',
          )}
        </p>
      }
      help={[['Enter', L('check and continue', 'जाँचें और आगे बढ़ें')]]}
      overTitle={L(`${level - 1} ${level - 1 === 1 ? 'digit' : 'digits'}`, `${level - 1} अंक`)}
      wonTitle={L('All 20 digits', 'पूरे 20 अंक')}
      message={
        phase === 'over' ? (
          <div className="bench-compare">
            <span>{L('Number', 'संख्या')}</span>
            <code>{value}</code>
            <span>{L('You typed', 'आपने लिखा')}</span>
            <code>
              {typed.split('').map((ch, index) => (
                <b key={index} data-bad={ch !== value[index] || undefined}>
                  {ch}
                </b>
              ))}
              {typed.length < value.length ? <b data-bad>{'_'.repeat(value.length - typed.length)}</b> : null}
            </code>
          </div>
        ) : null
      }
    >
      <div className="bench-board bench-center">
        {phase !== 'playing' ? (
          <p className="bench-number">…</p>
        ) : step === 'show' ? (
          <>
            <p className="bench-number" key={value}>
              {value}
            </p>
            <div className="bench-drain" style={{ animationDuration: `${holdForDigits(level)}ms` }} key={`d${value}`} />
          </>
        ) : step === 'type' ? (
          <form
            className="bench-answer"
            onSubmit={(event) => {
              event.preventDefault()
              submit()
            }}
          >
            <p className="bench-status">{L('What was the number?', 'संख्या क्या थी?')}</p>
            <input
              ref={input}
              className="text-input bench-input"
              inputMode="numeric"
              autoComplete="off"
              aria-label={L('Number', 'संख्या')}
              value={typed}
              onChange={(event) => setTyped(event.target.value.replace(/\D/g, '').slice(0, 24))}
            />
            <button type="submit" className="btn btn-primary" disabled={!typed}>
              {L('Check', 'जाँचें')}
            </button>
          </form>
        ) : (
          <div className="bench-answer">
            <p className="bench-status">{L('Right', 'सही')}</p>
            <p className="bench-number is-small">{value}</p>
            <button ref={next} type="button" className="btn btn-primary" onClick={() => deal(level + 1)}>
              {L(`Next: ${level + 1} digits`, `अगली: ${level + 1} अंक`)}
            </button>
          </div>
        )}
      </div>
    </Frame>
  )
}

/* ---------- Verbal memory ---------- */

function Words(props: DrillProps) {
  const L = useL()
  const rand = useRef(mulberry32(seed()))
  const [phase, setPhase] = useState<Phase>('ready')
  const [game, setGame] = useState<Verbal>(() => freshVerbal(rand.current))
  const [flash, setFlash] = useState<{ good: boolean; n: number } | null>(null)

  const start = () => {
    rand.current = mulberry32(seed())
    setGame(freshVerbal(rand.current))
    setFlash(null)
    setPhase('playing')
  }

  const pause = () => {
    if (!game.over) setPhase('paused')
  }
  const resume = () => setPhase('playing')

  const call = (claim: 'seen' | 'new') => {
    if (phase !== 'playing') return
    const next = judgeVerbal(game, claim, rand.current)
    const good = next.score > game.score
    setFlash({ good, n: (flash?.n ?? 0) + 1 })
    sfx(good ? 'select' : 'error')
    if (!good) buzz(80)
    setGame(next)
    if (next.over) window.setTimeout(() => setPhase('over'), 350)
  }

  useKeys((key) => {
    const k = key.toLowerCase()
    if (k === 's' || key === 'ArrowLeft') call('seen')
    else if (k === 'n' || key === 'ArrowRight') call('new')
    else return false
    return true
  }, phase === 'playing')

  return (
    <Frame
      {...props}
      id="verbal"
      phase={phase}
      score={game.score}
      unit={L('words', 'शब्द')}
      hud={[
        { label: 'Score', value: game.score, tone: 'accent' },
        { label: 'Lives', value: `${game.lives}/3`, tone: game.lives === 1 ? 'danger' : undefined },
      ]}
      onStart={start}
      onPause={pause}
      onResume={resume}
      pauseNote={L(
        'Your score and lives are kept, and the same word is waiting.',
        'आपका स्कोर और जानें बनी रहेंगी, और यही शब्द मिलेगा।',
      )}
      intro={
        <p>
          {L(
            'Words appear one at a time. Say whether you have seen each one in this test. Three mistakes end it.',
            'अंग्रेज़ी के शब्द एक-एक करके आते हैं। हर शब्द पर बताएँ कि वह इस टेस्ट में पहले आया था या नया है। तीन गलतियों पर टेस्ट खत्म।',
          )}
        </p>
      }
      help={[
        [L('S or ←', 'S या ←'), L('seen', 'पहले आया')],
        [L('N or →', 'N या →'), L('new', 'नया')],
      ]}
      overTitle={L(`${game.score} words`, `${game.score} शब्द`)}
      message={<p>{L('Most people score 40–60.', 'ज़्यादातर लोग 40–60 तक पहुँचते हैं।')}</p>}
    >
      <div
        className="bench-board bench-center"
        data-flash={flash ? (flash.good ? 'good' : 'bad') : undefined}
        key={flash?.n}
      >
        <p className="bench-word">{phase === 'ready' ? 'word' : game.current}</p>
        <div className="row bench-choices">
          <button
            type="button"
            className="btn btn-lg btn-primary"
            disabled={phase !== 'playing'}
            onClick={() => call('seen')}
          >
            {L('Seen', 'पहले आया')}
          </button>
          <button type="button" className="btn btn-lg" disabled={phase !== 'playing'} onClick={() => call('new')}>
            {L('New', 'नया')}
          </button>
        </div>
      </div>
    </Frame>
  )
}

/* ---------- Chimp test ---------- */

function ChimpDrill(props: DrillProps) {
  const L = useL()
  const say = usePrompt()
  const rand = useRef(mulberry32(seed()))
  const [phase, setPhase] = useState<Phase>('ready')
  const [game, setGame] = useState<Chimp>(() => dealChimp(4, 0, rand.current))
  const [flash, setFlash] = useState<{ bad: boolean; n: number } | null>(null)

  const start = () => {
    rand.current = mulberry32(seed())
    setGame(dealChimp(4, 0, rand.current))
    setFlash(null)
    setPhase('playing')
  }

  const pause = () => {
    if (!game.over) setPhase('paused')
  }
  const resume = () => {
    setGame(dealChimp(game.count, game.cleared, rand.current, game.strikes))
    setPhase('playing')
  }

  const click = (cell: number) => {
    if (phase !== 'playing') return
    const next = clickChimp(game, cell, rand.current)
    setGame(next)
    if (next.over) {
      sfx('lose')
      setFlash({ bad: true, n: (flash?.n ?? 0) + 1 })
      window.setTimeout(() => setPhase('over'), 600)
    } else if (next.done) {
      sfx('win')
      setPhase('won')
    } else if (next.strikes > game.strikes) {
      sfx('error')
      buzz(100)
      setFlash({ bad: true, n: (flash?.n ?? 0) + 1 })
    } else if (next.count > game.count) {
      sfx('level')
      setFlash({ bad: false, n: (flash?.n ?? 0) + 1 })
    } else sfx('blip', 0.8 + game.expect * 0.05)
  }

  const show = !game.hidden
  return (
    <Frame
      {...props}
      id="chimp"
      phase={phase}
      score={game.cleared}
      unit={L('numbers', 'संख्याएँ')}
      hud={[
        { label: 'Numbers', value: game.count, tone: 'accent' },
        { label: 'Strikes', value: `${game.strikes}/${CHIMP_STRIKES}`, tone: game.strikes ? 'danger' : undefined },
      ]}
      onStart={start}
      onPause={pause}
      onResume={resume}
      pauseNote={L(
        'This board does not count. You get a new one with as many numbers when you resume.',
        'यह बोर्ड नहीं गिना जाएगा। जारी रखने पर उतनी ही संख्याओं वाला नया बोर्ड मिलेगा।',
      )}
      intro={
        <p>
          {say(
            [
              'Tap the numbers in order from 1. After the first tap the rest are hidden. Three strikes end the test.',
              '1 से शुरू करके अंक क्रम से टैप करें। पहले टैप के बाद बाकी छिप जाते हैं। तीन गलतियों पर खेल खत्म।',
            ],
            [
              'Click the numbers in order from 1. After the first click the rest are hidden. Three strikes end the test.',
              '1 से शुरू करके अंक क्रम से क्लिक करें। पहले क्लिक के बाद बाकी छिप जाते हैं। तीन गलतियों पर खेल खत्म।',
            ],
          )}
        </p>
      }
      overTitle={L(`${game.cleared} numbers`, `${game.cleared} संख्याएँ`)}
      wonTitle={L('All 20 numbers', 'पूरी 20 संख्याएँ')}
      message={
        <p>
          {L(
            'A wrong square is a strike and the same count is dealt again.',
            'गलत खाना एक चूक है, और उतनी ही संख्याएँ फिर मिलती हैं।',
          )}
        </p>
      }
    >
      <div className="bench-board" data-flash={flash ? (flash.bad ? 'bad' : 'good') : undefined} key={flash?.n}>
        <p className="bench-status">
          {phase !== 'playing'
            ? '\u00a0'
            : game.strikes && !game.hidden
              ? L(`Strike ${game.strikes}. Try ${game.count} again`, `चूक ${game.strikes}। ${game.count} फिर से`)
              : say(
                  [`Tap 1 to ${game.count}`, `1 से ${game.count} तक टैप करें`],
                  [`Click 1 to ${game.count}`, `1 से ${game.count} तक क्लिक करें`],
                )}
        </p>
        <div className="bench-grid is-chimp" style={{ gridTemplateColumns: `repeat(${CHIMP_GRID}, 1fr)` }}>
          {Array.from({ length: CHIMP_GRID * CHIMP_GRID }, (_, cell) => {
            const number = game.spots.indexOf(cell) + 1
            const gone = number > 0 && number < game.expect
            if (!number || gone || phase === 'ready')
              return (
                <span
                  key={cell}
                  className="bench-slot"
                  data-wrong={phase === 'over' && game.wrong === cell ? true : undefined}
                  aria-hidden="true"
                />
              )
            const reveal = show || phase === 'over'
            return (
              <button
                key={cell}
                type="button"
                className="bench-chimp"
                data-hidden={!reveal || undefined}
                data-next={phase === 'over' && number === game.expect ? true : undefined}
                aria-label={reveal ? L(`Number ${number}`, `संख्या ${number}`) : L('Hidden number', 'छिपी संख्या')}
                disabled={phase !== 'playing'}
                onPointerDown={(event) => {
                  event.preventDefault()
                  click(cell)
                }}
                onClick={(event) => fromKeys(event) && click(cell)}
              >
                {reveal ? number : ''}
              </button>
            )
          })}
        </div>
      </div>
    </Frame>
  )
}

/* ---------- Visual memory ---------- */

function Squares(props: DrillProps) {
  const L = useL()
  const say = usePrompt()
  const rand = useRef(mulberry32(seed()))
  const [phase, setPhase] = useState<Phase>('ready')
  const [game, setGame] = useState<Visual>(() => freshVisual(1, rand.current))
  const [flash, setFlash] = useState<{ bad: boolean; n: number } | null>(null)

  useEffect(() => {
    if (phase !== 'playing' || game.phase !== 'show') return
    const id = window.setTimeout(() => setGame((current) => revealVisual(current)), 900 + game.tiles.length * 120)
    return () => window.clearTimeout(id)
  }, [phase, game])

  const start = () => {
    rand.current = mulberry32(seed())
    setGame(freshVisual(1, rand.current))
    setFlash(null)
    setPhase('playing')
  }

  const pause = () => {
    if (!game.over) setPhase('paused')
  }
  const resume = () => {
    setGame(freshVisual(game.level, rand.current, game.lives))
    setPhase('playing')
  }

  const click = (cell: number) => {
    if (phase !== 'playing') return
    const next = pickVisual(game, cell, rand.current)
    if (next === game) return
    setGame(next)
    if (next.over) {
      sfx('lose')
      window.setTimeout(() => setPhase('over'), 500)
    } else if (next.done) {
      sfx('win')
      setPhase('won')
    } else if (next.lives < game.lives) {
      sfx('hurt')
      buzz(140)
      setFlash({ bad: true, n: (flash?.n ?? 0) + 1 })
    } else if (next.level > game.level) {
      sfx('level')
      setFlash({ bad: false, n: (flash?.n ?? 0) + 1 })
    } else if (next.misses > game.misses) sfx('error')
    else tone(NOTES[Math.min(8, next.picked.length - 1)], 110)
  }

  const score = game.level - 1
  const left = game.tiles.length - game.picked.filter((cell) => game.tiles.includes(cell)).length
  return (
    <Frame
      {...props}
      id="visual"
      phase={phase}
      score={score}
      unit={L('levels', 'लेवल')}
      hud={[
        { label: 'Level', value: game.level, tone: 'accent' },
        { label: 'Lives', value: `${game.lives}/3`, tone: game.lives === 1 ? 'danger' : undefined },
      ]}
      onStart={start}
      onPause={pause}
      onResume={resume}
      pauseNote={L(
        'This board does not count. You get a new one on the same level when you resume.',
        'यह बोर्ड नहीं गिना जाएगा। जारी रखने पर इसी लेवल का नया बोर्ड मिलेगा।',
      )}
      intro={
        <p>
          {say(
            [
              'Some squares light up for a moment. Tap the same ones. Three wrong squares on a board cost a life.',
              'कुछ खाने पल भर के लिए चमकते हैं। वही खाने टैप करें। एक बोर्ड पर तीन गलत खाने होने पर एक जान जाती है।',
            ],
            [
              'Some squares light up for a moment. Click the same ones. Three wrong squares on a board cost a life.',
              'कुछ खाने पल भर के लिए चमकते हैं। वही खाने क्लिक करें। एक बोर्ड पर तीन गलत खाने होने पर एक जान जाती है।',
            ],
          )}
        </p>
      }
      overTitle={L(`Level ${game.level}`, `लेवल ${game.level}`)}
      message={
        <p>
          {L(
            `You cleared ${score === 1 ? 'one level' : `${score} levels`}. Most people reach level 8–10.`,
            `आपने ${score} लेवल पूरे किए। ज़्यादातर लोग लेवल 8–10 तक पहुँचते हैं।`,
          )}
        </p>
      }
    >
      <div className="bench-board" data-flash={flash ? (flash.bad ? 'bad' : 'good') : undefined} key={flash?.n}>
        <p className="bench-status">
          {phase !== 'playing'
            ? '\u00a0'
            : game.phase === 'show'
              ? L('Remember these', 'इन्हें याद रखें')
              : L(`${left} left · ${3 - game.misses} misses to spare`, `${left} बाकी · ${3 - game.misses} गलती की छूट`)}
        </p>
        <div className="bench-grid is-visual" style={{ gridTemplateColumns: `repeat(${game.size}, 1fr)` }}>
          {Array.from({ length: game.size * game.size }, (_, cell) => {
            const on = game.tiles.includes(cell)
            const picked = game.picked.includes(cell)
            const state =
              phase === 'playing' && game.phase === 'show' && on
                ? 'lit'
                : picked && on
                  ? 'right'
                  : picked
                    ? 'wrong'
                    : phase === 'over' && on
                      ? 'missed'
                      : undefined
            return (
              <button
                key={`${game.level}-${game.lives}-${cell}`}
                type="button"
                className="bench-cell"
                data-state={state}
                aria-label={L(`Square ${cell + 1}`, `खाना ${cell + 1}`)}
                disabled={phase !== 'playing' || game.phase === 'show' || picked}
                onPointerDown={(event) => {
                  event.preventDefault()
                  click(cell)
                }}
                onClick={(event) => fromKeys(event) && click(cell)}
              />
            )
          })}
        </div>
      </div>
    </Frame>
  )
}

/* ---------- Typing ---------- */

function TypingLine(props: DrillProps) {
  const L = useL()
  const rand = useRef(mulberry32(seed()))
  const [phase, setPhase] = useState<Phase>('ready')
  const [line, setLine] = useState(() => benchLine(rand.current, 14))
  const [typed, setTyped] = useState('')
  const [now, setNow] = useState(0)
  const started = useRef(0)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (phase !== 'playing') return
    input.current?.focus()
    const id = window.setInterval(() => setNow(performance.now()), 250)
    return () => window.clearInterval(id)
  }, [phase])

  const start = () => {
    rand.current = mulberry32(seed())
    setLine(benchLine(rand.current, 14))
    setTyped('')
    started.current = 0
    setPhase('playing')
  }

  const pause = () => setPhase('paused')

  const elapsed = started.current ? (phase === 'won' ? now : Math.max(now, performance.now())) - started.current : 0
  const live = started.current && typed.length > 2 ? typingScore(typed, line, elapsed) : null
  const final = phase === 'won' ? typingScore(typed, line, elapsed) : null

  return (
    <Frame
      {...props}
      id="typing"
      phase={phase}
      begun={typed.length > 0}
      score={final?.wpm}
      unit={L('wpm', 'शब्द/मिनट')}
      hud={[
        { label: 'WPM', value: live ? live.wpm : '—', tone: 'accent' },
        { label: 'Accuracy', value: live ? `${live.accuracy}%` : '—' },
      ]}
      onStart={start}
      onPause={pause}
      onResume={start}
      pauseNote={L(
        'This line does not count. You get a new one when you resume.',
        'यह पंक्ति नहीं गिनी जाएगी। जारी रखने पर नई मिलेगी।',
      )}
      intro={
        <p>
          {L(
            'Type the line as quickly and accurately as you can. The clock starts with your first key.',
            'अंग्रेज़ी की पंक्ति जल्दी और बिना गलती के लिखें। घड़ी पहले अक्षर से चलती है।',
          )}
        </p>
      }
      wonTitle={final ? L(`${final.wpm} wpm`, `${final.wpm} शब्द/मिनट`) : L('Done', 'पूरा हुआ')}
      message={
        final ? (
          <p>
            {L(
              `${final.accuracy}% accuracy in ${(elapsed / 1000).toFixed(1)} s. Most people type 40 wpm.`,
              `${(elapsed / 1000).toFixed(1)} सेकंड में, ${final.accuracy}% सटीकता के साथ। ज़्यादातर लोग एक मिनट में 40 शब्द लिखते हैं।`,
            )}
          </p>
        ) : null
      }
    >
      <div className="bench-board" onClick={() => input.current?.focus()}>
        <p className="bench-line" aria-hidden="true">
          {line.split('').map((char, index) => {
            const got = typed[index]
            const state = got == null ? (index === typed.length ? 'caret' : undefined) : got === char ? 'ok' : 'bad'
            return (
              <span key={index} data-state={state}>
                {char}
              </span>
            )
          })}
        </p>
        <input
          ref={input}
          className="text-input bench-input is-text"
          aria-label={L(`Type this line: ${line}`, `यह पंक्ति लिखें: ${line}`)}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          value={typed}
          disabled={phase !== 'playing'}
          placeholder={phase === 'playing' ? L('Start typing', 'लिखना शुरू करें') : ''}
          onChange={(event) => {
            const next = event.target.value
            if (next.length > line.length) return
            if (!started.current) started.current = performance.now()
            if (next.length > typed.length && next[next.length - 1] !== line[next.length - 1]) sfx('blip', 0.5)
            setTyped(next)
            if (next.length === line.length) {
              setNow(performance.now())
              sfx('win')
              setPhase('won')
            }
          }}
        />
      </div>
    </Frame>
  )
}
