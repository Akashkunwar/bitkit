import { useEffect, useState } from 'react'
import { Pause, Play, RotateCcw, SkipForward } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { buzz, sfx } from '../games/engine'
import { countdownLabel, nextPlayer } from '../../lib/playroom'
import { tone } from '../games/partyAudio'
import { ModeShell, NamesField, Ring, type RosterProps } from './shell'
import { useCountdown } from './hooks'

type Turn = '30' | '60' | '120' | '300'
type OnTimeout = 'pass' | 'stop'

export function BoardTimer({ names, roster, onRoster }: RosterProps) {
  const [turn, setTurn] = useState<Turn>('60')
  const [onTimeout, setOnTimeout] = useState<OnTimeout>('pass')
  const [index, setIndex] = useState(0)
  const [round, setRound] = useState(1)
  const per = Number(turn) * 1000
  const safeIndex = names.length ? index % names.length : 0
  const current = names[safeIndex] ?? ''

  const advance = () => {
    const next = nextPlayer(names, safeIndex)
    if (next === 0) setRound((value) => value + 1)
    setIndex(next)
  }

  const timer = useCountdown(per, () => {
    sfx('lose')
    buzz(300)
    if (onTimeout === 'pass') {
      advance()
      window.setTimeout(() => timer.start(per), 50)
    }
  })
  const done = !timer.running && timer.left <= 0
  const started = timer.running || timer.left < per

  const pass = () => {
    if (!names.length) return
    sfx('place')
    buzz(15)
    advance()
    if (started) timer.start(per)
    else timer.reset(per)
  }

  const secs = Math.ceil(timer.left / 1000)
  const running = timer.running
  useEffect(() => {
    if (running && secs <= 5 && secs > 0) tone(880, 70, 'square', 0.15)
    // A tick for each of the last five seconds only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [secs])

  return (
    <ModeShell
      title="Turn timer"
      controls={
        <>
          <NamesField value={roster} onChange={onRoster} label="Players, in turn order" />
          <Segmented
            label="Time per turn"
            value={turn}
            onChange={(next) => {
              setTurn(next)
              timer.reset(Number(next) * 1000)
            }}
            options={[
              { value: '30', label: '30 s' },
              { value: '60', label: '1 min' },
              { value: '120', label: '2 min' },
              { value: '300', label: '5 min' },
            ]}
          />
          <Segmented
            label="When time runs out"
            value={onTimeout}
            onChange={setOnTimeout}
            options={[
              { value: 'pass', label: 'Next player' },
              { value: 'stop', label: 'Stop and wait' },
            ]}
          />
        </>
      }
      result={
        names.length ? (
          <div className="room-center">
            <p className="room-kicker">
              Round {round} · turn {safeIndex + 1} of {names.length}
            </p>
            <button
              type="button"
              className="turn-tap"
              onClick={pass}
              aria-label={`${current}’s turn, ${countdownLabel(secs)} left. Tap to pass to the next player.`}
            >
              <Ring value={timer.left / per} tone={done ? 'done' : secs <= 5 && started ? 'low' : undefined}>
                <span className="room-turn-name">{current}</span>
                <span className="room-clock is-small">{countdownLabel(secs)}</span>
                <span className="room-note">{done ? 'Out of time' : 'Tap to pass'}</span>
              </Ring>
            </button>
            <div className="room-actions">
              {timer.running ? (
                <button type="button" className="btn btn-lg" onClick={timer.pause}>
                  <Pause size={18} aria-hidden="true" /> Pause
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => {
                    sfx('start')
                    timer.start(done ? per : undefined)
                  }}
                >
                  <Play size={18} aria-hidden="true" /> {started && !done ? 'Resume' : 'Start'}
                </button>
              )}
              <button type="button" className="btn btn-lg" onClick={pass}>
                <SkipForward size={18} aria-hidden="true" /> Next
              </button>
              <button
                type="button"
                className="btn btn-lg"
                aria-label="Start over"
                onClick={() => {
                  setIndex(0)
                  setRound(1)
                  timer.reset(per)
                }}
              >
                <RotateCcw size={18} aria-hidden="true" />
              </button>
            </div>
            <ol className="turn-order">
              {names.map((name, i) => (
                <li key={`${name}-${i}`} data-on={i === safeIndex || undefined}>
                  {name}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <p className="room-empty">Add the players in the order they take turns.</p>
        )
      }
    />
  )
}
