import '../../gameStyles'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import {
  askFirst,
  buzz,
  GameShell,
  sfx,
  useInterval,
  useKeys,
  usePrompt,
  useSetting,
  type HudItem,
  type Phase,
} from '../games/engine'
import { isMuted } from '../games/engine/sound'
import type { BestMode } from '../games/engine/store'
import { useSavedMode } from '../../lib/useQueryMode'
import { tone } from '../games/partyAudio'

type Drill = 'reaction' | 'lights' | 'cps' | 'breath'

const DRILL_IDS: Drill[] = ['reaction', 'lights', 'cps', 'breath']

type DrillProps = { picker: ReactNode }

/** Picks the text for the language on show. */
function useL() {
  const { language } = useI18n()
  return (en: string, hi: string) => (language === 'hi' ? hi : en)
}

export default function PlayTool() {
  const [last, setLast] = useSetting<Drill>('play', 'drill', 'reaction')
  const [drill, setDrill] = useSavedMode(DRILL_IDS, 'reaction', last, setLast)
  const L = useL()
  const picker = (
    <Segmented
      label={L('Test', 'टेस्ट')}
      value={drill}
      options={[
        { value: 'reaction', label: L('Reaction', 'फुर्ती') },
        { value: 'lights', label: L('Lights', 'बत्तियाँ') },
        { value: 'cps', label: L('Clicks', 'क्लिक') },
        { value: 'breath', label: L('Breath', 'साँस') },
      ]}
      onChange={(next) => askFirst(() => setDrill(next), { lost: next !== drill })}
    />
  )
  if (drill === 'lights') return <Lights key={drill} picker={picker} />
  if (drill === 'cps') return <Clicks key={drill} picker={picker} />
  if (drill === 'breath') return <Breathing key={drill} picker={picker} />
  return <Reaction key="reaction" picker={picker} />
}

function Frame(props: {
  id: string
  picker: ReactNode
  settings?: ReactNode
  phase: Phase
  score?: number
  bestMode?: BestMode
  /** Tries are done that another test would throw away. */
  begun?: boolean
  /** Null for the breathing timer: a session is time spent, not a game played. */
  outcome?: null
  formatScore?: (value: number) => string
  hud?: HudItem[]
  onStart: () => void
  /**
   * Stops the clock when the phone is locked or the tab is left. In the timed
   * tests the try under way is thrown out: coming back late, or having had time
   * to get ready, would spoil the result.
   */
  onPause: () => void
  onResume: () => void
  /** What the paused screen says about the try that was under way. */
  pauseNote?: string
  intro: ReactNode
  help?: Array<[string, string]>
  overTitle?: string
  wonTitle?: string
  message?: ReactNode
  result?: 'overlay' | 'banner'
  children: ReactNode
}) {
  return (
    <GameShell
      id={`play.${props.id}`}
      title="Reflex tests"
      lede="Reaction time, a five-light start, clicks per second, and a paced breathing timer. Bests stay on this device."
      phase={props.phase}
      score={props.score}
      bestMode={props.bestMode ?? 'low'}
      outcome={props.outcome}
      begun={props.begun}
      formatScore={props.formatScore ?? ((value) => `${value} ms`)}
      hud={props.hud}
      onStart={props.onStart}
      onRestart={props.onStart}
      onPause={props.onPause}
      onResume={props.onResume}
      pauseNote={props.pauseNote}
      intro={props.intro}
      help={props.help}
      overTitle={props.overTitle}
      wonTitle={props.wonTitle}
      message={props.message}
      result={props.result}
      toolbar={
        <>
          {props.picker}
          {props.settings}
        </>
      }
      maxWidth={620}
    >
      {props.children}
    </GameShell>
  )
}

function verdict(ms: number): [en: string, hi: string] {
  if (ms < 100)
    return [
      'Under 100 ms is quicker than people can react, so that was partly a guess.',
      '100 ms से कम में कोई नहीं दबा सकता, यानी इसमें कुछ अंदाज़ा था।',
    ]
  if (ms < 180) return ['Exceptionally quick.', 'कमाल की फुर्ती।']
  if (ms < 230) return ['Faster than most people.', 'ज़्यादातर लोगों से तेज़।']
  if (ms < 290)
    return ['Right around the typical range of 230–290 ms.', 'आम तौर पर 230–290 ms आता है, आप ठीक वहीं हैं।']
  if (ms < 360)
    return [
      'A little slower than typical. Warm up and try again.',
      'आम से थोड़ा धीमा। थोड़ा अभ्यास करके फिर कोशिश करें।',
    ]
  return [
    'Slow this time. Tiredness and a busy screen both add delay.',
    'इस बार धीमा रहा। थकान और व्यस्त स्क्रीन, दोनों से देर होती है।',
  ]
}

