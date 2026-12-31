import { useEffect, useRef, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { mulberry32 } from '../../lib/games/random'
import { freshRepeat, missRepeat, pressRepeat, repeatScore, repeatTempo, type Repeat } from '../../lib/games/repeat'
import { askFirst, buzz, GameShell, sfx, unlockAudio, useSetting, type Phase } from './engine'
import { holdTone, tone } from './partyAudio'

type Speed = 'relaxed' | 'classic' | 'fast'
type Rules = 'strict' | 'forgiving'
type Step = 'show' | 'input' | 'between'

/** One note per pad: green, red, yellow, blue. */
const PADS = [
  { name: 'Green', freq: 415.3, keys: ['1', 'q', 'Q'] },
  { name: 'Red', freq: 310, keys: ['2', 'w', 'W'] },
  { name: 'Yellow', freq: 252, keys: ['3', 'a', 'A'] },
  { name: 'Blue', freq: 209, keys: ['4', 's', 'S'] },
]

const KEY_PAD: Record<string, number> = {}
PADS.forEach((pad, index) => pad.keys.forEach((key) => (KEY_PAD[key] = index)))

const WAIT: Record<Speed, number> = { relaxed: 6000, classic: 4000, fast: 3000 }

export default function RepeatTool() {
  const [speed, setSpeed] = useSetting<Speed>('repeat', 'speed', 'classic')
  const [rules, setRules] = useSetting<Rules>('repeat', 'rules', 'strict')
  const lives = rules === 'forgiving' ? 2 : 0
  const rand = useRef(mulberry32(Date.now() % 1_000_000_000))
  const [game, setGame] = useState<Repeat>(() => freshRepeat(rand.current, lives))
  const [phase, setPhase] = useState<Phase>('ready')
  const [step, setStep] = useState<Step>('between')
  const [lit, setLit] = useState(-1)
  const [flash, setFlash] = useState<'good' | 'bad' | null>(null)
  const [deadline, setDeadline] = useState(0)
  const [missed, setMissed] = useState<{ pad: number; why: 'wrong' | 'slow' } | null>(null)
  const gameRef = useRef(game)
  gameRef.current = game
  const stepRef = useRef(step)
  stepRef.current = step
  const timers = useRef<number[]>([])
  const stopTone = useRef<() => void>(() => undefined)
  const held = useRef(-1)

  const later = (ms: number, run: () => void) => {
    timers.current.push(window.setTimeout(run, ms))
  }
  const clearTimers = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    timers.current = []
  }
  const unlight = () => {
    stopTone.current()
    stopTone.current = () => undefined
    held.current = -1
    setLit(-1)
  }

  useEffect(
    () => () => {
      clearTimers()
      stopTone.current()
    },
    [],
  )

  const armTimeout = (state: Repeat) => {
    clearTimers()
    const wait = WAIT[speed]
    setDeadline(performance.now() + wait)
    later(wait, () => miss(state, state.sequence[state.pos], 'slow'))
  }

  const play = (state: Repeat, delay = 650) => {
    clearTimers()
    unlight()
    setStep('show')
    setDeadline(0)
    const tempo = repeatTempo(state.sequence.length, speed)
    const on = Math.round(tempo * 0.62)
    state.sequence.forEach((pad, index) => {
      later(delay + index * tempo, () => {
        setLit(pad)
        tone(PADS[pad].freq, on)
      })
      later(delay + index * tempo + on, () => setLit(-1))
    })
    later(delay + state.sequence.length * tempo - (tempo - on), () => {
      setStep('input')
      armTimeout(state)
    })
  }

  const miss = (state: Repeat, pad: number, why: 'wrong' | 'slow') => {
    clearTimers()
    unlight()
    const next = missRepeat(state)
    setGame(next)
    setFlash('bad')
    tone(92, 650, 'sawtooth', 0.35)
    buzz(160)
    if (next.failed) {
      setMissed({ pad, why })
      setStep('between')
      // Blink the pad that was due, as the original does.
      for (let i = 0; i < 3; i += 1) {
        later(260 + i * 300, () => setLit(pad))
        later(420 + i * 300, () => setLit(-1))
      }
      later(1250, () => {
        setFlash(null)
        sfx('lose')
        setPhase('over')
      })
      return
    }
    setStep('between')
    later(500, () => setFlash(null))
    play(next, 1100)
  }

  const press = (pad: number) => {
    if (phase !== 'playing' || stepRef.current !== 'input' || held.current >= 0) return
    unlockAudio()
    const state = gameRef.current
    held.current = pad
    setLit(pad)
    stopTone.current()
    stopTone.current = holdTone(PADS[pad].freq)
    if (state.sequence[state.pos] !== pad) {
      miss(state, state.sequence[state.pos], 'wrong')
      return
    }
    const next = pressRepeat(state, pad, rand.current)
    setGame(next)
    if (next.sequence.length > state.sequence.length) {
      clearTimers()
      setStep('between')
      setDeadline(0)
      later(380, () => {
        setFlash('good')
        sfx('score')
      })
      later(800, () => setFlash(null))
      play(next, 1000)
    } else {
      armTimeout(next)
    }
  }

  const release = (pad: number) => {
    if (held.current !== pad) return
    held.current = -1
    const stop = stopTone.current
    stopTone.current = () => undefined
    window.setTimeout(() => {
      stop()
      setLit((current) => (current === pad && held.current !== pad ? -1 : current))
    }, 140)
  }

  useEffect(() => {
    if (phase !== 'playing') return
    const down = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const pad = KEY_PAD[event.key]
      if (pad === undefined) return
      event.preventDefault()
      if (!event.repeat) press(pad)
    }
    const up = (event: KeyboardEvent) => {
      const pad = KEY_PAD[event.key]
      if (pad !== undefined) release(pad)
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up, true)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up, true)
    }
  })

  const start = () => {
    clearTimers()
    unlight()
    rand.current = mulberry32(Date.now() % 1_000_000_000)
    const fresh = freshRepeat(rand.current, lives)
    setGame(fresh)
    setMissed(null)
    setFlash(null)
    setPhase('playing')
    play(fresh, 700)
  }

  const reset = () => {
    clearTimers()
    unlight()
    setGame(freshRepeat(rand.current, lives))
    setStep('between')
    setMissed(null)
    setPhase('ready')
  }

  const score = repeatScore(game)
  const status =
    phase === 'ready'
      ? 'Press play'
      : phase === 'over'
        ? `${score}`
        : step === 'show'
          ? 'Watch'
          : step === 'input'
            ? 'Your turn'
            : game.replay
              ? 'Again'
              : '…'

  return (
    <GameShell
      id="repeat"
      title="Echo Pads"
      lede="Watch the pads light up, then play them back in the same order. Each round adds one more, and it speeds up after 5, 9, and 13."
      phase={phase}
      score={score}
      hud={[
        { label: 'Score', value: score, tone: 'accent' },
        { label: 'Length', value: game.sequence.length },
        ...(rules === 'forgiving' ? [{ label: 'Retries', value: game.lives }] : []),
      ]}
      onStart={start}
      onRestart={start}
      onPause={() => {
        clearTimers()
        unlight()
        setPhase('paused')
      }}
      onResume={() => {
        setPhase('playing')
        play(gameRef.current, 600)
      }}
      intro={
        <p>
          {rules === 'strict'
            ? 'One wrong pad, or a pause that runs too long, ends the run.'
            : 'A wrong pad replays the sequence. You get two retries per run.'}
        </p>
      }
      help={[
        ['1 2 3 4', 'green, red, yellow, blue'],
        ['Q W A S', 'the same pads'],
      ]}
      overTitle={missed?.why === 'slow' ? 'Too slow' : 'Wrong pad'}
      message={
        missed
          ? `${PADS[missed.pad].name} was next. You repeated ${score} ${score === 1 ? 'sequence' : 'sequences'}.`
          : null
      }
      toolbar={
        <>
          <Segmented
            label="Speed"
            value={speed}
            onChange={(value) =>
              askFirst(() => {
                setSpeed(value)
                reset()
              })
            }
            options={[
              { value: 'relaxed', label: 'Relaxed' },
              { value: 'classic', label: 'Classic' },
              { value: 'fast', label: 'Fast' },
            ]}
          />
          <Segmented
            label="Mistakes"
            value={rules}
            onChange={(value) =>
              askFirst(() => {
                setRules(value)
                reset()
              })
            }
            options={[
              { value: 'strict', label: 'Strict' },
              { value: 'forgiving', label: 'Two retries' },
            ]}
          />
        </>
      }
      maxWidth={420}
    >
      <div className="echo-stage" data-flash={flash ?? undefined}>
        <div className="echo" data-step={phase === 'playing' ? step : 'idle'}>
          {PADS.map((pad, index) => (
            <button
              key={pad.name}
              type="button"
              className="echo-pad"
              data-pad={index}
              data-lit={lit === index || undefined}
              aria-label={`${pad.name} pad (${pad.keys[0]})`}
              disabled={phase !== 'playing'}
              onPointerDown={(event) => {
                event.preventDefault()
                event.currentTarget.setPointerCapture?.(event.pointerId)
                press(index)
              }}
              onPointerUp={() => release(index)}
              onPointerCancel={() => release(index)}
              onLostPointerCapture={() => release(index)}
              onContextMenu={(event) => event.preventDefault()}
            >
              <span className="echo-key" aria-hidden="true">
                {pad.keys[0]}
              </span>
            </button>
          ))}
          <div className="echo-hub" aria-live="polite">
            <Countdown deadline={step === 'input' && phase === 'playing' ? deadline : 0} total={WAIT[speed]} />
            <strong>
              {phase === 'playing' && step === 'input' ? `${game.pos}/${game.sequence.length}` : game.sequence.length}
            </strong>
            <span>{status}</span>
          </div>
        </div>
      </div>
    </GameShell>
  )
}

/** A ring on the hub that drains while the game waits for the next press. */
function Countdown({ deadline, total }: { deadline: number; total: number }) {
  const ring = useRef<SVGCircleElement>(null)
  useEffect(() => {
    const el = ring.current
    if (!el) return
    if (!deadline) {
      el.style.strokeDashoffset = '0'
      el.style.opacity = '0'
      return
    }
    el.style.opacity = '1'
    let raf = 0
    const tick = () => {
      const left = Math.max(0, deadline - performance.now()) / total
      el.style.strokeDashoffset = String(289 * (1 - left))
      el.style.stroke = left < 0.3 ? '#ff6b5b' : '#c9f150'
      if (left > 0) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [deadline, total])
  return (
    <svg className="echo-ring" viewBox="0 0 100 100" aria-hidden="true">
      <circle ref={ring} cx="50" cy="50" r="46" />
    </svg>
  )
}
