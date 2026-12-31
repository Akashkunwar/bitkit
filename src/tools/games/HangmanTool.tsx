import { useRef, useState, type CSSProperties } from 'react'
import {
  freshHangman,
  guessLetter,
  HANGMAN_CATEGORIES,
  HANGMAN_LIVES,
  HANGMAN_WORDS,
  lostHangman,
  wonHangman,
  type Hangman,
  type HangmanCategory,
} from '../../lib/games/hangman'
import { isHangmanKeep } from '../../lib/games/keep/words'
import { Confetti } from './cardsArt'
import { askFirst, GameShell, sfx, useGameWords, useKeys, useRecord, useSavedGame, useSetting } from './engine'

type Pick = HangmanCategory | 'any'

const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']

const PARTS = [
  <circle key="head" cx="140" cy="62" r="17" pathLength={1} />,
  <path key="body" d="M140 79 L140 134" pathLength={1} />,
  <path key="arm-l" d="M140 92 L118 116" pathLength={1} />,
  <path key="arm-r" d="M140 92 L162 116" pathLength={1} />,
  <path key="leg-l" d="M140 134 L122 168" pathLength={1} />,
  <path key="leg-r" d="M140 134 L158 168" pathLength={1} />,
]

function Gallows({ misses, lost, won }: { misses: number; lost: boolean; won: boolean }) {
  return (
    <svg className="hm-art" viewBox="0 0 200 210" role="img" aria-label={`${misses} of ${HANGMAN_LIVES} misses`}>
      <g className="hm-frame">
        <path d="M24 196 L112 196" />
        <path d="M54 196 L54 18 L140 18 L140 45" />
        <path d="M54 52 L88 18" />
      </g>
      <g className="hm-man" data-lost={lost || undefined} data-won={won || undefined}>
        {PARTS.slice(0, misses)}
        {misses > 0 ? (
          lost ? (
            <g className="hm-face">
              <path d="M132 56 l5 5 m0 -5 l-5 5 M143 56 l5 5 m0 -5 l-5 5" />
              <path d="M133 72 q7 -5 14 0" />
            </g>
          ) : (
            <g className="hm-face">
              <circle cx="134.5" cy="59" r="1.6" />
              <circle cx="145.5" cy="59" r="1.6" />
              <path d={won ? 'M133 67 q7 7 14 0' : 'M134 69 L146 69'} />
            </g>
          )
        ) : null}
      </g>
    </svg>
  )
}

