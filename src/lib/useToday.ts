import { useEffect, useState } from 'react'
import { toInput } from './dates'

/** Today as YYYY-MM-DD, moving on by itself when a page stays open overnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => toInput(new Date()))
  useEffect(() => {
    const check = () => setToday(toInput(new Date()))
    const timer = window.setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}
