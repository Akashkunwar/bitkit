import { useEffect, useRef, useState } from 'react'
import { Dices, Lock } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { buzz, sfx } from '../games/engine'
import { ModeShell } from './shell'

/** Cube rotation that brings each face to the front. */
const FACE_TURN: Record<number, [number, number]> = {
  1: [0, 0],
  2: [-90, 0],
  3: [0, -90],
  4: [0, 90],
  5: [90, 0],
  6: [0, 180],
}

/** Pip cells on a 3×3 grid, numbered 0–8 left to right, top to bottom. */
const PIPS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

const FACES: { value: number; side: string }[] = [
  { value: 1, side: 'front' },
  { value: 6, side: 'back' },
  { value: 2, side: 'top' },
  { value: 5, side: 'bottom' },
  { value: 3, side: 'right' },
  { value: 4, side: 'left' },
]

type Die = { value: number; spins: number; tilt: number; held: boolean }
type Count = '1' | '2' | '3' | '4' | '5' | '6'

const roll6 = () => 1 + Math.floor(Math.random() * 6)
const fresh = (n: number): Die[] =>
  Array.from({ length: n }, () => ({ value: roll6(), spins: 0, tilt: 0, held: false }))

export function DiceRoll() {
  const [count, setCount] = useState<Count>('2')
  const [dice, setDice] = useState<Die[]>(() => fresh(2))
  const [rolling, setRolling] = useState(false)
  const [rolled, setRolled] = useState(false)
  const [history, setHistory] = useState<number[]>([])
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const total = dice.reduce((sum, die) => sum + die.value, 0)
  const free = dice.filter((die) => !die.held).length

  const roll = () => {
    if (rolling || !free) return
    sfx('drop')
    buzz(20)
    setRolling(true)
    const next = dice.map((die) =>
      die.held
        ? die
        : {
            ...die,
            value: roll6(),
            spins: die.spins + 2 + Math.floor(Math.random() * 2),
            tilt: Math.random() * 30 - 15,
          },
    )
    setDice(next)
    timer.current = window.setTimeout(() => {
      setRolling(false)
      setRolled(true)
      setHistory((list) => [next.reduce((sum, die) => sum + die.value, 0), ...list].slice(0, 10))
      sfx('bounce')
    }, 950)
  }

  return (
    <ModeShell
      title="Dice"
      controls={
        <>
          <Segmented
            label="Dice"
            value={count}
            onChange={(next) => {
              setCount(next)
              setDice(fresh(Number(next)))
              setRolled(false)
            }}
            options={(['1', '2', '3', '4', '5', '6'] as const).map((value) => ({ value, label: value }))}
          />
          <p className="hint">
            Tap a die to hold it, so the next roll leaves it alone. Space rolls too, when the stage has focus.
          </p>
          {history.length ? (
            <div className="field">
              <span>Recent totals</span>
              <ul className="room-tags">
                {history.map((value, index) => (
                  <li key={index}>{value}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      }
      result={
        <div
          className="room-center"
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key === ' ' && event.target === event.currentTarget) {
              event.preventDefault()
              roll()
            }
          }}
        >
          <div className="cube-tray" data-rolling={rolling || undefined}>
            {dice.map((die, index) => {
              const [x, y] = FACE_TURN[die.value]
              const turn = die.spins * 360
              return (
                <button
                  key={index}
                  type="button"
                  className="cube-slot"
                  data-held={die.held || undefined}
                  aria-pressed={die.held}
                  aria-label={`Die ${index + 1} shows ${die.value}${die.held ? ', held' : ''}`}
                  disabled={rolling}
                  onClick={() => {
                    sfx('select')
                    setDice((list) => list.map((item, i) => (i === index ? { ...item, held: !item.held } : item)))
                  }}
                >
                  <span
                    className="cube"
                    style={{
                      transform: `rotateZ(${rolling ? die.tilt : 0}deg) rotateX(${x + turn}deg) rotateY(${y + turn}deg)`,
                    }}
                  >
                    {FACES.map((face) => (
                      <span key={face.side} className="cube-face" data-side={face.side}>
                        {Array.from({ length: 9 }, (_, cell) => (
                          <i key={cell} data-on={PIPS[face.value].includes(cell) || undefined} />
                        ))}
                      </span>
                    ))}
                  </span>
                  {die.held ? <Lock className="cube-lock" size={14} aria-hidden="true" /> : null}
                </button>
              )
            })}
          </div>
          {rolled || rolling ? (
            <p className="room-big roll-total" aria-live="polite">
              {rolling ? '…' : total}
            </p>
          ) : (
            <p className="room-note">Roll when you’re ready.</p>
          )}
          <button type="button" className="btn btn-primary btn-lg" onClick={roll} disabled={rolling || !free}>
            <Dices size={18} aria-hidden="true" /> {free < dice.length ? `Roll ${free}` : 'Roll'}
          </button>
        </div>
      }
    />
  )
}
