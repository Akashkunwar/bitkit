import { useEffect, useMemo, useRef, useState } from 'react'
import { Flag, Play, RotateCcw } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { buzz, sfx } from '../games/engine'
import { tone } from '../games/partyAudio'
import { RACES, splitList, type RaceMode } from './shared'
import { ModeShell, NamesField } from './shell'

const COLOURS = [
  '#ff6b5b',
  '#60a5fa',
  '#4ade80',
  '#ffd54a',
  '#b794f6',
  '#ff9f43',
  '#2dd4bf',
  '#f472b6',
  '#c9f150',
  '#e5e7eb',
]
const MAX = 10

type Runner = { name: string; finish: number; phase: number }
type State = 'idle' | 'count' | 'run' | 'done'

const ordinal = (n: number) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`)

export function Race({ mode, onMode }: { mode: RaceMode; onMode: (mode: RaceMode) => void }) {
  const theme = RACES.find((race) => race.mode === mode) ?? RACES[0]
  const [lists, setLists] = useState<Record<string, string>>({})
  const text = lists[mode] ?? theme.initial
  const entrants = useMemo(() => splitList(text).slice(0, MAX), [text])
  const [state, setState] = useState<State>('idle')
  const [count, setCount] = useState(3)
  const [runners, setRunners] = useState<Runner[]>([])
  const [t, setT] = useState(0)
  const startedAt = useRef(0)
  const timers = useRef<number[]>([])

  useEffect(
    () => () => {
      timers.current.forEach((id) => window.clearTimeout(id))
    },
    [],
  )

  useEffect(() => {
    if (state !== 'run') return
    let raf = 0
    const end = Math.max(...runners.map((r) => r.finish)) + 300
    let announced = false
    const loop = () => {
      const now = performance.now() - startedAt.current
      setT(now)
      if (!announced && now >= Math.min(...runners.map((r) => r.finish))) {
        announced = true
        sfx('win')
        buzz(60)
      }
      if (now >= end) {
        setState('done')
        return
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [state, runners])

  const start = () => {
    if (entrants.length < 2) return
    timers.current.forEach((id) => window.clearTimeout(id))
    setRunners(
      entrants.map((name) => ({ name, finish: 5200 + Math.random() * 2600, phase: Math.random() * Math.PI * 2 })),
    )
    setT(0)
    setCount(3)
    setState('count')
    tone(523, 140, 'square', 0.2)
    for (let i = 1; i <= 3; i++) {
      timers.current.push(
        window.setTimeout(() => {
          if (i < 3) {
            setCount(3 - i)
            tone(523, 140, 'square', 0.2)
          } else {
            tone(1046, 260, 'square', 0.22)
            startedAt.current = performance.now()
            setState('run')
          }
        }, i * 650),
      )
    }
  }

  const reset = () => {
    timers.current.forEach((id) => window.clearTimeout(id))
    setState('idle')
    setRunners([])
    setT(0)
  }

  const place = (r: Runner) => {
    if (state === 'idle' || state === 'count') return 0
    const p = t / r.finish
    const wobble = 0.05 * Math.sin(t / 280 + r.phase) * Math.min(1, p * 4) * Math.max(0, 1 - p)
    return Math.max(0, Math.min(1, p + wobble))
  }
  const order = [...runners].sort((a, b) => a.finish - b.finish)
  const finished = order.filter((r) => t >= r.finish)
  const shown = runners.length ? runners : entrants.map((name) => ({ name, finish: 1, phase: 0 }))

  return (
    <ModeShell
      title={`${theme.label} race`}
      wide
      controls={
        <>
          <Segmented
            label="Race"
            value={mode}
            onChange={(next) => {
              reset()
              onMode(next)
            }}
            options={RACES.map((race) => ({ value: race.mode, label: race.label }))}
          />
          <NamesField
            value={text}
            onChange={(value) => {
              reset()
              setLists((current) => ({ ...current, [mode]: value }))
            }}
            label={`${theme.noun}, one per line (up to ${MAX})`}
          />
        </>
      }
      result={
        <div className="race" data-theme={mode} data-state={state}>
          <div className="race-track">
            {shown.map((runner, index) => (
              <div key={`${runner.name}-${index}`} className="race-lane">
                <span className="race-label">{runner.name}</span>
                <span className="race-runway">
                  <span
                    className="race-token"
                    style={
                      {
                        '--x': place(runner as Runner),
                        '--c': COLOURS[index % COLOURS.length],
                      } as React.CSSProperties
                    }
                    data-first={
                      (state !== 'idle' && order[0]?.name === runner.name && finished.length > 0) || undefined
                    }
                  >
                    {runner.name.slice(0, mode === 'country' ? 2 : 1).toUpperCase()}
                  </span>
                </span>
              </div>
            ))}
            {state === 'count' ? (
              <span className="race-count" key={count} aria-live="assertive">
                {count}
              </span>
            ) : null}
          </div>
          <div className="race-foot">
            {state === 'done' || finished.length ? (
              <ol className="race-results" aria-live="polite">
                {finished.map((runner, index) => (
                  <li key={`${runner.name}-${index}`} data-place={index + 1}>
                    <b>{ordinal(index + 1)}</b> {runner.name}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="room-note">
                {entrants.length < 2
                  ? `Add at least two ${theme.noun.toLowerCase()}.`
                  : 'Pick a favourite, then start.'}
              </p>
            )}
            <div className="room-actions">
              {state === 'done' ? (
                <button type="button" className="btn btn-lg" onClick={reset}>
                  <RotateCcw size={18} aria-hidden="true" /> Line up again
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={start}
                disabled={entrants.length < 2 || state === 'count' || state === 'run'}
              >
                {state === 'done' ? <Flag size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
                {state === 'done' ? 'Race again' : 'Start the race'}
              </button>
            </div>
          </div>
        </div>
      }
    />
  )
}
