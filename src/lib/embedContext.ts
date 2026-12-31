import { createContext, useContext } from 'react'
import type { Embed } from './embeds'

/** The calculator on show when the page stands in a frame on somebody else's site. Null everywhere else. */
export const EmbedContext = createContext<Embed | null>(null)

export const useEmbed = (): Embed | null => useContext(EmbedContext)
