import { createContext, useContext } from 'react'
import type { ToolMeta } from '../registry'

export type TrayItem = { id: string; file: File }

export type SessionTrayValue = {
  items: TrayItem[]
  full: boolean
  add: (files: File[]) => void
  remove: (id: string) => void
  clear: () => void
  send: (tool: ToolMeta) => Promise<void>
}

export const SessionTrayContext = createContext<SessionTrayValue | null>(null)

export function useSessionTray(): SessionTrayValue {
  const value = useContext(SessionTrayContext)
  if (!value) throw new Error('Session tray is missing.')
  return value
}
