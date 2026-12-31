import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Delete } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { isMasterKeep } from '../../lib/games/keep/cards'
import { freshMaster, guessMaster, MASTER_PEGS, masterLost, type Master } from '../../lib/games/master'
import { Confetti } from './cardsArt'
import {
  askFirst,
  GameShell,
  prefersReducedMotion,
  sfx,
  useGameWords,
  useKeys,
  useSavedGame,
  useSetting,
  usePrompt,
} from './engine'

const COLORS = [
  { name: 'red', value: '#ff5f52' },
  { name: 'yellow', value: '#ffd23f' },
  { name: 'green', value: '#8bd346' },
  { name: 'blue', value: '#4d8ff7' },
  { name: 'purple', value: '#b07cf5' },
  { name: 'orange', value: '#ff9a3c' },
  { name: 'cyan', value: '#4fe0e8' },
  { name: 'pink', value: '#f86fb5' },
]

type Slots = Array<number | null>

const empty = (): Slots => Array(MASTER_PEGS).fill(null)

function Peg({ color, size = 'md' }: { color: number | null; size?: 'md' | 'sm' }) {
  return (
    <span
      className="mm-peg"
      data-size={size}
      data-empty={color === null || undefined}
      data-n={color === null ? undefined : color + 1}
      style={color === null ? undefined : ({ '--c': COLORS[color].value } as CSSProperties)}
    />
  )
}

