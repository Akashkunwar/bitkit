import type { Plugin } from 'prettier'
import * as babel from 'prettier/plugins/babel'
import * as estree from 'prettier/plugins/estree'

const { printers } = estree as unknown as { printers: Record<string, object> }

/**
 * Prettier can also tidy the text inside html`...` and css`...`. That text is
 * part of the program, so the step that does it is taken out.
 */
const quietEstree = { ...estree, printers: { ...printers, estree: { ...printers.estree, embed: undefined } } }

export const plugins = [babel, quietEstree] as unknown as Plugin[]
