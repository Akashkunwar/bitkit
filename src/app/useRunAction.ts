import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { Action } from '../lib/actions'
import { useI18n } from '../lib/i18n'
import type { Answer } from '../lib/searchAnswer'
import { copyText } from '../lib/useCopied'
import { useTheme } from './useTheme'

let openCheatsheet: () => void = () => undefined

/** The shell draws the list of keyboard shortcuts, so it says here how to open it. */
export function bindCheatsheet(open: () => void): () => void {
  openCheatsheet = open
  return () => {
    if (openCheatsheet === open) openCheatsheet = () => undefined
  }
}

const MESSAGE_MS = 6000

/** Runs an action from a search box. `message` is what it had to say, such as "No image on the clipboard". */
export function useRunAction(): {
  /** Resolves to true when the action only left a message, so the box should stay. */
  run: (action: Action) => Promise<boolean>
  /** Copies the answer to a sum or a conversion, and says so. */
  copyAnswer: (answer: Answer) => Promise<void>
  message: string | null
  /** Takes the message away, once something else is typed. */
  hush: () => void
} {
  const navigate = useNavigate()
  const { theme, setMode } = useTheme()
  const { language } = useI18n()
  const [message, setMessage] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const say = useCallback((text: string) => {
    setMessage(text)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setMessage(null), MESSAGE_MS)
  }, [])

  const hush = useCallback(() => setMessage(null), [])

  const copyAnswer = useCallback(
    async (answer: Answer) => {
      const ok = await copyText(answer.copy)
      if (language === 'hi') say(ok ? `${answer.shown} कॉपी हुआ।` : 'ब्राउज़र ने कॉपी नहीं करने दिया।')
      else say(ok ? `Copied ${answer.shown}.` : 'This browser did not allow copying.')
    },
    [language, say],
  )

  const run = useCallback(
    async (action: Action) => {
      let said = false
      setMessage(null)
      await action.run({
        language,
        // No handoff state here: that would tell LeaveGuard the page's work is going along.
        navigate: (path) => navigate(path),
        setTheme: setMode,
        currentTheme: theme,
        openCheatsheet: () => openCheatsheet(),
        notify: (text) => {
          said = true
          say(text)
        },
      })
      return said
    },
    [language, navigate, say, setMode, theme],
  )
  return { run, copyAnswer, message, hush }
}