export default function HangmanTool() {
  const [category, setCategory] = useSetting<Pick>('hangman', 'category', 'any')
  const [game, setGame] = useState<Hangman>(() => freshHangman(Math.random, category === 'any' ? undefined : category))
  const [round, setRound] = useState(0)
  const [streak, setStreak] = useSetting<number>('hangman', 'streak', 0)
  const [fire, setFire] = useState(0)
  const stageRef = useRef<HTMLDivElement>(null)
  const { record, add } = useRecord('hangman')

  const lost = lostHangman(game)
  const won = wonHangman(game)
  const over = lost || won
  const left = HANGMAN_LIVES - game.misses
  const words = useGameWords()
  const saved = useSavedGame({
    id: 'hangman',
    state: over || !game.guessed.length ? null : { word: game.word, category: game.category, guessed: game.guessed },
    on: game,
    valid: isHangmanKeep(HANGMAN_WORDS, HANGMAN_LIVES),
    load: (kept) => {
      setGame({
        word: kept.word,
        category: kept.category as HangmanCategory,
        guessed: kept.guessed,
        misses: kept.guessed.filter((letter) => !kept.word.includes(letter)).length,
      })
      setRound((value) => value + 1)
    },
    detail: (kept) =>
      `${kept.guessed.length} ${words.L(kept.guessed.length === 1 ? 'letter tried' : 'letters tried', 'अक्षर आज़माए')}`,
  })

  const restart = (pick: Pick = category) => {
    setGame(freshHangman(Math.random, pick === 'any' ? undefined : pick))
    setRound((value) => value + 1)
  }

  const guess = (letter: string) => {
    if (over || game.guessed.includes(letter)) return
    const next = guessLetter(game, letter)
    if (next === game) return
    setGame(next)
    const hit = next.misses === game.misses
    if (wonHangman(next)) {
      sfx('win')
      setFire((value) => value + 1)
      add('win')
      setStreak(streak + 1)
    } else if (lostHangman(next)) {
      sfx('lose')
      add('loss')
      setStreak(0)
    } else if (hit) sfx('coin', 1 + next.word.split('').filter((c) => c === letter).length * 0.08)
    else {
      sfx('hurt')
      stageRef.current?.animate?.(
        [
          { transform: 'translateX(0)' },
          { transform: 'translateX(-6px)' },
          { transform: 'translateX(6px)' },
          { transform: 'translateX(-3px)' },
          { transform: 'translateX(0)' },
        ],
        { duration: 320 },
      )
    }
  }

  useKeys((key, event) => {
    if (!/^[a-z]$/i.test(key)) return false
    event.stopPropagation()
    guess(key.toUpperCase())
    return true
  })

  const letters = game.word.split('')
  const status = won
    ? `Saved with ${left} ${left === 1 ? 'guess' : 'guesses'} to spare.`
    : lost
      ? `Out of guesses. The word was ${game.word}.`
      : `${left} wrong ${left === 1 ? 'guess' : 'guesses'} left.`

  return (
    <GameShell
      id="hangman"
      title="Hangman"
      lede="Guess the hidden word one letter at a time. Six wrong guesses and the figure is complete."
      phase={won ? 'won' : lost ? 'over' : 'playing'}
      score={won ? streak : 0}
      bestLabel="Best streak"
      saved={saved}
      share={() => ({
        mode: game.category,
        lines: [
          won
            ? words.L(
                `Got it with ${left} ${left === 1 ? 'guess' : 'guesses'} to spare`,
                `${left} मौके बचाकर सही बताया`,
              )
            : words.L('Not this time', 'इस बार नहीं'),
          won && streak > 1 ? `${words.L('Streak', 'सिलसिला')} ${streak}` : null,
        ],
        grid: [game.guessed.map((letter) => (game.word.includes(letter) ? '\u{1F7E9}' : '\u{1F7E5}')).join('')],
      })}
      result="banner"
      wonTitle="You got it"
      overTitle="Hanged"
      message={won ? `${game.word} · streak ${streak}` : `The word was ${game.word}.`}
      hud={[
        { label: 'Misses', value: `${game.misses}/${HANGMAN_LIVES}`, tone: game.misses >= 4 ? 'danger' : undefined },
        { label: 'Streak', value: streak, tone: 'accent' },
        { label: 'Won', value: record.win },
      ]}
      onRestart={() => restart()}
      maxWidth={560}
      help={[['A–Z', 'guess a letter']]}
      toolbar={
        <label className="field">
          <span>Category</span>
          <select
            className="text-input"
            value={category}
            onChange={(event) => {
              const next = event.target.value as Pick
              askFirst(() => {
                setCategory(next)
                restart(next)
              })
            }}
          >
            <option value="any">Any</option>
            {HANGMAN_CATEGORIES.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      }
    >
      <div className="hm">
        <div className="hm-top">
          <div className="hm-stage" ref={stageRef}>
            <Gallows misses={game.misses} lost={lost} won={won} />
          </div>
          <div className="hm-side">
            <p className="hm-cat">{game.category}</p>
            <div className="hm-lives" aria-hidden="true">
              {Array.from({ length: HANGMAN_LIVES }, (_, index) => (
                <i key={index} data-gone={index < game.misses || undefined} />
              ))}
            </div>
            <p className="hm-status" aria-live="polite">
              {status}
            </p>
          </div>
        </div>
        <p
          className="hm-word"
          style={{ '--n': letters.length } as CSSProperties}
          aria-label={
            over ? game.word : `Word: ${letters.map((c) => (game.guessed.includes(c) ? c : 'blank')).join(' ')}`
          }
        >
          {letters.map((char, index) => {
            const letter = char >= 'A' && char <= 'Z'
            const shown = !letter || game.guessed.includes(char)
            return (
              <span
                key={`${round}-${index}-${shown}`}
                className="hm-slot"
                data-gap={!letter || undefined}
                data-shown={(letter && shown) || undefined}
                data-missed={(letter && !shown && lost) || undefined}
                style={{ '--i': index } as CSSProperties}
              >
                {letter ? (shown || lost ? char : '') : char === ' ' ? '' : char}
              </span>
            )
          })}
        </p>
        <Confetti fire={fire} />
      </div>
      <div className="gs-keys hm-keys" aria-label="Letters" onMouseDown={(event) => event.preventDefault()}>
        {ROWS.map((row, r) => (
          <div key={r} className="gs-keyrow">
            {row.split('').map((letter) => {
              const tried = game.guessed.includes(letter)
              const state = tried ? (game.word.includes(letter) ? 'g' : 'b') : undefined
              return (
                <button
                  key={letter}
                  type="button"
                  className="gs-key"
                  data-state={state}
                  disabled={tried || over}
                  onClick={() => guess(letter)}
                  aria-label={tried ? `${letter}, ${state === 'g' ? 'in the word' : 'not in the word'}` : letter}
                >
                  {letter}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </GameShell>
  )
}
