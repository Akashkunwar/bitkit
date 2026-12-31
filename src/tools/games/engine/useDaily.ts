import { useCallback, useEffect, useState } from 'react'
import { useI18n } from '../../../lib/i18n'
import { useQueryMode } from '../../../lib/useQueryMode'
import { dailyStreak, dayNumber, dayParts, finishDay, readDailyLog, type DailyLog } from '../../../lib/games/daily'
import { erase, read, storedKeys, write } from './store'
import { dateLocale } from '../../../lib/numberStyle'

/** Unfinished days older than this are dropped; finished ones stay in the log. */
const UNFINISHED_KEPT = 31

export type Daily = {
  /** The daily board is being played, not a free one. */
  on: boolean
  /** The day being played. */
  day: number
  today: number
  log: DailyLog
  streak: number
  /** Plays one day's board. */
  play: (day: number) => void
  /** Back to free play. */
  leave: () => void
  /** Marks the day being played as finished, with its time. */
  finish: (seconds: number) => void
  /** Names the board on screen: `free` when playing freely, else the day. Use it for the save and to deal again when it changes. */
  slot: (free: string) => string
}

const MODES = ['free', 'daily'] as const

/**
 * The daily challenge of one game: which day is open, which are finished, and
 * `?mode=daily` in the address so a link opens today's board. Build the board
 * with `dailySeed(game, day)` from src/lib/games/daily.ts.
 */
export function useDaily(game: string): Daily {
  const key = `${game}.daily.log`
  const [mode, setMode] = useQueryMode<(typeof MODES)[number]>(MODES, 'free')
  const [today, setToday] = useState(() => dayNumber(new Date()))
  const [day, setDay] = useState(today)
  const [log, setLog] = useState<DailyLog>(() => readDailyLog(read<unknown>(key, null)))

  // A tab left open overnight finds the new day when it is looked at again.
  useEffect(() => {
    const check = () => setToday(dayNumber(new Date()))
    const timer = window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])

  useEffect(() => {
    const oldest = dayNumber(new Date()) - UNFINISHED_KEPT
    for (const kept of storedKeys()) {
      const match = /^(.+)\.daily-(\d+)\.saved$/.exec(kept)
      if (match?.[1] === game && Number(match[2]) < oldest) erase(kept)
    }
  }, [game])

  const finish = useCallback(
    (seconds: number) => {
      // Read again first: another tab may have finished a different day.
      const next = finishDay(readDailyLog(read<unknown>(key, null)), day, seconds)
      write(key, next)
      setLog(next)
    },
    [key, day],
  )

  return {
    on: mode === 'daily',
    day,
    today,
    log,
    streak: dailyStreak(log, today),
    play: (next) => {
      setDay(next)
      setMode('daily')
    },
    leave: () => setMode('free'),
    finish,
    slot: (free) => (mode === 'daily' ? `daily-${day}` : free),
  }
}

/** Dates as the calendar writes them, in the page's language. */
export function useDateText() {
  const { language } = useI18n()
  const locale = dateLocale(language)
  const at = (day: number) => {
    const { year, month, date } = dayParts(day)
    return new Date(year, month, date)
  }
  return {
    short: (day: number) => at(day).toLocaleDateString(locale, { day: 'numeric', month: 'short' }),
    long: (day: number) => at(day).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
    month: (year: number, month: number) =>
      new Date(year, month, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
    weekday: (index: number, style: 'narrow' | 'long') =>
      // 5 January 2026 was a Monday.
      new Date(2026, 0, 5 + index).toLocaleDateString(locale, { weekday: style }),
  }
}

/** "23 Dec", for a result or a status line. */
export function useDailyLabel(day: number): string {
  return useDateText().short(day)
}
