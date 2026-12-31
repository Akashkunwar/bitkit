import { useEffect, useState, type CSSProperties } from 'react'
import { Dices } from 'lucide-react'
import {
  allowedCats,
  freshYacht,
  hasRolled,
  holdYacht,
  isYacht,
  LOWER_CATS,
  rollYacht,
  takeYacht,
  UPPER_BONUS,
  UPPER_CATS,
  UPPER_TARGET,
  upperSum,
  YACHT_BONUS,
  yachtScore,
  yachtTotal,
  type Yacht,
  type YachtCat,
} from '../../lib/games/yacht'
import { isYachtKeep } from '../../lib/games/keep/cards'
import { shareBar } from '../../lib/games/share'
import { Confetti } from './cardsArt'
import { GameShell, sfx, useGameWords, useKeys, useSavedGame } from './engine'

const NAMES: Record<YachtCat, string> = {
  '1': 'Ones',
  '2': 'Twos',
  '3': 'Threes',
  '4': 'Fours',
  '5': 'Fives',
  '6': 'Sixes',
  '3k': 'Three of a kind',
  '4k': 'Four of a kind',
  full: 'Full house',
  small: 'Small straight',
  large: 'Large straight',
  yacht: 'Yacht',
  chance: 'Chance',
}

/** Shorter names for the narrow two-column scorecard on phones. */
const SHORT: Partial<Record<YachtCat, string>> = {
  '3k': '3 of a kind',
  '4k': '4 of a kind',
  small: 'Sm. straight',
  large: 'Lg. straight',
}

const RULES: Record<YachtCat, string> = {
  '1': 'Count ones',
  '2': 'Count twos',
  '3': 'Count threes',
  '4': 'Count fours',
  '5': 'Count fives',
  '6': 'Count sixes',
  '3k': 'Total of all dice',
  '4k': 'Total of all dice',
  full: '25',
  small: '30',
  large: '40',
  yacht: '50',
  chance: 'Total of all dice',
}

const PIPS: Record<number, number[]> = {
  1: [4],
  2: [2, 6],
  3: [2, 4, 6],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
}

function Die({ value }: { value: number }) {
  const on = PIPS[value] ?? []
  return (
    <span className="yd-face" aria-hidden="true">
      {Array.from({ length: 9 }, (_, index) => (
        <i key={index} data-on={on.includes(index) || undefined} />
      ))}
    </span>
  )
}

const random = () => Math.random()

