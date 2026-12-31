import { useEffect, useRef, useState } from 'react'
import { Shuffle, Undo2 } from 'lucide-react'
import { sfx } from '../games/engine'
import { pickName } from '../../lib/playroom'
import { ModeShell, NamesField, type RosterProps } from './shell'
import { useSeed } from './hooks'

export function ClassroomScreen({ names, roster, onRoster }: RosterProps) {
  const [, nextSeed] = useSeed()
  const [picked, setPicked] = useState('')
  const [rolling, setRolling] = useState('')
  const [fair, setFair] = useState(true)
  const [used, setUsed] = useState<string[]>([])
  const timer = useRef(0)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const pool = fair ? names.filter((name) => !used.includes(name)) : names
  const busy = rolling !== ''

  const pick = () => {
    const from = pool.length ? pool : names
    if (!from.length || busy) return
    if (fair && !pool.length) setUsed([])
    const winner = pickName(from, nextSeed())
    // Flick through names, slowing down, before landing on the pick.
    const steps = 14
    let step = 0
    const flick = () => {
      step += 1
      if (step >= steps) {
        setRolling('')
        setPicked(winner)
        setUsed((list) => (fair && pool.length ? list.concat(winner) : [winner]))
        sfx('win')
        return
      }
      setRolling(names[Math.floor(Math.random() * names.length)] ?? '')
      sfx('tick', 1 + step / 20)
      timer.current = window.setTimeout(flick, 40 + step * step * 1.6)
    }
    flick()
  }

  const shown = rolling || picked
  const left = fair ? Math.max(0, names.filter((name) => !used.includes(name)).length) : names.length

  return (
    <ModeShell
      title="Name picker"
      controls={
        <>
          <NamesField value={roster} onChange={onRoster} label="Names, one per line" rows={8} />
          <label className="room-check">
            <input type="checkbox" checked={fair} onChange={(event) => setFair(event.target.checked)} />
            <span>Everyone gets a turn before anyone repeats</span>
          </label>
          {fair && used.length ? (
            <button type="button" className="btn btn-ghost" onClick={() => setUsed([])}>
              <Undo2 size={16} aria-hidden="true" /> Put everyone back
            </button>
          ) : null}
        </>
      }
      result={
        <div className="room-center">
          <p className="room-big room-name" data-rolling={busy || undefined} aria-live="polite">
            {shown || (names.length ? 'Who’s next?' : 'Add some names')}
          </p>
          <button type="button" className="btn btn-primary btn-lg" onClick={pick} disabled={!names.length || busy}>
            <Shuffle size={18} aria-hidden="true" /> Pick a name
          </button>
          {fair && names.length ? (
            <p className="room-note">
              {left === 0 ? 'Everyone has had a turn. The next pick starts a new round.' : `${left} still to go`}
            </p>
          ) : null}
          {used.length > 1 && fair ? (
            <ul className="room-tags" aria-label="Already picked">
              {used.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          ) : null}
        </div>
      }
    />
  )
}
