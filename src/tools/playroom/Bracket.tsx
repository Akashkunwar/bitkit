import { useMemo, useState } from 'react'
import { RotateCcw, Shuffle, Trophy } from 'lucide-react'
import { sfx } from '../games/engine'
import { raceStep, singleElim } from '../../lib/playroom'
import { useRemoval } from '../../lib/useRemoval'
import { ModeShell, NamesField, type RosterProps } from './shell'

const roundName = (left: number) =>
  left === 2 ? 'Final' : left <= 4 ? 'Semi-finals' : left <= 8 ? 'Quarter-finals' : null

export function Bracket({ names, roster, onRoster }: RosterProps) {
  const takeOut = useRemoval()
  const [picks, setPicks] = useState<Record<string, string>>({})
  const [shuffle, setShuffle] = useState(0)
  const rosterKey = names.join('\n')
  const [seenKey, setSeenKey] = useState(rosterKey)
  if (seenKey !== rosterKey) {
    setSeenKey(rosterKey)
    setPicks({})
  }

  const seeded = useMemo(() => {
    const unique = Array.from(new Set(names))
    return shuffle ? raceStep(unique, shuffle) : unique
  }, [names, shuffle])

  const { rounds, champion } = useMemo(() => {
    const built: { size: number; matches: string[][] }[] = []
    let current: string[] = seeded
    let winner = ''
    for (let round = 0; round < 10 && current.length > 1; round += 1) {
      const matches = singleElim(current)
      built.push({ size: current.length, matches })
      const winners = matches.map((match, index) => {
        if (match.length < 2) return match[0] ?? ''
        const pick = picks[`${round}-${index}`]
        return pick && match.includes(pick) ? pick : ''
      })
      if (winners.some((name) => !name)) {
        current = []
        break
      }
      current = winners
    }
    if (current.length === 1) winner = current[0] ?? ''
    return { rounds: built, champion: winner }
  }, [seeded, picks])

  const choose = (round: number, match: number, name: string) => {
    const final = rounds[round]?.matches.length === 1 && rounds[round]?.size === 2
    sfx(final ? 'win' : 'select')
    setPicks((current) => {
      // Changing an earlier result clears the later rounds that depended on it.
      const next: Record<string, string> = {}
      for (const [key, value] of Object.entries(current)) {
        if (Number(key.split('-')[0]) < round) next[key] = value
        else if (Number(key.split('-')[0]) === round && key !== `${round}-${match}`) next[key] = value
      }
      next[`${round}-${match}`] = name
      return next
    })
  }

  return (
    <ModeShell
      title="Bracket"
      wide
      controls={
        <>
          <NamesField value={roster} onChange={onRoster} label="Players or teams, in seed order" />
          <div className="room-actions is-left">
            <button
              type="button"
              className="btn"
              onClick={() => {
                setShuffle(Math.floor(Math.random() * 1e9) + 1)
                if (Object.keys(picks).length) takeOut(picks, setPicks, {}, { restore: () => setShuffle(shuffle) })
              }}
              disabled={names.length < 3}
            >
              <Shuffle size={16} aria-hidden="true" /> Shuffle the draw
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => takeOut(picks, setPicks, {})}
              disabled={!Object.keys(picks).length}
            >
              <RotateCcw size={16} aria-hidden="true" /> Clear results
            </button>
          </div>
          <p className="hint">Tap the winner of each match. An odd player out gets a bye into the next round.</p>
        </>
      }
      result={
        seeded.length < 2 ? (
          <p className="room-empty">Add at least two players or teams.</p>
        ) : (
          <>
            {champion ? (
              <p className="bracket-champ" role="status">
                <Trophy size={22} aria-hidden="true" /> {champion} wins
              </p>
            ) : null}
            <div className="bracket-scroll">
              <div className="bracket">
                {rounds.map((round, r) => (
                  <section key={r} className="bracket-round" aria-label={roundName(round.size) ?? `Round ${r + 1}`}>
                    <h3>{roundName(round.size) ?? `Round ${r + 1}`}</h3>
                    <ul>
                      {round.matches.map((match, m) => (
                        <li key={m} className="bracket-match">
                          {match.length < 2 ? (
                            <span className="bracket-bye">
                              {match[0]} <em>bye</em>
                            </span>
                          ) : (
                            match.map((name) => {
                              const pick = picks[`${r}-${m}`]
                              return (
                                <button
                                  key={name}
                                  type="button"
                                  className="bracket-side"
                                  data-won={pick === name || undefined}
                                  data-lost={(pick && pick !== name) || undefined}
                                  aria-pressed={pick === name}
                                  onClick={() => choose(r, m, name)}
                                >
                                  {name}
                                </button>
                              )
                            })
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </div>
          </>
        )
      }
    />
  )
}