/** The whole stage reacts to a press, by pointer or by Space and Enter. */
function usePress(press: () => void, enabled: boolean) {
  useKeys((key, event) => {
    if (key !== ' ' && key !== 'Enter') return false
    if (!event.repeat) press()
    return true
  }, enabled)
}

/* ---------- Reaction ---------- */

const TRIES = 5
type Cue = 'colour' | 'sound'

function Reaction({ picker }: DrillProps) {
  const L = useL()
  const [cue, setCue] = useSetting<Cue>('play', 'cue', 'colour')
  const [phase, setPhase] = useState<Phase>('ready')
  const [state, setState] = useState<'wait' | 'go' | 'early' | 'shown'>('wait')
  const [times, setTimes] = useState<number[]>([])
  const [heard, setHeard] = useState(true)
  const started = useRef(0)
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const arm = () => {
    window.clearTimeout(timer.current)
    setState('wait')
    timer.current = window.setTimeout(
      () => {
        started.current = performance.now()
        const audible = cue === 'sound' && !isMuted()
        if (audible) tone(880, 160, 'square', 0.4)
        setHeard(cue === 'sound' ? audible : true)
        setState('go')
      },
      1500 + Math.random() * 3000,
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

  const press = () => {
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
      if (next.length >= TRIES) setPhase('won')
      else setState('shown')
      return
    }
    arm()
  }
  usePress(press, phase === 'playing')

  const average = times.length ? Math.round(times.reduce((a, b) => a + b, 0) / times.length) : 0
  const fastest = times.length ? Math.min(...times) : 0
  const last = times[times.length - 1]
  const visual = cue === 'colour' || !heard
  const goWord = cue === 'sound' && heard ? L('Beep', 'बीप') : L('Now', 'अब')
  const active = phase === 'playing' || phase === 'paused'
  // Between two tries there is nothing to throw out.
  const waiting = state === 'wait' || state === 'go'

  return (
    <Frame
      id={`reaction.${cue}`}
      begun={times.length > 0}
      picker={picker}
      settings={
        active ? null : (
          <Segmented
            label={L('Cue', 'इशारा')}
            value={cue}
            onChange={setCue}
            options={[
              { value: 'colour', label: L('Colour', 'रंग') },
              { value: 'sound', label: L('Sound', 'आवाज़') },
            ]}
          />
        )
      }
      phase={phase}
      score={phase === 'won' ? average : undefined}
      hud={[
        { label: 'Try', value: `${Math.min(times.length + 1, TRIES)}/${TRIES}`, tone: 'accent' },
        { label: 'Average', value: times.length ? `${average} ms` : '—' },
      ]}
      onStart={start}
      onPause={pause}
      onResume={resume}
      pauseNote={
        waiting
          ? L(
              'This try does not count. You get a new one when you resume.',
              'यह कोशिश नहीं गिनी जाएगी। जारी रखने पर नई मिलेगी।',
            )
          : L(
              'Your tries so far are kept. The next one starts when you resume.',
              'अब तक की कोशिशें गिनी रहेंगी। जारी रखने पर अगली शुरू होगी।',
            )
      }
      intro={
        <p>
          {cue === 'sound'
            ? L(
                'Close your eyes if you like. Press the moment you hear the beep. Five tries, averaged.',
                'चाहें तो आँखें बंद कर लें। बीप सुनते ही दबाएँ। पाँच कोशिशें, फिर औसत।',
              )
            : L(
                'When the red panel turns green, press as fast as you can. Five tries, averaged.',
                'लाल पैनल हरा होते ही जितनी जल्दी हो सके दबाएँ। पाँच कोशिशें, फिर औसत।',
              )}
        </p>
      }
      help={[['Space', L('press (or tap the panel)', 'दबाएँ (या पैनल छुएँ)')]]}
      wonTitle={L(`${average} ms average`, `औसत ${average} ms`)}
      message={
        <p>
          {L(`Fastest ${fastest} ms.`, `सबसे तेज़ ${fastest} ms।`)} {L(...verdict(average))}
        </p>
      }
    >
      <button
        type="button"
        tabIndex={-1}
        className="bench-react reflex-pad"
        data-state={phase === 'playing' ? (state === 'go' && !visual ? 'wait' : state) : 'idle'}
        data-cue={cue}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          press()
        }}
        onClick={(event) => event.detail === 0 && press()}
        aria-label={L('Reaction panel', 'फुर्ती का पैनल')}
      >
        {phase !== 'playing' ? (
          <span className="bench-big">{cue === 'sound' ? L('Listen', 'सुनें') : L('Ready', 'तैयार')}</span>
        ) : state === 'wait' ? (
          <>
            <span className="bench-big">
              {cue === 'sound' ? L('Listen', 'सुनें') : L('Wait for green', 'हरे का इंतज़ार करें')}
            </span>
            <span>
              {cue === 'sound' ? L('Press on the beep', 'बीप पर दबाएँ') : L('Don’t press yet', 'अभी न दबाएँ')}
            </span>
          </>
        ) : state === 'go' ? (
          <>
            <span className="bench-big">{visual ? goWord : L('Listen', 'सुनें')}</span>
            {visual ? null : <span>{L('Press on the beep', 'बीप पर दबाएँ')}</span>}
          </>
        ) : state === 'early' ? (
          <>
            <span className="bench-big">{L('Too soon', 'बहुत जल्दी')}</span>
            <span>
              {L('That one doesn’t count. Press to try again.', 'यह नहीं गिना जाएगा। फिर कोशिश के लिए दबाएँ।')}
            </span>
          </>
        ) : (
          <>
            <span className="bench-big">{last} ms</span>
            <span>{L('Press for the next try', 'अगली कोशिश के लिए दबाएँ')}</span>
          </>
        )}
        {cue === 'sound' && phase === 'playing' && state === 'go' && !heard ? (
          <span className="reflex-note">
            {L('Sound is off, so the panel turned green instead.', 'आवाज़ बंद है, इसलिए पैनल हरा हुआ।')}
          </span>
        ) : null}
        {phase === 'playing' ? (
          <span className="bench-dots" aria-hidden="true">
            {Array.from({ length: TRIES }, (_, index) => (
              <i key={index} data-on={index < times.length || undefined} />
            ))}
          </span>
        ) : null}
      </button>
    </Frame>
  )
}

