import { levelName } from '../../../lib/games/roster'
import { useI18n } from '../../../lib/i18n'
import { formatTime } from './loop'

/** The few words games share, in both languages: level names, counts and times for results and saved games. */
export function useGameWords() {
  const { language } = useI18n()
  const hi = language === 'hi'
  const L = (en: string, hindi: string) => (hi ? hindi : en)
  return {
    L,
    /** The name of a level, from its game id: `sudoku.easy` is "Easy". */
    level: (id: string) => levelName(id)?.[hi ? 1 : 0] ?? '',
    moves: (count: number) =>
      hi ? `${count} ${count === 1 ? 'चाल' : 'चालें'}` : `${count} ${count === 1 ? 'move' : 'moves'}`,
    hints: (count: number) => (hi ? `${count} संकेत` : `${count} ${count === 1 ? 'hint' : 'hints'}`),
    time: (seconds: number) => `${hi ? 'समय' : 'Time'} ${formatTime(seconds)}`,
    /** "3 days in a row", or nothing for a single day. */
    daysRunning: (days: number) => (days < 2 ? '' : hi ? `लगातार ${days} दिन` : `${days} days in a row`),
    /** Joins the parts that apply: "Easy, 12 moves, Time 3:10". */
    join: (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(', '),
    /** Each part that applies as its own sentence: "Daily 23 Dec. Easy in 3:12." */
    sentences: (...parts: (string | false | null | undefined)[]) =>
      parts
        .filter(Boolean)
        .map((part) => `${part}${hi ? '।' : '.'}`)
        .join(' '),
  }
}

export type GameWords = ReturnType<typeof useGameWords>
