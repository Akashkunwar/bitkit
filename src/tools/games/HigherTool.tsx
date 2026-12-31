import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp } from 'lucide-react'
import { callHigher, freshHigher, higherOdds, higherRank, type Higher } from '../../lib/games/higher'
import { Confetti, PlayingCard } from './cardsArt'
import { cardName } from './cardsKit'
import { isHigherKeep } from '../../lib/games/keep/cards'
import { shareBar } from '../../lib/games/share'
import { GameShell, sfx, useGameWords, useKeys, useSavedGame } from './engine'

type Reveal = { card: number; up: boolean; verdict: 'right' | 'wrong' | 'tie'; next: Higher }

function newSeed() {
  return Math.floor(Math.random() * 2 ** 31)
}

const rankOf = (card: number) => (card % 13) + 1
const suitOf = (card: number) => Math.floor(card / 13)
const nameOf = (card: number) => cardName(rankOf(card), suitOf(card))

function pct(part: number, total: number) {
  return total ? Math.round((part / total) * 100) : 0
}

export default function HigherTool() {
  const [game, setGame] = useState<Higher>(() => freshHigher(newSeed()))
  const [reveal, setReveal] = useState<Reveal | null>(null)
  const [trail, setTrail] = useState<number[]>([])
  const [round, setRound] = useState(0)
  const [fire, setFire] = useState(0)

  const busy = !!reveal
  const odds = higherOdds(game)
  const phase = game.over ? (game.miss ? 'over' : 'won') : 'playing'
  const words = useGameWords()
  // A call counts from the moment it is made, so leaving before the card turns does not undo it.
  const settled = reveal?.next ?? game
  const saved = useSavedGame({
    id: 'higher',
    state:
      settled.over || settled.deck.length === 51
        ? null
        : { game: settled, trail: reveal ? [...trail.slice(-11), game.current] : trail },
    on: settled,
    valid: isHigherKeep,
    load: (kept) => {
      setGame(kept.game)
      setTrail(kept.trail)
      setReveal(null)
      setRound((value) => value + 1)
    },
    detail: (kept) => `${words.L('Streak', 'सिलसिला')} ${kept.game.streak}`,
  })

  // Turn the new card over a beat after it lands face down.
  useEffect(() => {
    if (!reveal || reveal.up) return
    const id = window.setTimeout(() => setReveal((current) => (current ? { ...current, up: true } : current)), 40)
    return () => window.clearTimeout(id)
  }, [reveal])

  useEffect(() => {
    if (!reveal?.up) return
    const judged = window.setTimeout(() => {
      if (reveal.verdict === 'right') sfx('coin', 1 + Math.min(reveal.next.streak, 20) * 0.03)
      else if (reveal.verdict === 'tie') sfx('blip')
      else sfx('lose')
    }, 380)
    const done = window.setTimeout(
      () => {
        setTrail((list) => [...list.slice(-11), game.current])
        setGame(reveal.next)
        setReveal(null)
        if (reveal.next.over && !reveal.next.miss) {
          sfx('win')
          setFire((value) => value + 1)
        }
      },
      reveal.verdict === 'wrong' ? 650 : 900,
    )
    return () => {
      window.clearTimeout(judged)
      window.clearTimeout(done)
    }
  }, [reveal, game])

  const call = (higher: boolean) => {
    if (busy || game.over) return
    const next = callHigher(game, higher)
    const a = higherRank(game.current)
    const b = higherRank(next.current)
    const verdict = a === b ? 'tie' : next.miss ? 'wrong' : 'right'
    setReveal({ card: next.current, up: false, verdict, next })
    sfx('flip')
  }

  const restart = () => {
    setGame(freshHigher(newSeed()))
    setReveal(null)
    setTrail([])
    setRound((value) => value + 1)
  }

  useKeys((key) => {
    if (key === 'ArrowUp' || key === 'w' || key === 'W') call(true)
    else if (key === 'ArrowDown' || key === 's' || key === 'S') call(false)
    else return false
    return true
  })

  // After a miss the losing card stays face up beside the one it was judged against.
  const left = game.miss && game.previous !== null ? game.previous : game.current
  const right = reveal ? reveal.card : game.miss ? game.current : null
  const verdict = reveal?.up ? reveal.verdict : game.miss ? 'wrong' : undefined

  const status = reveal?.up
    ? reveal.verdict === 'right'
      ? 'Right.'
      : reveal.verdict === 'tie'
        ? 'A tie. The streak holds.'
        : 'Wrong.'
    : game.over
      ? game.miss
        ? `The ${nameOf(game.current)} was ${higherRank(game.current) > higherRank(left) ? 'higher' : 'lower'}.`
        : 'You called the whole deck.'
      : `Is the next card higher or lower than the ${nameOf(game.current)}?`

  return (
    <GameShell
      id="higher"
      title="Higher or Lower"
      lede="Call whether the next card is higher or lower. Aces are high, and a tie keeps your streak alive."
      phase={phase}
      score={game.streak}
      bestLabel="Best streak"
      saved={saved}
      share={() => ({
        lines: [
          `${words.L('Streak', 'सिलसिला')} ${game.streak}`,
          `${51 - game.deck.length} ${words.L('of 51 cards called', '/ 51 पत्ते बताए')}`,
        ],
        grid: [shareBar(51 - game.deck.length, 51)],
      })}
      result="banner"
      overTitle={`Streak ends at ${game.streak}`}
      wonTitle="Deck cleared"
      message={game.miss ? status : `A streak of ${game.streak} through all 52 cards.`}
      hud={[
        { label: 'Streak', value: game.streak, tone: 'accent' },
        { label: 'Cards left', value: game.deck.length },
      ]}
      onRestart={restart}
      maxWidth={560}
      help={[
        ['↑ W', 'higher'],
        ['↓ S', 'lower'],
      ]}
    >
      <div className="hl game-felt">
        <ol className="hl-trail" aria-label="Cards so far">
          {trail.map((card, index) => (
            <li key={`${round}-${index}`} aria-label={nameOf(card)}>
              <PlayingCard rank={rankOf(card)} suit={suitOf(card)} compact />
            </li>
          ))}
        </ol>
        <div className="hl-table">
          <div className="hl-slot" aria-label={`Current card: ${nameOf(left)}`} role="img">
            <PlayingCard key={`${round}-${left}`} className="hl-current" rank={rankOf(left)} suit={suitOf(left)} />
          </div>
          <span className="hl-vs" aria-hidden="true">
            {verdict === 'right' ? '✓' : verdict === 'wrong' ? '✕' : verdict === 'tie' ? '=' : '?'}
          </span>
          <div
            className="hl-slot"
            data-verdict={verdict}
            role="img"
            aria-label={
              right !== null && (reveal?.up || !reveal) ? `Next card: ${nameOf(right)}` : 'Next card, face down'
            }
          >
            {right !== null ? (
              <PlayingCard
                key={`${round}-r${right}`}
                rank={rankOf(right)}
                suit={suitOf(right)}
                up={reveal ? reveal.up : true}
              />
            ) : (
              <PlayingCard key="back" rank={1} suit={0} up={false} />
            )}
          </div>
        </div>
        <p className="game-status hl-status" aria-live="polite">
          {status}
        </p>
        <Confetti fire={fire} />
      </div>
      <div className="hl-calls">
        <button type="button" className="btn btn-lg hl-call" disabled={busy || game.over} onClick={() => call(true)}>
          <ArrowUp size={18} aria-hidden="true" />
          <span>Higher</span>
          <small>{pct(odds.higher, odds.total)}%</small>
        </button>
        <button type="button" className="btn btn-lg hl-call" disabled={busy || game.over} onClick={() => call(false)}>
          <ArrowDown size={18} aria-hidden="true" />
          <span>Lower</span>
          <small>{pct(odds.lower, odds.total)}%</small>
        </button>
      </div>
      <p className="hl-odds">
        Of the {odds.total} cards left, {odds.higher} are higher, {odds.lower} lower and {odds.same} the same rank.
      </p>
    </GameShell>
  )
}
