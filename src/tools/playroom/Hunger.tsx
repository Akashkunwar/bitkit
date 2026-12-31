import { useEffect, useMemo, useState } from 'react'
import { FastForward, Play, RotateCcw, StepForward, Trophy } from 'lucide-react'
import { sfx } from '../games/engine'
import { simulateHunger } from '../../lib/playroom'
import { ModeShell, NamesField, type RosterProps } from './shell'
import { useSeed } from './hooks'

/** Light-hearted ways to leave the game. `{a}` is the player out, `{b}` someone still in. */
const EXITS = [
  '{a} went to look for snacks and never came back.',
  '{a} was distracted by a very good dog.',
  '{a} fell asleep under a tree.',
  '{a} lost a staring contest to {b}.',
  '{a} got lost following the wrong map.',
  '{a} tripped over their own shoelaces.',
  '{a} traded their place for {b}’s sandwich.',
  '{a} stopped to take a photo of a sunset.',
  '{a} was outwitted by {b} in a riddle duel.',
  '{a} wandered off chasing a butterfly.',
  '{a} sat down for a quick rest. It was not quick.',
  '{a} lost a game of rock, paper, scissors to {b}.',
  '{a} decided camping is not for them.',
  '{a} got stuck in a very sticky puddle.',
]

export function Hunger({ names, roster, onRoster }: RosterProps) {
  const [seed, nextSeed] = useSeed()
  const order = useMemo(() => simulateHunger(names, seed), [names, seed])
  const [shown, setShown] = useState(0)
  const [auto, setAuto] = useState(false)
  const key = names.join('\n')
  const [seenKey, setSeenKey] = useState(key)
  if (seenKey !== key) {
    setSeenKey(key)
    setShown(0)
    setAuto(false)
  }
  const outs = Math.max(0, order.length - 1)
  const winner = order[order.length - 1]
  const finished = shown >= outs && order.length > 1

  const story = useMemo(
    () =>
      order.slice(0, outs).map((name, index) => {
        const alive = order.slice(index + 1)
        const other = alive[(seed + index) % alive.length] ?? ''
        return EXITS[(seed + index * 7) % EXITS.length].replace('{a}', name).replace('{b}', other)
      }),
    [order, outs, seed],
  )

  useEffect(() => {
    if (!auto) return
    if (shown >= outs) {
      setAuto(false)
      return
    }
    const id = window.setTimeout(() => {
      setShown((n) => n + 1)
      sfx(shown + 1 >= outs ? 'win' : 'flip')
    }, 1100)
    return () => window.clearTimeout(id)
  }, [auto, shown, outs])

  const restart = () => {
    nextSeed()
    setShown(0)
    setAuto(false)
  }

  const step = () => {
    setShown((n) => Math.min(outs, n + 1))
    sfx(shown + 1 >= outs ? 'win' : 'flip')
  }

  const out = new Set(order.slice(0, shown))

  return (
    <ModeShell
      title="Last one standing"
      controls={
        <>
          <NamesField value={roster} onChange={onRoster} label="Players, one per line" />
          <p className="hint">
            A silly, random story. One player leaves at a time until one is left. Nothing about it is fair.
          </p>
        </>
      }
      result={
        names.length < 2 ? (
          <p className="room-empty">Add at least two players.</p>
        ) : (
          <div className="room-center">
            {finished && winner ? (
              <p className="bracket-champ" role="status">
                <Trophy size={22} aria-hidden="true" /> {winner} is the last one standing
              </p>
            ) : (
              <p className="room-kicker">
                {order.length - shown} of {order.length} still in
              </p>
            )}
            <ul className="stand-roster">
              {names.map((name, index) => (
                <li
                  key={`${name}-${index}`}
                  data-out={out.has(name) || undefined}
                  data-win={(finished && name === winner) || undefined}
                >
                  {name}
                </li>
              ))}
            </ul>
            <ol className="stand-story" aria-live="polite">
              {story
                .slice(0, shown)
                .map((line, index) => <li key={index}>{line}</li>)
                .reverse()}
            </ol>
            <div className="room-actions">
              {finished ? (
                <button type="button" className="btn btn-primary btn-lg" onClick={restart}>
                  <RotateCcw size={18} aria-hidden="true" /> Play again
                </button>
              ) : (
                <>
                  <button type="button" className="btn btn-primary btn-lg" onClick={step} disabled={auto}>
                    {shown ? <StepForward size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
                    {shown ? 'Next' : 'Begin'}
                  </button>
                  <button type="button" className="btn btn-lg" onClick={() => setAuto(!auto)}>
                    <FastForward size={18} aria-hidden="true" /> {auto ? 'Stop' : 'Play it out'}
                  </button>
                </>
              )}
            </div>
          </div>
        )
      }
    />
  )
}
