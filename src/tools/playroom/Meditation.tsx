import { useEffect, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { countdownLabel } from '../../lib/playroom'
import { tone } from '../games/partyAudio'
import { ModeShell, Ring } from './shell'
import { useCountdown } from './hooks'

type Length = '3' | '5' | '10' | '20'
type Bell = '0' | '1' | '5'

/** A soft, fading bowl-like chime made of two tones. */
function chime(times = 1) {
  for (let i = 0; i < times; i++) {
    window.setTimeout(() => {
      tone(528, 2200, 'sine', 0.35)
      tone(792, 1400, 'sine', 0.12)
    }, i * 1600)
  }
}

export function Meditation() {
  const [length, setLength] = useState<Length>('5')
  const [bell, setBell] = useState<Bell>('0')
  const total = Number(length) * 60_000
  const timer = useCountdown(total, () => chime(3))
  const done = !timer.running && timer.left <= 0
  const started = timer.running || timer.left < total

  // Interval bells ring as each whole minute passes; the end bells come from the countdown.
  const elapsedMin = Math.floor((total - timer.left) / 60_000)
  const running = timer.running
  useEffect(() => {
    if (running && bell !== '0' && elapsedMin > 0 && elapsedMin < total / 60_000 && elapsedMin % Number(bell) === 0)
      chime(1)
    // Only a new minute should ring, not a pause or a resume.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [elapsedMin])

  return (
    <ModeShell
      title="Meditation"
      controls={
        <>
          <Segmented
            label="Minutes"
            value={length}
            onChange={(next) => {
              setLength(next)
              timer.reset(Number(next) * 60_000)
            }}
            options={[
              { value: '3', label: '3' },
              { value: '5', label: '5' },
              { value: '10', label: '10' },
              { value: '20', label: '20' },
            ]}
          />
          <Segmented
            label="Interval bell"
            value={bell}
            onChange={setBell}
            options={[
              { value: '0', label: 'None' },
              { value: '1', label: '1 min' },
              { value: '5', label: '5 min' },
            ]}
          />
          <p className="hint">
            A bell starts the sit and three bells end it, when sound is on. For paced breathing, try Reflex tests.
          </p>
        </>
      }
      result={
        <div className="room-center room-calm" data-running={timer.running || undefined}>
          <Ring value={timer.left / total} tone="calm">
            <span className="room-clock">{countdownLabel(Math.ceil(timer.left / 1000))}</span>
            <span className="room-note" aria-live="polite">
              {done ? 'Done. Take your time.' : timer.running ? 'Sit comfortably' : started ? 'Paused' : 'Ready'}
            </span>
          </Ring>
          <div className="room-actions">
            {timer.running ? (
              <button type="button" className="btn btn-primary btn-lg" onClick={timer.pause}>
                <Pause size={18} aria-hidden="true" /> Pause
              </button>
            ) : (
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => {
                  if (!started || done) chime(1)
                  timer.start(done ? total : undefined)
                }}
              >
                <Play size={18} aria-hidden="true" /> {started && !done ? 'Resume' : 'Begin'}
              </button>
            )}
            <button type="button" className="btn btn-lg" onClick={() => timer.reset()} aria-label="Reset">
              <RotateCcw size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
      }
    />
  )
}