export default function YachtTool() {
  const [game, setGame] = useState<Yacht>(freshYacht)
  const [pending, setPending] = useState<Yacht | null>(null)
  const [shown, setShown] = useState<number[] | null>(null)
  const [last, setLast] = useState<YachtCat | null>(null)
  const [fire, setFire] = useState(0)

  const rolling = !!pending
  const rolled = hasRolled(game) && !rolling
  const allowed = rolled ? allowedCats(game) : []
  const total = yachtTotal(game.taken, game.bonus)
  const upper = upperSum(game.taken)
  const turn = Math.min(13, Object.keys(game.taken).length + 1)
  const previews = new Map(allowed.map((cat) => [cat, yachtScore(game.dice, cat, game.taken)]))
  const top = Math.max(0, ...previews.values())
  const words = useGameWords()
  // A roll counts from the moment it is thrown, so leaving while the dice tumble does not undo it.
  const now = pending ?? game
  const saved = useSavedGame({
    id: 'yacht',
    state: now.done || (now.rolls === 3 && !Object.keys(now.taken).length) ? null : now,
    on: now,
    valid: isYachtKeep,
    load: (kept) => {
      setGame(kept)
      setPending(null)
      setShown(null)
      setLast(null)
    },
    detail: (kept) =>
      words.join(
        `${words.L('Turn', 'बारी')} ${Object.keys(kept.taken).length + 1}/13`,
        `${words.L('Score', 'स्कोर')} ${yachtTotal(kept.taken, kept.bonus)}`,
      ),
  })

  // Tumble the loose dice for a moment before they settle.
  useEffect(() => {
    if (!pending) return
    let frames = 0
    const id = window.setInterval(() => {
      frames += 1
      if (frames >= 7) {
        window.clearInterval(id)
        setGame(pending)
        setPending(null)
        setShown(null)
        sfx('drop')
        if (isYacht(pending.dice)) {
          sfx('win')
          setFire((value) => value + 1)
        }
        return
      }
      setShown(pending.dice.map((die, index) => (pending.held[index] ? die : 1 + Math.floor(Math.random() * 6))))
      sfx('tick', 0.8 + Math.random() * 0.5)
    }, 65)
    return () => window.clearInterval(id)
  }, [pending])

  const roll = () => {
    if (rolling || game.rolls <= 0 || game.done) return
    setPending(rollYacht(game, random))
    setLast(null)
  }

  const hold = (index: number) => {
    if (!rolled || game.rolls === 0) return
    setGame(holdYacht(game, index))
    sfx('select', game.held[index] ? 0.8 : 1.1)
  }

  const score = (cat: YachtCat) => {
    if (!allowed.includes(cat)) return
    const next = takeYacht(game, cat)
    const points = previews.get(cat) ?? 0
    const extra = isYacht(game.dice) && game.taken.yacht === 50
    setGame(next)
    setLast(cat)
    if (next.done) {
      sfx('win')
      setFire((value) => value + 1)
    } else if (extra) sfx('power')
    else if (points > 0) sfx('score', 0.9 + Math.min(points, 50) / 100)
    else sfx('drop', 0.7)
  }

  const restart = () => {
    setGame(freshYacht())
    setPending(null)
    setShown(null)
    setLast(null)
  }

  useKeys((key, event) => {
    if (game.done) return false
    const onButton = (event.target as HTMLElement | null)?.closest?.('button')
    if (key >= '1' && key <= '5') hold(Number(key) - 1)
    else if (key === 'r' || key === 'R' || (key === ' ' && !onButton)) roll()
    else return false
    return true
  })

  const dice = shown ?? (pending ? pending.dice : game.dice)
  const rollLabel = game.done
    ? 'Game over'
    : game.rolls === 3
      ? 'Roll the dice'
      : game.rolls === 0
        ? 'No rolls left'
        : `Roll again`

  const row = (cat: YachtCat) => {
    const value = game.taken[cat]
    const preview = previews.get(cat)
    const open = value === undefined
    return (
      <tr key={cat} data-open={open || undefined} data-last={cat === last || undefined}>
        <th scope="row">
          <button
            type="button"
            className="ys-pick"
            disabled={!allowed.includes(cat)}
            onClick={() => score(cat)}
            data-best={(preview !== undefined && preview > 0 && preview === top) || undefined}
            aria-label={
              open
                ? `${NAMES[cat]}${preview !== undefined ? `, score ${preview}` : ''}`
                : `${NAMES[cat]}, scored ${value}`
            }
          >
            <span className="ys-name" data-short={SHORT[cat]}>
              <span>{NAMES[cat]}</span>
            </span>
            <small>{RULES[cat]}</small>
          </button>
        </th>
        <td>
          {open ? (
            preview !== undefined ? (
              <span className="ys-preview" data-zero={preview === 0 || undefined}>
                {preview}
              </span>
            ) : null
          ) : (
            value
          )}
        </td>
      </tr>
    )
  }

  return (
    <GameShell
      id="yacht"
      title="Yacht Dice"
      lede="Roll five dice up to three times a turn, holding the ones you want, then score them in one of thirteen boxes."
      phase={game.done ? 'won' : 'playing'}
      score={total}
      saved={saved}
      share={() => ({
        lines: [
          `${words.L('Score', 'स्कोर')} ${total}`,
          `${words.L('Upper section', 'ऊपर का हिस्सा')} ${upper}/${UPPER_TARGET}`,
          game.taken.yacht === 50 ? words.L('Rolled a yacht', 'पाँचों पासे एक जैसे आए') : null,
        ],
        grid: [shareBar(upper, UPPER_TARGET)],
      })}
      result="banner"
      wonTitle={`Final score ${total}`}
      message={
        upper >= UPPER_TARGET ? `Upper bonus earned.${game.bonus ? ` ${game.bonus} yacht bonus.` : ''}` : undefined
      }
      hud={[
        { label: 'Score', value: total, tone: 'accent' },
        { label: 'Turn', value: `${turn}/13` },
      ]}
      onRestart={restart}
      maxWidth={720}
      help={[
        ['Space R', 'roll'],
        ['1–5', 'hold a die'],
      ]}
    >
      <div className="yt game-felt">
        <div className="yt-dice" role="group" aria-label="Dice">
          {dice.map((value, index) => {
            const held = game.held[index]
            const tumbling = rolling && !held
            return (
              <button
                key={index}
                type="button"
                className="yd"
                data-held={held || undefined}
                data-blank={!value || undefined}
                data-tumble={tumbling || undefined}
                style={{ '--i': index } as CSSProperties}
                disabled={!rolled || game.rolls === 0}
                onClick={() => hold(index)}
                aria-pressed={held}
                aria-label={
                  value ? `Die ${index + 1}: ${value}${held ? ', held' : ''}` : `Die ${index + 1}, not rolled`
                }
              >
                <Die value={value} />
                <span className="yd-tag">{held ? 'Held' : ''}</span>
              </button>
            )
          })}
        </div>
        <div className="yt-bar">
          <div className="yt-rolls" aria-label={`${game.rolls} rolls left`}>
            {[0, 1, 2].map((index) => (
              <i key={index} data-on={index < game.rolls || undefined} />
            ))}
          </div>
          <button
            type="button"
            className="btn btn-primary btn-lg yt-roll"
            onClick={roll}
            disabled={rolling || game.rolls === 0 || game.done}
          >
            <Dices size={18} aria-hidden="true" /> {rollLabel}
          </button>
        </div>
        <p className="yt-hint" aria-live="polite">
          {game.done
            ? 'All thirteen boxes are filled.'
            : !rolled
              ? `Turn ${turn} of 13.`
              : isYacht(game.dice) && game.taken.yacht !== undefined
                ? game.taken.yacht === 50
                  ? `Another yacht: +${YACHT_BONUS} when you score it.`
                  : 'Another yacht. It plays as a joker.'
                : game.rolls
                  ? 'Tap dice to hold them, roll again, or pick a box to score.'
                  : 'Pick a box to score.'}
        </p>
        <Confetti fire={fire} />
      </div>
      <div className="ys-card">
        <table className="ys" aria-label="Upper section">
          <tbody>
            {UPPER_CATS.map(row)}
            <tr className="ys-sub">
              <th scope="row">
                Bonus{' '}
                <small>
                  +{UPPER_BONUS} at {UPPER_TARGET}
                </small>
              </th>
              <td>
                {upper >= UPPER_TARGET ? (
                  <span className="ys-got">+{UPPER_BONUS}</span>
                ) : (
                  <span className="ys-meter" style={{ '--p': upper / UPPER_TARGET } as CSSProperties}>
                    {upper}/{UPPER_TARGET}
                  </span>
                )}
              </td>
            </tr>
          </tbody>
        </table>
        <table className="ys" aria-label="Lower section">
          <tbody>
            {LOWER_CATS.map(row)}
            <tr className="ys-sub">
              <th scope="row">
                Bonus <small>+{YACHT_BONUS} per yacht</small>
              </th>
              <td>{game.bonus ? <span className="ys-got">+{game.bonus * YACHT_BONUS}</span> : '—'}</td>
            </tr>
          </tbody>
        </table>
        <p className="ys-total">
          <span>Total</span>
          <strong>{total}</strong>
        </p>
      </div>
    </GameShell>
  )
}