export default function MasterTool() {
  const say = usePrompt()
  const [colors, setColors] = useSetting<'6' | '8'>('master', 'colors', '6')
  const [dupes, setDupes] = useSetting<'yes' | 'no'>('master', 'duplicates', 'yes')
  const make = (c = colors, d = dupes) => freshMaster(Math.random, { colors: Number(c), duplicates: d === 'yes' })
  const [game, setGame] = useState<Master>(() => make())
  const [draft, setDraft] = useState<Slots>(empty)
  const [cursor, setCursor] = useState(0)
  const [round, setRound] = useState(0)
  const [fire, setFire] = useState(0)

  const lost = masterLost(game)
  const over = game.solved || lost
  const row = game.guesses.length
  const full = draft.every((peg) => peg !== null)
  const words = useGameWords()
  const saved = useSavedGame({
    id: `master.${colors}.${dupes}`,
    state: over || !row ? null : { game, draft },
    on: `${row}:${draft.join()}`,
    valid: isMasterKeep(Number(colors)),
    load: (kept) => {
      setGame(kept.game)
      setDraft(kept.draft)
      setCursor(Math.max(0, kept.draft.indexOf(null)))
      setRound((value) => value + 1)
    },
    detail: (kept) =>
      `${words.L('Guess', 'अंदाज़ा')} ${kept.game.guesses.length + 1} ${words.L('of', '/')} ${kept.game.rows}`,
  })

  const restart = (c = colors, d = dupes) => {
    setGame(make(c, d))
    setDraft(empty())
    setCursor(0)
    setRound((value) => value + 1)
  }

  const place = (color: number) => {
    if (over || color >= game.colors) return
    const next = draft.slice()
    next[cursor] = color
    setDraft(next)
    const after = [1, 2, 3, 4].map((step) => (cursor + step) % MASTER_PEGS).find((index) => next[index] === null)
    setCursor(after ?? Math.min(cursor + 1, MASTER_PEGS - 1))
    sfx('place', 0.9 + color * 0.05)
  }

  const clearSlot = (index: number) => {
    if (over) return
    if (draft[index] !== null) {
      const next = draft.slice()
      next[index] = null
      setDraft(next)
      sfx('move')
    }
    setCursor(index)
  }

  const erase = () => {
    if (over) return
    const filled = [3, 2, 1, 0].find((index) => draft[index] !== null)
    if (filled === undefined) return
    clearSlot(filled)
  }

  const submit = () => {
    if (over) return
    if (!full) {
      sfx('error')
      return
    }
    const next = guessMaster(game, draft as number[])
    if (next === game) return
    setGame(next)
    setDraft(empty())
    setCursor(0)
    const mark = next.guesses[next.guesses.length - 1]
    if (next.solved) {
      sfx('win')
      setFire((value) => value + 1)
    } else if (masterLost(next)) sfx('lose')
    else if (mark.exact + mark.color === 0) sfx('drop', 0.8)
    else sfx('score', 0.85 + mark.exact * 0.08)
  }

  useKeys((key, event) => {
    if (over) return false
    if (key === 'Enter' && (event.target as HTMLElement | null)?.closest?.('button')) return false
    const digit = Number(key)
    if (key.length === 1 && digit >= 1 && digit <= game.colors) place(digit - 1)
    else if (key === 'Backspace') erase()
    else if (key === 'Enter') submit()
    else if (key === 'ArrowLeft' || key === 'a' || key === 'A') setCursor((cursor + MASTER_PEGS - 1) % MASTER_PEGS)
    else if (key === 'ArrowRight' || key === 'd' || key === 'D') setCursor((cursor + 1) % MASTER_PEGS)
    else return false
    return true
  })

  // On phones the palette is docked over the board, so bring each new row out from under it.
  const activeRow = useRef<HTMLLIElement>(null)
  const palette = useRef<HTMLDivElement>(null)
  const seenRow = useRef(row)
  useEffect(() => {
    if (seenRow.current === row) return
    seenRow.current = row
    const line = activeRow.current?.getBoundingClientRect()
    const dock = palette.current?.getBoundingClientRect()
    if (!line || !dock) return
    const beside = dock.left >= line.right
    const floor = (beside ? window.innerHeight : Math.min(dock.top, window.innerHeight)) - line.height
    const ceiling = 72
    const by = line.bottom > floor ? line.bottom - floor : line.top < ceiling ? line.top - ceiling : 0
    if (by) window.scrollBy({ top: by, behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }, [row])

  const status = game.solved
    ? `Cracked in ${row} ${row === 1 ? 'guess' : 'guesses'}.`
    : lost
      ? 'Out of rows. The code is shown at the top.'
      : full
        ? say(
            ['Ready. Press Check.', 'तैयार। Check दबाएँ।'],
            ['Ready. Press Check or Enter.', 'तैयार। Check या Enter दबाएँ।'],
          )
        : `Guess ${row + 1} of ${game.rows}. Fill four holes.`

  return (
    <GameShell
      id="master"
      title="Code Breaker"
      lede="Crack the hidden four-colour code in ten guesses. Each guess earns a lime peg for a right colour in the right hole and a white peg for a right colour in the wrong hole."
      phase={game.solved ? 'won' : lost ? 'over' : 'playing'}
      score={row}
      bestMode="low"
      bestLabel="Fewest guesses"
      saved={saved}
      share={() => ({
        lines: [
          game.solved
            ? words.L(`Cracked in ${row} of ${game.rows}`, `${game.rows} में से ${row} अंदाज़ों में खुला`)
            : words.L('Not cracked', 'नहीं खुला'),
        ],
        // Green for a peg in the right hole, white for the right colour elsewhere. No colours, so nothing is given away.
        grid: game.guesses.map(
          (guess) =>
            '\u{1F7E2}'.repeat(guess.exact) +
            '\u26AA'.repeat(guess.color) +
            '\u26AB'.repeat(MASTER_PEGS - guess.exact - guess.color),
        ),
      })}
      result="banner"
      wonTitle="Code cracked"
      overTitle="The code holds"
      message={game.solved ? `${row} ${row === 1 ? 'guess' : 'guesses'}.` : undefined}
      hud={[{ label: 'Guess', value: `${Math.min(row + (over ? 0 : 1), game.rows)}/${game.rows}`, tone: 'accent' }]}
      onRestart={() => restart()}
      maxWidth={640}
      help={[
        [`1–${game.colors}`, 'place a colour'],
        ['← →', 'move'],
        ['Backspace', 'remove'],
        ['Enter', 'check'],
      ]}
      toolbar={
        <>
          <Segmented
            label="Colours"
            value={colors}
            onChange={(value) =>
              askFirst(
                () => {
                  setColors(value)
                  restart(value, dupes)
                },
                // Each kind of code keeps an unfinished game of its own.
                { lost: value === colors },
              )
            }
            options={[
              { value: '6', label: '6' },
              { value: '8', label: '8' },
            ]}
          />
          <Segmented
            label="Repeats"
            value={dupes}
            onChange={(value) =>
              askFirst(
                () => {
                  setDupes(value)
                  restart(colors, value)
                },
                { lost: value === dupes },
              )
            }
            options={[
              { value: 'yes', label: 'Allowed' },
              { value: 'no', label: 'None' },
            ]}
          />
        </>
      }
    >
      <div className="mm-wrap">
        <div className="mm-layout">
          <div className="mm">
            <div className="mm-secret" data-open={over || undefined} aria-label={over ? 'The code' : 'Hidden code'}>
              {game.secret.map((peg, index) => (
                <span key={`${round}-${index}`} className="mm-cover" style={{ '--i': index } as CSSProperties}>
                  {over ? <Peg color={peg} /> : <span className="mm-q">?</span>}
                </span>
              ))}
            </div>
            <ol className="mm-rows">
              {Array.from({ length: game.rows }, (_, r) => {
                const guess = game.guesses[r]
                const active = r === row && !over
                const pegs: Slots = guess ? guess.pegs : active ? draft : empty()
                const keys = guess
                  ? [...Array(guess.exact).fill('x'), ...Array(guess.color).fill('c'), ...Array(4).fill('')].slice(0, 4)
                  : ['', '', '', '']
                return (
                  <li
                    key={`${round}-${r}`}
                    ref={active ? activeRow : undefined}
                    className="mm-row"
                    data-active={active || undefined}
                    data-done={!!guess || undefined}
                    data-win={(guess && guess.exact === MASTER_PEGS) || undefined}
                  >
                    <span className="mm-num">{r + 1}</span>
                    <span className="mm-holes">
                      {pegs.map((peg, index) =>
                        active ? (
                          <button
                            key={index}
                            type="button"
                            className="mm-hole"
                            data-cursor={index === cursor || undefined}
                            onClick={() => clearSlot(index)}
                            aria-label={`Hole ${index + 1}: ${peg === null ? 'empty' : COLORS[peg].name}`}
                          >
                            <Peg color={peg} />
                          </button>
                        ) : (
                          <span
                            key={index}
                            className="mm-hole"
                            aria-label={peg === null ? undefined : COLORS[peg].name}
                            role={peg === null ? undefined : 'img'}
                          >
                            <Peg color={peg} />
                          </span>
                        ),
                      )}
                    </span>
                    <span
                      className="mm-keys"
                      role={guess ? 'img' : undefined}
                      aria-label={guess ? `${guess.exact} exact, ${guess.color} right colour wrong place` : undefined}
                    >
                      {keys.map((key, index) => (
                        <i key={index} data-k={key || undefined} style={{ '--i': index } as CSSProperties} />
                      ))}
                    </span>
                  </li>
                )
              })}
            </ol>
            <p className="game-status mm-status" aria-live="polite">
              {status}
            </p>
            <Confetti fire={fire} />
          </div>
          <div ref={palette} className="mm-palette" style={{ '--n': game.colors } as CSSProperties}>
            <div className="mm-swatches" role="group" aria-label="Colours">
              {COLORS.slice(0, game.colors).map((color, index) => (
                <button
                  key={color.name}
                  type="button"
                  className="mm-swatch"
                  disabled={over}
                  style={{ '--c': color.value } as CSSProperties}
                  onClick={() => place(index)}
                  aria-label={`${color.name} (${index + 1})`}
                >
                  <span>{index + 1}</span>
                </button>
              ))}
            </div>
            <div className="mm-actions">
              <button
                type="button"
                className="btn mm-del"
                onClick={erase}
                disabled={over}
                aria-label="Remove the last peg"
              >
                <Delete size={17} aria-hidden="true" />
              </button>
              <button type="button" className="btn btn-primary mm-check" onClick={submit} disabled={over || !full}>
                Check
              </button>
            </div>
          </div>
        </div>
      </div>
    </GameShell>
  )
}
