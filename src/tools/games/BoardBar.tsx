import type { ReactNode } from 'react'
import { Lightbulb, Send, Undo2 } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { isCpu, type First, type Mode } from './boardKit'
import type { BoardTable } from './boardTable'

export const LINK_PANEL_ID = 'board-link'

/** Opponent and first-move pickers; `children` adds game-specific settings. */
export function ModeBar({
  mode,
  first,
  onMode,
  onFirst,
  byLink,
  children,
}: {
  /** The game can be played with a friend elsewhere, by sending links. */
  byLink?: boolean
  mode: Mode
  first: First
  onMode: (mode: Mode) => void
  onFirst: (first: First) => void
  children?: ReactNode
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <>
      <Segmented
        label={L('Opponent', 'सामने')}
        value={mode}
        onChange={onMode}
        options={[
          { value: 'easy', label: L('Easy', 'आसान') },
          { value: 'medium', label: L('Medium', 'मध्यम') },
          { value: 'hard', label: L('Hard', 'कठिन') },
          { value: 'friend', label: L('2 players', '2 खिलाड़ी') },
          ...(byLink ? [{ value: 'link' as const, label: L('By link', 'लिंक से') }] : []),
        ]}
      />
      {isCpu(mode) || mode === 'link' ? (
        <Segmented
          label={L('First move', 'पहली चाल')}
          value={first}
          onChange={onFirst}
          options={[
            { value: 'you', label: L('You', 'आप') },
            { value: 'cpu', label: mode === 'link' ? L('Friend', 'दोस्त') : L('Computer', 'कंप्यूटर') },
          ]}
        />
      ) : null}
      {children}
    </>
  )
}

/** The line above a board: whose turn it is, plus undo. */
export function StatusRow({
  color,
  thinking,
  children,
  onUndo,
  canUndo,
  extra,
  table,
}: {
  /** Adds the Hint button, and Send while a move is waiting to go to a friend. */
  table?: BoardTable
  color?: string
  thinking?: boolean
  children: ReactNode
  onUndo?: () => void
  canUndo?: boolean
  extra?: ReactNode
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <div className="board-status">
      <p className="game-status" aria-live="polite">
        {color ? <span className="dot" data-thinking={thinking || undefined} style={{ background: color }} /> : null}
        {table?.hint.text || children}
      </p>
      {extra}
      {table?.hint.offered ? (
        <button
          type="button"
          className="btn btn-sm board-undo"
          onClick={table.hint.ask}
          disabled={!table.hint.ready}
          title={L('Show a good move (H)', 'एक अच्छी चाल दिखाएँ (H)')}
        >
          <Lightbulb size={14} aria-hidden="true" /> {L('Hint', 'संकेत')}
        </button>
      ) : null}
      {table?.link.mustSend ? (
        <button
          type="button"
          className="btn btn-sm btn-primary board-undo"
          onClick={() => {
            const panel = document.getElementById(LINK_PANEL_ID)
            panel?.scrollIntoView({ block: 'center', behavior: 'instant' })
            panel?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
          }}
        >
          <Send size={14} aria-hidden="true" /> {L('Send', 'भेजें')}
        </button>
      ) : null}
      {onUndo ? (
        <button
          type="button"
          className="btn btn-sm board-undo"
          onClick={onUndo}
          disabled={!canUndo || table?.canUndo === false}
          title={L('Take back your last move (U)', 'पिछली चाल वापस लें (U)')}
        >
          <Undo2 size={14} aria-hidden="true" /> {L('Undo', 'वापस लें')}
        </button>
      ) : null}
    </div>
  )
}
