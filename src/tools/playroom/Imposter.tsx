import { useState } from 'react'
import { Eye, EyeOff, Shuffle } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { sfx } from '../games/engine'
import { assignRoles } from '../../lib/playroom'
import { ModeShell, NamesField, type RosterProps } from './shell'
import { useSeed } from './hooks'

const WORDS: Record<string, string[]> = {
  Places: ['Beach', 'Library', 'Airport', 'Bakery', 'Museum', 'Campsite', 'Cinema', 'Hospital', 'Train station', 'Zoo'],
  Food: ['Pizza', 'Pancakes', 'Sushi', 'Popcorn', 'Soup', 'Curry', 'Ice cream', 'Toast', 'Salad', 'Dumplings'],
  Animals: ['Penguin', 'Giraffe', 'Octopus', 'Hedgehog', 'Owl', 'Kangaroo', 'Goldfish', 'Tortoise', 'Bat', 'Camel'],
  Things: ['Umbrella', 'Toothbrush', 'Candle', 'Ladder', 'Kite', 'Backpack', 'Mirror', 'Clock', 'Pillow', 'Scissors'],
}

type Game = 'word' | 'role'

export function Imposter({ names, roster, onRoster }: RosterProps) {
  const [game, setGame] = useState<Game>('word')
  const [topic, setTopic] = useState('Places')
  const [count, setCount] = useState<'1' | '2'>('1')
  const [, nextSeed] = useSeed()
  const [deal, setDeal] = useState<{ name: string; role: 'imposter' | 'crew' }[]>([])
  const [word, setWord] = useState('')
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const current = deal[index]
  const finished = deal.length > 0 && index >= deal.length

  const start = () => {
    const seed = nextSeed()
    const list = WORDS[topic] ?? WORDS.Places
    setDeal(assignRoles(names, seed, Number(count)))
    setWord(list[Math.floor(Math.random() * list.length)] ?? '')
    setIndex(0)
    setRevealed(false)
    sfx('flip')
  }

  return (
    <ModeShell
      title="Imposter"
      controls={
        <>
          <NamesField value={roster} onChange={onRoster} label="Players, one per line" />
          <Segmented
            label="Game"
            value={game}
            onChange={setGame}
            options={[
              { value: 'word', label: 'Secret word' },
              { value: 'role', label: 'Roles only' },
            ]}
          />
          {game === 'word' ? (
            <label className="field">
              <span>Topic</span>
              <select value={topic} onChange={(event) => setTopic(event.target.value)}>
                {Object.keys(WORDS).map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          <Segmented
            label="Imposters"
            value={count}
            onChange={setCount}
            options={[
              { value: '1', label: 'One' },
              { value: '2', label: 'Two' },
            ]}
          />
          <p className="hint">
            {game === 'word'
              ? 'Everyone sees the same word except the imposter. Take turns saying one word about it, then vote.'
              : 'One phone, passed round. Each player looks at their role alone, then hides it.'}
          </p>
        </>
      }
      result={
        <div className="room-center">
          {!deal.length || finished ? (
            <>
              <p className="room-big is-medium">{finished ? 'Everyone has looked' : 'Ready to deal'}</p>
              <p className="room-note">
                {finished
                  ? game === 'word'
                    ? 'Go round the circle with one clue each. Who doesn’t know the word?'
                    : 'Start playing. Deal again for a new round.'
                  : names.length < 3
                    ? 'Add at least three players.'
                    : `${names.length} players, ${count === '1' ? 'one imposter' : 'two imposters'}.`}
              </p>
              <button type="button" className="btn btn-primary btn-lg" onClick={start} disabled={names.length < 3}>
                <Shuffle size={18} aria-hidden="true" /> {finished ? 'Deal again' : 'Deal roles'}
              </button>
            </>
          ) : current ? (
            <>
              <p className="room-kicker">
                Player {index + 1} of {deal.length}
              </p>
              {revealed ? null : <p className="room-big is-medium">Pass to {current.name}</p>}
              {revealed ? (
                <div className="imp-card" data-role={current.role}>
                  <span>{current.name}, you are</span>
                  <strong>{current.role === 'imposter' ? 'the imposter' : 'crew'}</strong>
                  {game === 'word' ? (
                    <em>{current.role === 'imposter' ? 'Bluff. Listen for the word.' : `The word is ${word}`}</em>
                  ) : null}
                </div>
              ) : null}
              {revealed ? (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => {
                    setRevealed(false)
                    setIndex((value) => value + 1)
                    sfx('flip')
                  }}
                >
                  <EyeOff size={18} aria-hidden="true" /> Hide and pass on
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  onClick={() => {
                    setRevealed(true)
                    sfx('select')
                  }}
                >
                  <Eye size={18} aria-hidden="true" /> I’m {current.name}, show me
                </button>
              )}
            </>
          ) : null}
        </div>
      }
    />
  )
}
