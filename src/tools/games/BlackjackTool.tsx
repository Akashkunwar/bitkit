import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { HandCoins } from 'lucide-react'
import {
  canDouble,
  canSplit,
  cardsValue,
  dealBlackjack,
  dealerStep,
  doubleBlackjack,
  freshBlackjack,
  handIsBlackjack,
  hitBlackjack,
  rankOf,
  splitBlackjack,
  standBlackjack,
  suitOf,
  type Blackjack,
  type Hand,
  type Outcome,
} from '../../lib/games/blackjack'
import { Confetti, PlayingCard } from './cardsArt'
import { cardName } from './cardsKit'
import { isBlackjackKeep } from '../../lib/games/keep/cards'
import { GameShell, sfx, useGameWords, useKeys, useRecord, useSavedGame, useSetting } from './engine'
import { showNumber } from '../../lib/numberStyle'

const START = 1000
const MIN_BET = 10
const CHIPS: Array<{ value: number; color: string }> = [
  { value: 10, color: '#3d7bd9' },
  { value: 25, color: '#2f9e5b' },
  { value: 100, color: '#1d1d1a' },
  { value: 500, color: '#8b4fd6' },
]

function newSeed() {
  return Math.floor(Math.random() * 2 ** 31)
}

function money(value: number) {
  const whole = Number.isInteger(value)
  return `$${showNumber(Math.abs(value), {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
  })}`
}

function totalText(cards: number[], natural: boolean) {
  const { total, soft } = cardsValue(cards)
  if (natural) return 'Blackjack'
  if (total > 21) return `Bust ${total}`
  return soft && total < 21 ? `Soft ${total}` : String(total)
}

const OUTCOME: Record<Outcome, string> = {
  blackjack: 'Blackjack',
  win: 'Win',
  push: 'Push',
  lose: 'Lose',
  bust: 'Bust',
}

function delta(outcome: Outcome, hand: Hand) {
  if (outcome === 'blackjack') return hand.bet * 1.5
  if (outcome === 'win') return hand.bet
  if (outcome === 'push') return 0
  return -hand.bet
}

