import { useState } from 'react'
import { Gift, Hand, RotateCcw, Shuffle } from 'lucide-react'
import { sfx } from '../games/engine'
import { canSteal, raceStep } from '../../lib/playroom'
import { useRemoval } from '../../lib/useRemoval'
import { ModeShell, NamesField, type RosterProps } from './shell'
import { useSeed } from './hooks'

type Present = { id: number; holder: string | null; opened: boolean; stolen: boolean }
type Game = { order: string[]; turn: number; chooser: string; gifts: Present[]; log: string[] }

export function WhiteElephant({ names, roster, onRoster }: RosterProps) {
  const takeOut = useRemoval()
  const [, nextSeed] = useSeed()
  const [game, setGame] = useState<Game | null>(null)

  const deal = () => {
    const order = raceStep(names, nextSeed())
    setGame({
      order,
      turn: 0,
      chooser: order[0] ?? '',
      gifts: order.map((_, id) => ({ id, holder: null, opened: false, stolen: false })),
      log: [],
    })
    sfx('flip')
  }

  const nextTurn = (state: Game): Game => {
    const turn = state.turn + 1
    return { ...state, turn, chooser: state.order[turn] ?? '' }
  }

  const open = (id: number) => {
    if (!game?.chooser) return
    sfx('coin')
    const gifts = game.gifts.map((gift) => (gift.id === id ? { ...gift, holder: game.chooser, opened: true } : gift))
    setGame(nextTurn({ ...game, gifts, log: [`${game.chooser} opened gift ${id + 1}`, ...game.log] }))
  }

  const steal = (id: number) => {
    const gift = game?.gifts.find((item) => item.id === id)
    if (!game?.chooser || !gift?.holder || !canSteal(gift.opened, gift.stolen)) return
    sfx('whoosh')
    const victim = gift.holder
    const gifts = game.gifts.map((item) => (item.id === id ? { ...item, holder: game.chooser, stolen: true } : item))
    // The person who lost a gift picks next: open a new one or steal another.
    setGame({
      ...game,
      gifts,
      chooser: victim,
      log: [`${game.chooser} took gift ${id + 1} from ${victim}`, ...game.log],
    })
  }

  const done = !!game && !game.chooser
  const takeable = (gift: Present) =>
    !done && !!game && !!gift.holder && gift.holder !== game.chooser && canSteal(gift.opened, gift.stolen)

  return (
    <ModeShell
      title="White elephant"
      controls={
        <>
          <NamesField value={roster} onChange={onRoster} label="Players, one per line" />
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => {
              if (game) takeOut(game, setGame, null)
              deal()
            }}
            disabled={names.length < 2}
          >
            {game ? <RotateCcw size={16} aria-hidden="true" /> : <Shuffle size={16} aria-hidden="true" />}
            {game ? 'Start over' : 'Draw the order'}
          </button>
          <p className="hint">
            One wrapped gift per player. On your turn, open a new gift or take an opened one. Someone who loses a gift
            picks again. A gift can only be taken once.
          </p>
          {game?.log.length ? (
            <ol className="gift-log" aria-label="What happened">
              {game.log.slice(0, 6).map((line, index) => (
                <li key={game.log.length - index}>{line}</li>
              ))}
            </ol>
          ) : null}
        </>
      }
      result={
        game ? (
          <div className="room-center">
            <p className="room-big is-medium" aria-live="polite">
              {done ? 'Everyone has a gift' : `${game.chooser}’s turn`}
            </p>
            {!done ? (
              <p className="room-note">
                {game.gifts.some(takeable) ? 'Open a new gift, or take one that’s been opened.' : 'Open a gift.'}
              </p>
            ) : null}
            <ul className="gift-grid">
              {game.gifts.map((gift) => {
                return (
                  <li key={gift.id} className="gift-tile" data-opened={gift.opened || undefined}>
                    <Gift size={22} aria-hidden="true" />
                    <strong>Gift {gift.id + 1}</strong>
                    <span>{gift.holder ? `${gift.holder}${gift.stolen ? ' · kept for good' : ''}` : 'Wrapped'}</span>
                    {!gift.opened ? (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={done}
                        onClick={() => open(gift.id)}
                      >
                        Open
                      </button>
                    ) : takeable(gift) ? (
                      <button type="button" className="btn btn-sm" onClick={() => steal(gift.id)}>
                        <Hand size={14} aria-hidden="true" /> Take
                      </button>
                    ) : null}
                  </li>
                )
              })}
            </ul>
            <ol className="turn-order" aria-label="Turn order">
              {game.order.map((name, i) => (
                <li key={`${name}-${i}`} data-on={name === game.chooser || undefined}>
                  {name}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <p className="room-empty">Add the players, then draw a random turn order.</p>
        )
      }
    />
  )
}
