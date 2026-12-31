import { useState } from 'react'
import { Dices } from 'lucide-react'
import { sfx } from '../games/engine'
import { rollNotation } from '../../lib/playroom'
import { useSeed } from './hooks'
import { ModeShell } from './shell'
import { ErrorText } from '../../components/ErrorText'

const QUICK = ['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100']
const PRESETS: { notation: string; label: string }[] = [
  { notation: '2d20kh1', label: 'Advantage' },
  { notation: '2d20kl1', label: 'Disadvantage' },
  { notation: '4d6kh3', label: 'Ability score' },
  { notation: '2d6', label: '2d6' },
  { notation: '1d20+5', label: '1d20+5' },
]

type Result = ReturnType<typeof rollNotation> & { notation: string }

export function NotationRoll() {
  const [text, setText] = useState('1d20+3')
  const [, nextSeed] = useSeed()
  const [result, setResult] = useState<Result | null>(null)
  const [history, setHistory] = useState<Result[]>([])
  const [error, setError] = useState<string | null>(null)

  const roll = (notation: string) => {
    setText(notation)
    try {
      const next = { ...rollNotation(notation, nextSeed()), notation: notation.replace(/\s+/g, '') }
      setResult(next)
      setHistory((list) => [next, ...list].slice(0, 8))
      setError(null)
      sfx('drop')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not roll that.')
      sfx('error')
    }
  }

  const crit = result && result.sides === 20 && result.rolls.length === 1 ? result.rolls[0] : null

  return (
    <ModeShell
      title="Dice notation"
      controls={
        <>
          <form
            className="room-inline"
            onSubmit={(event) => {
              event.preventDefault()
              roll(text)
            }}
          >
            <label className="field">
              <span>Notation</span>
              <input
                value={text}
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                onChange={(event) => setText(event.target.value)}
                aria-invalid={!!error}
              />
            </label>
            <button type="submit" className="btn btn-primary">
              <Dices size={16} aria-hidden="true" /> Roll
            </button>
          </form>
          {error ? <ErrorText>{error}</ErrorText> : null}
          <div className="field">
            <span>One die</span>
            <div className="room-presets">
              {QUICK.map((die) => (
                <button key={die} type="button" className="btn btn-sm" onClick={() => roll(`1${die}`)}>
                  {die}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Common rolls</span>
            <div className="room-presets">
              {PRESETS.map((preset) => (
                <button
                  key={preset.notation}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => roll(preset.notation)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
          <p className="hint">
            Write it as count, d, sides: 3d6. Add kh2 or kl1 to keep the highest or lowest dice, and +2 or -1 for a
            modifier.
          </p>
        </>
      }
      result={
        result ? (
          <div className="room-center" key={history.length}>
            <p className="room-kicker">{result.notation}</p>
            <p className="room-big roll-total" data-crit={crit === 20 ? 'high' : crit === 1 ? 'low' : undefined}>
              {result.total}
            </p>
            {crit === 20 ? (
              <p className="room-note">A natural 20.</p>
            ) : crit === 1 ? (
              <p className="room-note">A natural 1.</p>
            ) : null}
            <ul className="roll-dice" aria-label="Dice">
              {result.rolls.map((value, index) => (
                <li key={`k${index}`}>{value}</li>
              ))}
              {result.dropped.map((value, index) => (
                <li key={`d${index}`} data-dropped aria-label={`${value}, dropped`}>
                  {value}
                </li>
              ))}
              {result.modifier ? (
                <li data-mod>{result.modifier > 0 ? `+${result.modifier}` : `−${Math.abs(result.modifier)}`}</li>
              ) : null}
            </ul>
            {history.length > 1 ? (
              <ul className="roll-history" aria-label="Earlier rolls">
                {history.slice(1).map((item, index) => (
                  <li key={index}>
                    <span>{item.notation}</span> <strong>{item.total}</strong>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : (
          <p className="room-empty">Pick a die or type some notation, then roll.</p>
        )
      }
    />
  )
}
