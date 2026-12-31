import type { ReactNode } from 'react'
import { useStacked } from '../lib/useMedia'
import './saveBar.css'

/**
 * The main buttons of a long tool, always in view. Render it twice: once as the
 * last thing in the settings panel with `panel`, and once after the columns.
 * Only one of the two shows. On a wide screen it is the foot of the panel; on a
 * phone it is the foot of the screen, and stays there for as long as the
 * element around it does.
 */
export function SaveBar({ children, panel }: { children: ReactNode; panel?: boolean }) {
  const stacked = useStacked()
  if (stacked === !!panel) return null
  return <div className={panel ? 'save-foot no-print' : 'save-bar no-print'}>{children}</div>
}
