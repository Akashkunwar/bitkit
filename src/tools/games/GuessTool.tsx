import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Delete } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import {
  dailyWord,
  dayNumber,
  freshGuess,
  GUESS_ROWS,
  guessFor,
  isGuessWord,
  letterStates,
  markGuess,
  submitGuess,
  type Guess,
  type Mark,
} from '../../lib/games/guess'
import { isGuessKeep } from '../../lib/games/keep/words'
import { Confetti } from './cardsArt'
import {
  GameShell,
  sfx,
  useDailyLabel,
  useGameWords,
  useInterval,
  useKeys,
  useSavedGame,
  useSetting,
  useSafeColours,
} from './engine'

type Mode = 'daily' | 'free'
type Stats = { played: number; wins: number; streak: number; best: number; dist: number[] }
type Saved = { day: number; guesses: string[] }

const STEP = 260
const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
const PRAISE = ['Genius', 'Magnificent', 'Impressive', 'Splendid', 'Great', 'Phew']
const EMPTY_STATS: Stats = { played: 0, wins: 0, streak: 0, best: 0, dist: [0, 0, 0, 0, 0, 0] }
const MARK_NAME: Record<Mark, string> = { g: 'correct', y: 'in the word, wrong spot', b: 'not in the word' }

const replay = (word: string, guesses: string[]) => guesses.reduce(submitGuess, guessFor(word))

function restore(saved: Saved, day: number): Guess {
  return replay(dailyWord(day), saved.day === day && Array.isArray(saved.guesses) ? saved.guesses : [])
}

