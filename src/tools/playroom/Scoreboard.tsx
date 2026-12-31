import { useState } from 'react'
import { Crown, Minus, Plus, RotateCcw } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { sfx } from '../games/engine'
import { addScore } from '../../lib/playroom'
import { useRemoval } from '../../lib/useRemoval'
import { ModeShell, NamesField, type RosterProps } from './shell'

export function Scoreboard({ names, roster, onRoster }: RosterProps) {
  const takeOut = useRemoval()
  const [scores, setScores] = useState<Record<string, number>>({})
  const [step, setStep] = useState<'1' | '5' | '10'>('1')
  const delta = Number(step)
  const values = names.map((name) => scores[name] ?? 0)
  const top = Math.max(...values, 0)
  const leaders = top > 0 ? names.filter((name) => (scores[name] ?? 0) === top) : []

  const change = (name: string, by: number) => {
    setScores((current) => addScore(current, name, by))
    sfx(by > 0 ? 'coin' : 'blip', by > 0 ? 1 : 0.8)
  }

  return (
    <ModeShell
      title="Scoreboard"
      controls={
        <>
          <NamesField value={roster} onChange={onRoster} label="Players or teams, one per line" />
          <Segmented
            label="Points per tap"
            value={step}
            onChange={setStep}
            options={[
              { value: '1', label: '1' },
              { value: '5', label: '5' },
              { value: '10', label: '10' },
            ]}
          />
          <button
            type="button"
            className="btn"
            onClick={() => takeOut(scores, setScores, {})}
            disabled={!Object.keys(scores).length}
          >
            <RotateCcw size={16} aria-hidden="true" /> Reset scores
          </button>
        </>
      }
      result={
        names.length ? (
          <ul className="score-grid">
            {names.map((name, index) => {
              const score = scores[name] ?? 0
              const leading = leaders.includes(name)
              return (
                <li key={`${name}-${index}`} className="score-tile" data-lead={leading || undefined}>
                  <span className="score-name">
                    {leading ? <Crown size={15} aria-label="Leading" /> : null}
                    {name}
                  </span>
                  <strong className="score-points" aria-live="polite">
                    {score}
                  </strong>
                  <span className="score-buttons">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Take ${delta} from ${name}`}
                      onClick={() => change(name, -delta)}
                    >
                      <Minus size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary"
                      aria-label={`Give ${name} ${delta}`}
                      onClick={() => change(name, delta)}
                    >
                      <Plus size={18} aria-hidden="true" /> {delta}
                    </button>
                  </span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="room-empty">Add a player or a team to keep score.</p>
        )
      }
    />
  )
}