/* ---------- Five lights ---------- */

function Lights({ picker }: DrillProps) {
  const L = useL()
  const [phase, setPhase] = useState<Phase>('ready')
  const [lit, setLit] = useState(0)
  const [out, setOut] = useState(false)
  const [result, setResult] = useState<number | null>(null)
  const [last, setLast] = useState<number[]>([])
  const outAt = useRef(0)
  const timers = useRef<number[]>([])
  const clear = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }
  useEffect(() => clear, [])

  const start = () => {
    clear()
    setLit(0)
    setOut(false)
    setResult(null)
    setPhase('playing')
    for (let n = 1; n <= 5; n++) {
      timers.current.push(
        window.setTimeout(() => {
          setLit(n)
          tone(520, 90, 'square', 0.22)
        }, n * 1000),
      )
    }
    // Lights out comes at an unpredictable moment after the fifth light.
    timers.current.push(
      window.setTimeout(
        () => {
          outAt.current = performance.now()
          setOut(true)
        },
        5000 + 200 + Math.random() * 2800,
      ),
    )
  }

  const pause = () => {
    clear()
    setPhase('paused')
  }

  const press = () => {
    if (phase !== 'playing') return
    if (!out) {
      clear()
      setPhase('over')
      sfx('error')
      buzz(120)
      return
    }
    const ms = Math.round(performance.now() - outAt.current)
    setResult(ms)
    setLast((list) => [ms, ...list].slice(0, 5))
    setPhase('won')
    sfx('coin')
  }
  usePress(press, phase === 'playing')

  const on = (n: number) => !out && lit >= n

  return (
    <Frame
      id="lights"
      picker={picker}
      phase={phase}
      score={phase === 'won' && result !== null ? result : undefined}
      hud={[
        { label: 'Last', value: last.length ? `${last[0]} ms` : '—', tone: 'accent' },
        { label: 'Lights', value: `${out ? 0 : lit}/5` },
      ]}
      onStart={start}
      onPause={pause}
      onResume={start}
      pauseNote={L(
        'This start does not count. The five lights begin again when you resume.',
        'यह शुरुआत नहीं गिनी जाएगी। जारी रखने पर पाँचों बत्तियाँ फिर से शुरू होंगी।',
      )}
      intro={
        <p>
          {L(
            'Five red lights come on, one a second. Then they all go out at a random moment. Go as soon as they do, not before.',
            'पाँच लाल बत्तियाँ जलती हैं, हर सेकंड एक। फिर सब अचानक एक साथ बुझती हैं। बुझते ही दबाएँ, उससे पहले नहीं।',
          )}
        </p>
      }
      help={[['Space', L('go (or tap the stage)', 'दबाएँ (या स्क्रीन के बीच छुएँ)')]]}
      wonTitle={result !== null ? `${result} ms` : ''}
      overTitle={L('Jump start', 'गलत शुरुआत')}
      message={
        phase === 'over' ? (
          <p>
            {L(
              'You went before the lights went out. Wait for the dark.',
              'आपने बत्तियाँ बुझने से पहले दबा दिया। अँधेरा होने तक रुकें।',
            )}
          </p>
        ) : result !== null ? (
          <p>
            {L(...verdict(result))}
            {last.length > 1 ? ` ${L('Recent', 'हाल के')}: ${last.join(' · ')} ms${L('.', '।')}` : ''}
          </p>
        ) : null
      }
    >
      <button
        type="button"
        tabIndex={-1}
        className="reflex-lights"
        data-out={out || undefined}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          press()
        }}
        onClick={(event) => event.detail === 0 && press()}
        aria-label={
          out
            ? L('Lights out. Go.', 'बत्तियाँ बुझ गईं। दबाएँ।')
            : L(`${lit} of 5 lights on`, `5 में से ${lit} बत्तियाँ जली हैं`)
        }
      >
        <span className="reflex-gantry" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <span key={n} className="reflex-pod">
              <i data-on={on(n) || undefined} />
              <i data-on={on(n) || undefined} />
            </span>
          ))}
        </span>
        <span className="reflex-caption">
          {phase !== 'playing'
            ? L('Ready when you are', 'जब आप तैयार हों')
            : out
              ? L('Go', 'दबाएँ')
              : lit === 0
                ? L('Hold still', 'रुके रहें')
                : L('Wait for lights out', 'बत्तियाँ बुझने का इंतज़ार करें')}
        </span>
      </button>
    </Frame>
  )
}