function untilMidnight(now: Date) {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  const s = Math.max(0, Math.floor((next.getTime() - now.getTime()) / 1000))
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

const SQUARES = { g: '\u{1F7E9}', y: '\u{1F7E8}', b: '\u2B1B' }
/** Orange and blue, as on the board with colour-blind friendly colours. */
const SAFE_SQUARES = { g: '\u{1F7E7}', y: '\u{1F7E6}', b: '\u2B1B' }

export default function GuessTool() {
  const safe = useSafeColours()
  const [mode, setMode] = useSetting<Mode>('guess', 'mode', 'daily')
  const [dailySaved, setDailySaved] = useSetting<Saved>('guess', 'daily', { day: -1, guesses: [] })
  const [dailyStats, setDailyStats] = useSetting<Stats>('guess', 'stats.daily', EMPTY_STATS)
  const [freeStats, setFreeStats] = useSetting<Stats>('guess', 'stats.free', EMPTY_STATS)
  const [day, setDay] = useState(() => dayNumber(new Date()))
  const [games, setGames] = useState<Record<Mode, Guess>>(() => ({
    daily: restore(dailySaved, dayNumber(new Date())),
    free: freshGuess(Math.random),
  }))
  const [typed, setTyped] = useState('')
  const [reveal, setReveal] = useState<{ mode: Mode; row: number } | null>(null)
  const [toast, setToast] = useState<{ text: string; id: number } | null>(null)
  const [shake, setShake] = useState({ row: -1, n: 0 })
  const [fire, setFire] = useState(0)
  const [clock, setClock] = useState(() => untilMidnight(new Date()))
  const timers = useRef<number[]>([])

  const game = games[mode]
  const stats = mode === 'daily' ? dailyStats : freeStats
  const revealing = reveal?.mode === mode
  const settledRows = revealing ? reveal.row : game.guesses.length
  const keys = letterStates(game.guesses.slice(0, settledRows), game.word)
  const finished = !!game.status && !revealing
  const row = game.guesses.length
  const words = useGameWords()
  const dayLabel = useDailyLabel(day)
  // The daily word keeps its own guesses; this looks after the unlimited game.
  const saved = useSavedGame({
    id: 'guess.free',
    state:
      games.free.status || !games.free.guesses.length ? null : { word: games.free.word, guesses: games.free.guesses },
    on: games.free,
    valid: isGuessKeep(isGuessWord, GUESS_ROWS),
    load: (kept) => setGames((current) => ({ ...current, free: replay(kept.word, kept.guesses) })),
    detail: (kept) => `${words.L('Guess', 'अंदाज़ा')} ${kept.guesses.length + 1}/${GUESS_ROWS}`,
  })

  useEffect(() => () => timers.current.forEach((id) => window.clearTimeout(id)), [])

  useEffect(() => {
    if (!toast) return
    const id = window.setTimeout(() => setToast(null), toast.text.length > 14 ? 2600 : 1500)
    return () => window.clearTimeout(id)
  }, [toast])

  useInterval(() => {
    const now = new Date()
    setClock(untilMidnight(now))
    const today = dayNumber(now)
    if (today !== day) {
      setDay(today)
      setGames((current) => ({ ...current, daily: restore({ day: -1, guesses: [] }, today) }))
    }
  }, 1000)

  const later = (ms: number, run: () => void) => {
    timers.current.push(window.setTimeout(run, ms))
  }

  const say = (text: string) => setToast({ text, id: Date.now() })

  const record = (next: Guess, which: Mode) => {
    const update = (current: Stats): Stats => {
      const win = next.status === 'win'
      const dist = current.dist.slice()
      if (win) dist[next.guesses.length - 1] += 1
      const streak = win ? current.streak + 1 : 0
      return {
        played: current.played + 1,
        wins: current.wins + (win ? 1 : 0),
        streak,
        best: Math.max(current.best, streak),
        dist,
      }
    }
    if (which === 'daily') setDailyStats(update(dailyStats))
    else setFreeStats(update(freeStats))
  }

  const submit = () => {
    if (game.status || revealing) return
    const next = submitGuess(game, typed)
    if (next.note) {
      say(next.note)
      setShake((value) => ({ row, n: value.n + 1 }))
      sfx('error')
      return
    }
    const which = mode
    setGames((current) => ({ ...current, [which]: next }))
    setTyped('')
    setReveal({ mode: which, row: row })
    if (which === 'daily') setDailySaved({ day, guesses: next.guesses })
    if (next.status) record(next, which)
    const marks = markGuess(typed.toUpperCase(), next.word)
    marks.forEach((mark, index) =>
      later(index * STEP + STEP / 2, () =>
        sfx(mark === 'g' ? 'coin' : mark === 'y' ? 'blip' : 'flip', 1 + index * 0.05),
      ),
    )
    later(5 * STEP + 260, () => {
      setReveal((current) => (current?.mode === which ? null : current))
      if (next.status === 'win') {
        say(PRAISE[next.guesses.length - 1])
        sfx('win')
        setFire((value) => value + 1)
      } else if (next.status === 'lose') {
        say(next.word)
        sfx('lose')
      }
    })
  }

  const type = (letter: string) => {
    if (game.status || revealing || typed.length >= 5) return
    setTyped(typed + letter)
    sfx('tick', 1.3)
  }

  const erase = () => {
    if (game.status || revealing || !typed) return
    setTyped(typed.slice(0, -1))
    sfx('move')
  }

  useKeys((key, event) => {
    if (key === 'Enter') {
      if ((event.target as HTMLElement | null)?.closest?.('button')) return false
      submit()
    } else if (key === 'Backspace') erase()
    else if (/^[a-z]$/i.test(key)) {
      event.stopPropagation()
      type(key.toUpperCase())
    } else return false
    return true
  })

  // A focused button would swallow Enter, so give the keyboard back to the game.
  const release = () => (document.activeElement as HTMLElement | null)?.blur?.()

  const switchMode = (next: Mode) => {
    release()
    if (next === mode) return
    setMode(next)
    setTyped('')
  }

  const restart = () => {
    release()
    setGames((current) => ({ ...current, free: freshGuess(Math.random) }))
    setTyped('')
    setReveal((current) => (current?.mode === 'free' ? null : current))
    if (mode !== 'free') setMode('free')
  }

  const winRate = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0
  const most = Math.max(1, ...stats.dist)
  const phase = finished ? (game.status === 'win' ? 'won' : 'over') : 'playing'

  return (
    <GameShell
      id={`guess.${mode}`}
      title="Five Letters"
      lede="Guess the five-letter word in six tries. Green is the right letter in the right spot, amber is in the word but elsewhere."
      phase={phase}
      bestMode="none"
      saved={mode === 'free' ? saved : undefined}
      share={() => ({
        mode: mode === 'daily' ? words.join(words.L('Daily', 'रोज़ का'), dayLabel) : undefined,
        lines: [`${game.status === 'win' ? row : 'X'}/${GUESS_ROWS}`],
        grid: game.guesses.map((guess) =>
          markGuess(guess, game.word)
            .map((mark) => (safe ? SAFE_SQUARES : SQUARES)[mark])
            .join(''),
        ),
      })}
      result="banner"
      wonTitle={`Solved in ${game.guesses.length}`}
      overTitle={`The word was ${game.word}`}
      message={
        mode === 'daily'
          ? `Next daily word in ${clock}. Play again for an unlimited word.`
          : game.status === 'win'
            ? PRAISE[game.guesses.length - 1]
            : undefined
      }
      hud={[
        { label: 'Guess', value: `${Math.min(row + (game.status ? 0 : 1), GUESS_ROWS)}/${GUESS_ROWS}` },
        { label: 'Streak', value: stats.streak, tone: 'accent' },
      ]}
      onRestart={restart}
      restartKeeps={mode === 'daily'}
      maxWidth={460}
      help={[
        ['A–Z', 'type'],
        ['Enter', 'guess'],
        ['Backspace', 'delete'],
      ]}
      toolbar={
        <Segmented
          label="Puzzle"
          value={mode}
          onChange={switchMode}
          options={[
            { value: 'daily', label: words.L('Daily', 'रोज़ का') },
            { value: 'free', label: words.L('Unlimited', 'जितने चाहें') },
          ]}
        />
      }
      aside={
        <div className="game-panel gs-stats">
          <span>
            {mode === 'daily'
              ? words.L('Daily statistics', 'रोज़ के आँकड़े')
              : words.L('Unlimited statistics', 'जितने चाहें वाले आँकड़े')}
          </span>
          <dl className="gs-numbers">
            <div>
              <dt>Played</dt>
              <dd>{stats.played}</dd>
            </div>
            <div>
              <dt>Win %</dt>
              <dd>{winRate}</dd>
            </div>
            <div>
              <dt>Streak</dt>
              <dd>{stats.streak}</dd>
            </div>
            <div>
              <dt>Max</dt>
              <dd>{stats.best}</dd>
            </div>
          </dl>
          <span>Guess distribution</span>
          <ol className="gs-dist">
            {stats.dist.map((count, index) => (
              <li key={index} data-now={(finished && game.status === 'win' && row === index + 1) || undefined}>
                <b>{index + 1}</b>
                <i style={{ '--w': `${Math.max(7, (count / most) * 100)}%` } as CSSProperties}>{count}</i>
              </li>
            ))}
          </ol>
          {mode === 'daily' && finished ? <p className="gs-next">Next word in {clock}</p> : null}
        </div>
      }
    >
      <div className="gs">
        {toast ? (
          <p key={toast.id} className="gs-toast" role="status">
            {toast.text}
          </p>
        ) : null}
        <div className="gs-grid" role="grid" aria-label="Guesses">
          {Array.from({ length: GUESS_ROWS }, (_, r) => {
            const word = r < row ? game.guesses[r] : r === row ? typed.toUpperCase() : ''
            const marks = r < row ? markGuess(word, game.word) : null
            const animating = revealing && reveal.row === r
            const won = finished && game.status === 'win' && r === row - 1
            return (
              <div
                key={`${mode}-${r}-${r === shake.row ? shake.n : 0}`}
                className="gs-row"
                role="row"
                data-shake={(r === row && r === shake.row) || undefined}
                data-win={won || undefined}
              >
                {Array.from({ length: 5 }, (_, i) => {
                  const letter = word[i] ?? ''
                  const state = marks ? marks[i] : letter ? 'typed' : 'empty'
                  return (
                    <span
                      key={`${i}-${letter}`}
                      className="gs-tile"
                      role="gridcell"
                      data-state={state}
                      data-reveal={animating || undefined}
                      style={{ '--i': i } as CSSProperties}
                      aria-label={letter ? `${letter}${marks ? `, ${MARK_NAME[marks[i]]}` : ''}` : 'empty'}
                    >
                      {letter}
                    </span>
                  )
                })}
              </div>
            )
          })}
        </div>
        {safe ? (
          <p className="gs-marks">
            <span>
              <i data-state="g" aria-hidden="true" /> {words.L('Right place', 'सही जगह')}
            </span>
            <span>
              <i data-state="y" aria-hidden="true" /> {words.L('In the word, elsewhere', 'शब्द में है, जगह और')}
            </span>
          </p>
        ) : null}
        <Confetti fire={fire} />
      </div>
      <div className="gs-keys" aria-label="Keyboard" onMouseDown={(event) => event.preventDefault()}>
        {ROWS.map((letters, r) => (
          <div key={r} className="gs-keyrow">
            {r === 2 ? (
              <button type="button" className="gs-key is-wide" onClick={submit} disabled={!!game.status}>
                Enter
              </button>
            ) : null}
            {letters.split('').map((letter) => (
              <button
                key={letter}
                type="button"
                className="gs-key"
                data-state={keys[letter]}
                onClick={() => type(letter)}
                disabled={!!game.status}
                aria-label={keys[letter] ? `${letter}, ${MARK_NAME[keys[letter]]}` : letter}
              >
                {letter}
              </button>
            ))}
            {r === 2 ? (
              <button
                type="button"
                className="gs-key is-wide"
                onClick={erase}
                disabled={!!game.status}
                aria-label="Delete letter"
              >
                <Delete size={18} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        ))}
      </div>
    </GameShell>
  )
}