export default function BlackjackTool() {
  const [savedBank, setSavedBank] = useSetting<number>('blackjack', 'bank', START)
  const [lastBet, setLastBet] = useSetting<number>('blackjack', 'bet', 25)
  const [game, setGame] = useState<Blackjack>(() => freshBlackjack(newSeed(), savedBank >= MIN_BET ? savedBank : START))
  const [bet, setBet] = useState(() => Math.min(lastBet, savedBank >= MIN_BET ? savedBank : START))
  const [cashed, setCashed] = useState(false)
  const [round, setRound] = useState(0)
  const [fresh, setFresh] = useState(false)
  const [fire, setFire] = useState(0)
  const dealtAt = useRef(0)
  const { record, add } = useRecord('blackjack')

  const betting = game.phase === 'bet' || game.phase === 'done'
  const broke = betting && game.bank < MIN_BET
  const ended = cashed || broke
  const hand = game.hands[game.active]
  const stake = Math.min(bet, game.bank)
  const words = useGameWords()
  // The bank is always kept; this holds a hand that has been dealt.
  const saved = useSavedGame({
    id: 'blackjack',
    state: betting ? null : game,
    on: game,
    valid: isBlackjackKeep,
    load: (kept) => {
      setGame(kept)
      setBet(kept.hands[0].bet)
      setRound((value) => value + 1)
      setFresh(false)
    },
    detail: (kept) =>
      `${words.L('A hand worth', 'दाँव')} ${money(kept.hands.reduce((sum, item) => sum + item.bet, 0))}`,
  })

  useEffect(() => {
    if (!fresh) return
    const id = window.setTimeout(() => setFresh(false), 900)
    return () => window.clearTimeout(id)
  }, [fresh])

  // The dealer plays one beat at a time so the reveal and each draw land.
  useEffect(() => {
    if (game.phase !== 'dealer') return
    const wait = game.revealed ? 640 : Math.max(450, 950 - (performance.now() - dealtAt.current))
    const id = window.setTimeout(() => {
      const next = dealerStep(game)
      if (next.phase === 'done') {
        const staked = next.hands.reduce((sum, item) => sum + item.bet, 0)
        const net = next.payout - staked
        add(net > 0 ? 'win' : net < 0 ? 'loss' : 'draw')
        setSavedBank(next.bank)
        if (next.outcomes.includes('blackjack')) {
          sfx('win')
          setFire((value) => value + 1)
        } else if (net > 0) sfx('coin')
        else if (net < 0) sfx('lose')
        else sfx('blip')
      } else sfx('flip', next.revealed && !game.revealed ? 0.9 : 1.1)
      setGame(next)
    }, wait)
    return () => window.clearTimeout(id)
  }, [game, add, setSavedBank])

  const deal = () => {
    if (!betting || ended) return
    if (stake < MIN_BET) {
      sfx('error')
      return
    }
    const next = dealBlackjack(game, stake)
    if (next === game) return
    setLastBet(stake)
    setBet(stake)
    setRound((value) => value + 1)
    setFresh(true)
    // The stake is on the table: walking away from the hand leaves it there.
    setSavedBank(next.bank)
    dealtAt.current = performance.now()
    setGame(next)
    for (let i = 0; i < 4; i += 1) window.setTimeout(() => sfx('flip', 1 + i * 0.06), i * 150)
  }

  const act = (run: (state: Blackjack) => Blackjack, sound: 'flip' | 'coin' | 'select' = 'flip') => {
    if (game.phase !== 'player') return
    const next = run(game)
    if (next === game) {
      sfx('error')
      return
    }
    const before = game.hands[game.active]
    const after = next.hands[game.active]
    if (after && cardsValue(after.cards).total > 21 && cardsValue(before.cards).total <= 21) sfx('hurt')
    else sfx(sound)
    setSavedBank(next.bank)
    setGame(next)
  }

  const addChip = (value: number) => {
    if (!betting || ended) return
    const next = Math.min(game.bank, bet + value)
    if (next === bet) {
      sfx('error')
      return
    }
    setBet(next)
    sfx('tick', 1 + value / 1000)
  }

  const restart = () => {
    const next = freshBlackjack(newSeed(), START)
    setGame(next)
    setSavedBank(START)
    setBet(Math.min(lastBet, START))
    setCashed(false)
    setFresh(false)
  }

  const cashOut = () => {
    if (!betting || ended) return
    setCashed(true)
    sfx('score')
  }

  useKeys((key, event) => {
    if (ended) return false
    const lower = key.toLowerCase()
    const onButton = (event.target as HTMLElement | null)?.closest?.('button')
    if ((key === ' ' || key === 'Enter') && !onButton && betting) deal()
    else if (game.phase !== 'player') return false
    else if (lower === 'h') act(hitBlackjack)
    else if (lower === 's') act(standBlackjack, 'select')
    else if (lower === 'd') act(doubleBlackjack, 'coin')
    else if (lower === 'p') act(splitBlackjack, 'coin')
    else return false
    return true
  })

  const delay = (order: number): CSSProperties | undefined =>
    fresh ? { animationDelay: `${order * 150}ms` } : undefined

  const dealerShown = game.revealed ? game.dealer : game.dealer.slice(0, 1)
  const dealerNatural = game.revealed && game.dealer.length === 2 && cardsValue(game.dealer).total === 21
  const staked = game.hands.reduce((sum, item) => sum + item.bet, 0)
  const net = game.payout - staked

  let message: string
  if (game.phase === 'bet') message = game.shuffled ? 'A fresh six-deck shoe. Place your bet.' : 'Place your bet.'
  else if (game.phase === 'player')
    message =
      game.hands.length > 1 ? `Playing hand ${game.active + 1} of ${game.hands.length}` : 'Hit, stand, or double.'
  else if (game.phase === 'dealer') message = game.revealed ? 'The dealer plays…' : 'The dealer checks the hole card…'
  else if (game.outcomes.includes('blackjack')) message = `Blackjack pays 3 to 2: +${money(net)}`
  else if (dealerNatural) message = 'The dealer has blackjack.'
  else message = net > 0 ? `You win ${money(net)}` : net < 0 ? `You lose ${money(-net)}` : 'Push. Your bet comes back.'

  return (
    <GameShell
      id="blackjack"
      title="Blackjack"
      lede="Beat the dealer without going over 21. Blackjack pays 3 to 2, the dealer stands on 17, and you can double or split."
      phase={cashed ? 'won' : broke ? 'over' : 'playing'}
      score={game.bank}
      bestLabel="Best cash-out"
      formatScore={money}
      // The bank is only a result once you cash out.
      scoreCounts={false}
      saved={saved}
      share={() => ({
        lines: [
          cashed
            ? `${words.L('Cashed out with', 'इतने के साथ उठे:')} ${money(game.bank)}`
            : words.L('Out of chips', 'सारे चिप्स खत्म'),
          words.L(`Started with ${money(START)}`, `शुरुआत ${money(START)} से`),
          words.L(`Hands won ${record.win}, lost ${record.loss}`, `हाथ जीते ${record.win}, हारे ${record.loss}`),
        ],
      })}
      result="banner"
      wonTitle={`Cashed out with ${money(game.bank)}`}
      overTitle="Out of chips"
      message={
        cashed ? `You started with ${money(START)}.` : 'The house wins this time. Start again with a fresh bankroll.'
      }
      hud={[
        { label: 'Bank', value: money(game.bank), tone: 'accent' },
        { label: 'Won', value: record.win },
        { label: 'Lost', value: record.loss },
      ]}
      onRestart={restart}
      maxWidth={680}
      help={[
        ['Space', 'deal'],
        ['H', 'hit'],
        ['S', 'stand'],
        ['D', 'double'],
        ['P', 'split'],
      ]}
      toolbar={
        <div className="cards-actions">
          <button
            type="button"
            className="btn btn-sm"
            onClick={cashOut}
            disabled={!betting || ended || saved.offer || game.bank === START}
            title="Leave the table and record your bankroll"
          >
            <HandCoins size={14} aria-hidden="true" /> Cash out
          </button>
        </div>
      }
    >
      <div className="bj game-felt" data-split={game.hands.length > 1 || undefined}>
        <p className="bj-rules" aria-hidden="true">
          Blackjack pays 3 to 2 · Dealer stands on 17
        </p>
        <div className="bj-shoe" aria-hidden="true" title={`${game.shoe.length} cards in the shoe`}>
          <span />
          <span />
          <span />
        </div>

        <section className="bj-side" aria-label="Dealer">
          <div
            className="bj-cards"
            aria-label={dealerShown.map((card) => cardName(rankOf(card), suitOf(card))).join(', ')}
          >
            {game.dealer.map((card, index) => (
              <PlayingCard
                key={`${round}-d${index}`}
                className="bj-card"
                rank={rankOf(card)}
                suit={suitOf(card)}
                up={index !== 1 || game.revealed}
                style={delay(index * 2 + 1)}
              />
            ))}
            {!game.dealer.length ? <span className="game-card is-slot bj-slot" /> : null}
          </div>
          <p className="bj-label">
            Dealer
            {game.dealer.length ? (
              <span
                className="bj-total"
                data-tone={dealerNatural ? 'good' : cardsValue(dealerShown).total > 21 ? 'bad' : undefined}
              >
                {totalText(dealerShown, dealerNatural)}
              </span>
            ) : null}
          </p>
        </section>

        <p
          className="bj-msg"
          aria-live="polite"
          data-tone={game.phase === 'done' ? (net > 0 ? 'good' : net < 0 ? 'bad' : 'even') : undefined}
        >
          {message}
        </p>

        <section className="bj-hands" aria-label="Your hands">
          {game.hands.length ? (
            game.hands.map((item, index) => {
              const natural = handIsBlackjack(item, game.hands)
              const outcome = game.outcomes[index]
              const total = cardsValue(item.cards).total
              return (
                <div
                  key={index}
                  className="bj-hand"
                  data-active={(game.phase === 'player' && index === game.active && game.hands.length > 1) || undefined}
                  data-outcome={outcome}
                >
                  <div
                    className="bj-cards"
                    aria-label={item.cards.map((card) => cardName(rankOf(card), suitOf(card))).join(', ')}
                  >
                    {item.cards.map((card, at) => (
                      <PlayingCard
                        key={`${round}-${index}-${at}`}
                        className="bj-card"
                        rank={rankOf(card)}
                        suit={suitOf(card)}
                        style={at < 2 && index === 0 ? delay(at * 2) : undefined}
                      />
                    ))}
                  </div>
                  <p className="bj-label">
                    <span className="bj-total" data-tone={natural ? 'good' : total > 21 ? 'bad' : undefined}>
                      {totalText(item.cards, natural)}
                    </span>
                    <span className="bj-stake">
                      {money(item.bet)}
                      {item.doubled ? ' · doubled' : ''}
                    </span>
                  </p>
                  {outcome ? (
                    <span className="bj-outcome" data-outcome={outcome}>
                      {OUTCOME[outcome]}
                      {delta(outcome, item)
                        ? ` ${delta(outcome, item) > 0 ? '+' : '−'}${money(delta(outcome, item))}`
                        : ''}
                    </span>
                  ) : null}
                </div>
              )
            })
          ) : (
            <div className="bj-spot">
              <span className="bj-stack" data-empty={!stake || undefined}>
                {stake ? money(stake) : 'Bet'}
              </span>
            </div>
          )}
        </section>
        <Confetti fire={fire} />
      </div>

      <div className="bj-controls">
        {betting ? (
          <>
            <div className="bj-chips" role="group" aria-label="Add chips to your bet">
              {CHIPS.map((chip) => (
                <button
                  key={chip.value}
                  type="button"
                  className="bj-chip"
                  style={{ '--chip': chip.color } as CSSProperties}
                  disabled={ended || bet + chip.value > game.bank}
                  onClick={() => addChip(chip.value)}
                  aria-label={`Add ${money(chip.value)}`}
                >
                  {chip.value}
                </button>
              ))}
            </div>
            <div className="bj-buttons">
              <button
                type="button"
                className="btn"
                disabled={ended || !bet}
                onClick={() => {
                  setBet(0)
                  sfx('move')
                }}
              >
                Clear
              </button>
              <button
                type="button"
                className="btn btn-primary bj-deal"
                disabled={ended || stake < MIN_BET}
                onClick={deal}
              >
                {game.phase === 'done' ? 'Deal again' : 'Deal'} {stake >= MIN_BET ? money(stake) : ''}
              </button>
            </div>
          </>
        ) : (
          <div className="bj-buttons is-play">
            <button
              type="button"
              className="btn btn-primary"
              disabled={game.phase !== 'player'}
              onClick={() => act(hitBlackjack)}
            >
              Hit
            </button>
            <button
              type="button"
              className="btn"
              disabled={game.phase !== 'player'}
              onClick={() => act(standBlackjack, 'select')}
            >
              Stand
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canDouble(game)}
              onClick={() => act(doubleBlackjack, 'coin')}
              title={hand ? `Double to ${money(hand.bet * 2)} and take one card` : undefined}
            >
              Double
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canSplit(game)}
              onClick={() => act(splitBlackjack, 'coin')}
            >
              Split
            </button>
          </div>
        )}
      </div>
    </GameShell>
  )
}