/* ---------- Clicks per second ---------- */

type Span = '5' | '10' | '30'

function Clicks({ picker }: DrillProps) {
  const say = usePrompt()
  const L = useL()
  const [span, setSpan] = useSetting<Span>('play', 'cps', '5')
  const seconds = Number(span)
  const [phase, setPhase] = useState<Phase>('ready')
  const [count, setCount] = useState(0)
  const [startedAt, setStartedAt] = useState(0)
  const [now, setNow] = useState(0)
  const [ripples, setRipples] = useState<{ id: number; x: number; y: number }[]>([])
  const endedAt = useRef(0)
  const padRef = useRef<HTMLButtonElement>(null)
  const ripple = useRef(0)

  const running = phase === 'playing' && startedAt > 0
  const elapsed = running ? Math.min(seconds * 1000, now - startedAt) : 0
  const left = Math.max(0, seconds * 1000 - elapsed)

  useInterval(
    () => {
      const t = performance.now()
      setNow(t)
      if (t - startedAt >= seconds * 1000) {
        endedAt.current = t
        setPhase('won')
        sfx('win')
      }
    },
    40,
    running,
  )

  const start = () => {
    setCount(0)
    setStartedAt(0)
    setNow(0)
    setRipples([])
    setPhase('playing')
  }

  const hit = (x = 0.5, y = 0.5) => {
    if (phase !== 'playing') return
    const t = performance.now()
    if (!startedAt) {
      setStartedAt(t)
      setNow(t)
    } else if (t - startedAt >= seconds * 1000) return
    setCount((n) => n + 1)
    sfx('tick', 1 + Math.min(0.6, count / 200))
    ripple.current += 1
    const id = ripple.current
    setRipples((list) => list.slice(-6).concat({ id, x, y }))
  }

  useKeys((key, event) => {
    if (key !== ' ' && key !== 'Enter') return false
    if (!event.repeat) hit()
    return true
  }, phase === 'playing')

  const final = count / seconds
  const live = elapsed > 250 ? count / (elapsed / 1000) : 0
  const score = Math.round(final * 10)

  return (
    <Frame
      id={`cps.${span}`}
      picker={picker}
      settings={
        phase === 'playing' || phase === 'paused' ? null : (
          <Segmented
            label={L('Length', 'समय')}
            value={span}
            onChange={setSpan}
            options={(['5', '10', '30'] as const).map((value) => ({ value, label: L(`${value} s`, `${value} सेकंड`) }))}
          />
        )
      }
      phase={phase}
      score={phase === 'won' ? score : undefined}
      bestMode="high"
      formatScore={(value) => `${(value / 10).toFixed(1)}${L(' /s', '/सेकंड')}`}
      hud={[
        { label: say(['Taps', 'टैप'], ['Clicks', 'क्लिक']), value: count, tone: 'accent' },
        { label: 'Per second', value: phase === 'won' ? final.toFixed(1) : live ? live.toFixed(1) : '—' },
        { label: 'Time', value: `${(left / 1000).toFixed(1)} ${L('s', 'से')}` },
      ]}
      onStart={start}
      onPause={() => setPhase('paused')}
      onResume={start}
      pauseNote={L(
        'This try does not count. The clock starts afresh when you resume.',
        'यह कोशिश नहीं गिनी जाएगी। जारी रखने पर घड़ी शुरू से चलेगी।',
      )}
      intro={
        <p>
          {say(
            [
              'The clock starts on your first tap. Tap as many times as you can before it runs out.',
              'पहले टैप से घड़ी चलने लगती है। समय खत्म होने से पहले जितने हो सकें उतने टैप करें।',
            ],
            [
              'The clock starts on your first click. Click as many times as you can before it runs out.',
              'पहले क्लिक से घड़ी चलने लगती है। समय खत्म होने से पहले जितने हो सकें उतने क्लिक करें।',
            ],
          )}
        </p>
      }
      help={[['Space', L('counts as a click', 'एक क्लिक गिना जाता है')]]}
      wonTitle={`${final.toFixed(1)} ${say(['taps per second', 'टैप प्रति सेकंड'], ['clicks per second', 'क्लिक प्रति सेकंड'])}`}
      message={say(
        [`${count} taps in ${seconds} seconds.`, `${seconds} सेकंड में ${count} टैप।`],
        [`${count} clicks in ${seconds} seconds.`, `${seconds} सेकंड में ${count} क्लिक।`],
      )}
      result="banner"
    >
      <button
        ref={padRef}
        type="button"
        tabIndex={-1}
        className="reflex-cps"
        data-state={phase === 'won' ? 'done' : running ? 'run' : 'idle'}
        onPointerDown={(event) => {
          if (event.button !== 0) return
          event.preventDefault()
          const box = padRef.current?.getBoundingClientRect()
          hit(box ? (event.clientX - box.left) / box.width : 0.5, box ? (event.clientY - box.top) / box.height : 0.5)
        }}
        onClick={(event) => event.detail === 0 && hit()}
        aria-label={say(['Tap pad', 'टैप करने की जगह'], ['Click pad', 'क्लिक करने की जगह'])}
      >
        <span className="reflex-cps-bar" style={{ transform: `scaleX(${running ? left / (seconds * 1000) : 1})` }} />
        {ripples.map((r) => (
          <span key={r.id} className="reflex-ripple" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%` }} />
        ))}
        <span className="bench-big">
          {phase === 'playing' && !running
            ? say(['Tap to start', 'शुरू के लिए टैप करें'], ['Click to start', 'शुरू के लिए क्लिक करें'])
            : count}
        </span>
        <span className="reflex-sub">
          {phase === 'won'
            ? L(`${final.toFixed(1)} per second`, `हर सेकंड ${final.toFixed(1)}`)
            : running
              ? L(`${(left / 1000).toFixed(1)} s left`, `${(left / 1000).toFixed(1)} सेकंड बचे`)
              : phase === 'playing'
                ? L(`${seconds} seconds on the clock`, `घड़ी में ${seconds} सेकंड`)
                : L('Ready', 'तैयार')}
        </span>
      </button>
    </Frame>
  )
}

/* ---------- Breathing ---------- */

type Kind = 'in' | 'hold' | 'out'
type Pattern = { id: string; label: [en: string, hi: string]; steps: { kind: Kind; secs: number }[] }

const PATTERNS: Pattern[] = [
  {
    id: 'box',
    label: ['Box', 'बॉक्स'],
    steps: [
      { kind: 'in', secs: 4 },
      { kind: 'hold', secs: 4 },
      { kind: 'out', secs: 4 },
      { kind: 'hold', secs: 4 },
    ],
  },
  {
    id: '478',
    label: ['4-7-8', '4-7-8'],
    steps: [
      { kind: 'in', secs: 4 },
      { kind: 'hold', secs: 7 },
      { kind: 'out', secs: 8 },
    ],
  },
  {
    id: 'calm',
    label: ['Calm', 'शांत'],
    steps: [
      { kind: 'in', secs: 4 },
      { kind: 'out', secs: 6 },
    ],
  },
  {
    id: 'resonant',
    label: ['Resonant', 'लयबद्ध'],
    steps: [
      { kind: 'in', secs: 5 },
      { kind: 'out', secs: 5 },
    ],
  },
]

const WORDS: Record<Kind, [en: string, hi: string]> = {
  in: ['Breathe in', 'साँस अंदर'],
  hold: ['Hold', 'रोकें'],
  out: ['Breathe out', 'साँस बाहर'],
}
const SHORT: Record<Kind, [en: string, hi: string]> = {
  in: ['In', 'अंदर'],
  hold: ['Hold', 'रोकें'],
  out: ['Out', 'बाहर'],
}
const SMALL = 0.42

/** Where a pattern is after `ms`: the step, seconds left in it, and the circle's size. */
function breathAt(pattern: Pattern, ms: number) {
  const cycle = pattern.steps.reduce((sum, step) => sum + step.secs, 0) * 1000
  const cycles = Math.floor(ms / cycle)
  let t = ms % cycle
  let size = SMALL
  for (let index = 0; index < pattern.steps.length; index++) {
    const step = pattern.steps[index]
    const len = step.secs * 1000
    if (t < len) {
      const p = t / len
      const ease = 0.5 - Math.cos(Math.PI * p) / 2
      const scale =
        step.kind === 'in' ? SMALL + (1 - SMALL) * ease : step.kind === 'out' ? 1 - (1 - SMALL) * ease : size
      return { index, step, left: Math.ceil((len - t) / 1000), scale, cycles }
    }
    t -= len
    size = step.kind === 'in' ? 1 : step.kind === 'out' ? SMALL : size
  }
  return { index: 0, step: pattern.steps[0], left: pattern.steps[0].secs, scale: SMALL, cycles }
}

type Length = '1' | '3' | '5' | '0'

function Breathing({ picker }: DrillProps) {
  const L = useL()
  const [patternId, setPatternId] = useSetting<string>('play', 'breath', 'box')
  const [length, setLength] = useSetting<Length>('play', 'breathLength', '3')
  const pattern = PATTERNS.find((item) => item.id === patternId) ?? PATTERNS[0]
  const [phase, setPhase] = useState<Phase>('ready')
  const [view, setView] = useState({ index: 0, left: pattern.steps[0].secs, cycles: 0, seconds: 0 })
  const banked = useRef(0)
  const since = useRef(0)
  const circle = useRef<HTMLSpanElement>(null)
  const total = Number(length) * 60_000

  useEffect(() => {
    if (phase !== 'playing') return
    let raf = 0
    let lastIndex = -1
    const loop = () => {
      const ms = banked.current + performance.now() - since.current
      if (total && ms >= total) {
        banked.current = total
        setPhase('won')
        sfx('win')
        if (circle.current) circle.current.style.transform = `scale(${SMALL})`
        return
      }
      const at = breathAt(pattern, ms)
      if (circle.current) circle.current.style.transform = `scale(${at.scale.toFixed(4)})`
      if (at.index !== lastIndex) {
        if (lastIndex !== -1 || ms < 200)
          tone(at.step.kind === 'in' ? 392 : at.step.kind === 'out' ? 294 : 330, 260, 'sine', 0.22)
        lastIndex = at.index
      }
      const seconds = Math.floor(ms / 1000)
      setView((prev) =>
        prev.index === at.index && prev.left === at.left && prev.cycles === at.cycles && prev.seconds === seconds
          ? prev
          : { index: at.index, left: at.left, cycles: at.cycles, seconds },
      )
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      banked.current += performance.now() - since.current
    }
  }, [phase, pattern, total])

  const start = () => {
    banked.current = 0
    since.current = performance.now()
    setView({ index: 0, left: pattern.steps[0].secs, cycles: 0, seconds: 0 })
    if (circle.current) circle.current.style.transform = `scale(${SMALL})`
    setPhase('playing')
  }
  const pause = () => setPhase('paused')
  const resume = () => {
    since.current = performance.now()
    setPhase('playing')
  }

  const step = pattern.steps[view.index] ?? pattern.steps[0]
  const remainingSecs = total ? Math.max(0, Math.ceil((total - view.seconds * 1000) / 1000)) : 0
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const active = phase === 'playing' || phase === 'paused'

  return (
    <Frame
      id="breath"
      picker={picker}
      settings={
        active ? null : (
          <>
            <Segmented
              label={L('Pattern', 'तरीका')}
              value={pattern.id}
              onChange={setPatternId}
              options={PATTERNS.map((item) => ({
                value: item.id,
                label: L(...item.label),
                title: item.steps.map((step) => step.secs).join('-'),
              }))}
            />
            <Segmented
              label={L('Session', 'कितनी देर')}
              value={length}
              onChange={setLength}
              options={(['1', '3', '5', '0'] as const).map((value) => ({
                value,
                label: value === '0' ? L('Open', 'जितनी चाहें') : L(`${value} min`, `${value} मिनट`),
              }))}
            />
          </>
        )
      }
      phase={phase}
      bestMode="none"
      outcome={null}
      hud={[
        { label: 'Breaths', value: view.cycles, tone: 'accent' },
        { label: total ? 'Time left' : 'Time', value: clock(total ? remainingSecs : view.seconds) },
      ]}
      onStart={start}
      onPause={pause}
      onResume={resume}
      intro={
        <p>
          {L(
            'Follow the circle: it grows as you breathe in and shrinks as you breathe out. A soft tone marks each change when sound is on.',
            'गोले के साथ चलें: साँस अंदर लेते समय वह बड़ा होता है और छोड़ते समय छोटा। आवाज़ चालू हो तो हर बदलाव पर हल्की ध्वनि आती है।',
          )}
        </p>
      }
      wonTitle={L('Session complete', 'अभ्यास पूरा हुआ')}
      message={
        <p>
          {L(
            `${view.cycles} slow ${view.cycles === 1 ? 'breath' : 'breaths'}. Take a moment before you get up.`,
            `${view.cycles} धीमी साँसें। उठने से पहले एक पल रुकें।`,
          )}
        </p>
      }
    >
      <div className="reflex-breath" data-kind={active ? step.kind : 'idle'}>
        <span className="reflex-breath-ring" aria-hidden="true" />
        <span
          ref={circle}
          className="reflex-breath-circle"
          aria-hidden="true"
          style={{ transform: `scale(${SMALL})` }}
        />
        <span className="reflex-breath-label" aria-live="polite">
          <strong>
            {active ? L(...WORDS[step.kind]) : L(`${pattern.label[0]} breathing`, `साँस: ${pattern.label[1]}`)}
          </strong>
          <span>
            {active ? view.left : total ? L(`${length} min`, `${length} मिनट`) : L('Open session', 'जितनी देर चाहें')}
          </span>
        </span>
        <span className="reflex-breath-steps" aria-hidden="true">
          {pattern.steps.map((item, index) => (
            <i key={index} data-on={(active && index === view.index) || undefined}>
              {L(...SHORT[item.kind])} {item.secs}
            </i>
          ))}
        </span>
      </div>
    </Frame>
  )
}
