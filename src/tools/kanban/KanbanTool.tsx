import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Ellipsis, GripVertical, Plus } from 'lucide-react'
import { Dialog } from '../../components/Dialog'
import { DragGhost } from '../../components/DragGhost'
import { KeepFile } from '../../components/KeepFile'
import { KeepNotice } from '../../components/KeepNotice'
import { NotSaved } from '../../components/NotSaved'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import {
  addCard,
  addColumn,
  cardCount,
  editCard,
  findCard,
  KANBAN_KEY,
  MOST_BOARDS,
  MOST_CARD_LETTERS,
  MOST_CARDS,
  MOST_COLUMNS,
  MOST_NAME,
  moveCard,
  moveColumn,
  newBoard,
  readBoards,
  removeCard,
  removeColumn,
  renameColumn,
  returnCard,
  tidyCard,
  tidyName,
  type Board,
} from '../../lib/kanban'
import { useToolSettings } from '../../lib/prefs'
import { neighbour, putBack } from '../../lib/savedList'
import { useUndo } from '../../lib/undo'
import { useCardDrag } from '../../lib/useCardDrag'
import { useSaved } from '../../lib/useSaved'
import './kanban.css'

type Asking = { kind: 'board'; isNew: boolean } | { kind: 'card' | 'column'; id: string } | null

export default function KanbanTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const saved = useSaved(KANBAN_KEY, readBoards)
  const { value: boards, change, ready } = saved
  const { settings, update } = useToolSettings('kanban', { board: '' })
  const starting = () => [L('To do', 'करना है'), L('Doing', 'चल रहा है'), L('Done', 'पूरा')]
  /** The board a first visit starts with. It is stored once something is changed on it. */
  const [blank, setBlank] = useState<Board>(() => newBoard(L('My board', 'मेरा बोर्ड'), starting()))
  const [asking, setAsking] = useState<Asking>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [said, setSaid] = useState<string | null>(null)
  const surface = useRef<HTMLDivElement>(null)
  /** The card that has to have the keyboard again once it stands in its new place. */
  const refocus = useRef<string | null>(null)

  const board = boards.find((item) => item.id === settings.board) ?? boards[0] ?? blank
  const cards = useMemo(() => cardCount(board), [board])

  useEffect(() => {
    if (!refocus.current) return
    const card = surface.current?.querySelector<HTMLElement>(`[data-drop-item="${refocus.current}"] .kanban-text`)
    refocus.current = null
    card?.focus()
    card?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [board])

  const edit = (make: (now: Board) => Board) => {
    const at = Date.now()
    const { id } = board
    change((list) => {
      const base = list.some((item) => item.id === id) || id !== blank.id ? list : [...list, blank]
      return base.map((item) => (item.id === id ? { ...make(item), updatedAt: at } : item))
    })
  }

  const show = (id: string) => {
    setAdding(null)
    setSaid(null)
    update({ board: id })
  }

  const move = (cardId: string, columnId: string, before: string | null) => {
    edit((now) => moveCard(now, cardId, columnId, before))
    const next = findCard(moveCard(board, cardId, columnId, before), cardId)
    if (!next) return
    setSaid(
      L(
        `Moved to ${next.column.name}, ${next.at + 1} of ${next.column.cards.length}.`,
        `अब ${next.column.name} में, ${next.column.cards.length} में से ${next.at + 1} पर।`,
      ),
    )
  }
  const { drag, grip, card: whole } = useCardDrag((id, { list, before }) => move(id, list, before))

  const onCardKey = (event: KeyboardEvent, cardId: string) => {
    if (!event.altKey) return
    const found = findCard(board, cardId)
    if (!found) return
    const columnAt = board.columns.indexOf(found.column)
    const side = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    const along = { ArrowUp: -1, ArrowDown: 1 }[event.key] as -1 | 1 | undefined
    if (!side && !along) return
    // Alt and an arrow would go back a page.
    event.preventDefault()
    if (side) {
      const target = board.columns[columnAt + side]
      if (!target) return
      refocus.current = cardId
      move(cardId, target.id, target.cards[found.at]?.id ?? null)
    } else if (along) {
      const before = neighbour(found.column.cards, cardId, along)
      if (before === undefined) return
      refocus.current = cardId
      move(cardId, found.column.id, before)
    }
  }

  const deleteCard = (id: string) => {
    const found = findCard(board, id)
    setAsking(null)
    if (!found) return
    const before = found.column.cards[found.at + 1]?.id ?? null
    edit((now) => removeCard(now, id))
    push({
      label: L('Deleted a card', 'कार्ड हटाया गया'),
      undo: () => edit((now) => returnCard(now, found.card, found.column.id, before)),
    })
  }

  const deleteColumn = (id: string) => {
    const column = board.columns.find((item) => item.id === id)
    setAsking(null)
    if (!column) return
    const before = board.columns
    edit((now) => removeColumn(now, id))
    push({
      label: L(`Deleted the column “${column.name}”`, `कॉलम “${column.name}” हटाया गया`),
      undo: () => edit((now) => ({ ...now, columns: putBack(now.columns, before, new Set([id])) })),
    })
  }

  const deleteBoard = () => {
    const before = boards
    const gone = board
    setAsking(null)
    change((list) => list.filter((item) => item.id !== gone.id))
    if (gone.id === blank.id) setBlank(newBoard(L('My board', 'मेरा बोर्ड'), starting()))
    push({
      label: L(`Deleted the board “${gone.name}”`, `बोर्ड “${gone.name}” हटाया गया`),
      undo: () => {
        change((list) => putBack(list, before, new Set([gone.id])))
        update({ board: gone.id })
      },
    })
  }

  const saveBoard = (name: string, isNew: boolean) => {
    setAsking(null)
    if (!isNew) {
      edit((now) => ({ ...now, name }))
      return
    }
    const made = newBoard(name, starting())
    change((list) => [...list, made])
    show(made.id)
  }

  const addCards = (columnId: string, text: string) => {
    if (cards >= MOST_CARDS) {
      setSaid(L(`A board holds ${MOST_CARDS} cards.`, `एक बोर्ड में ${MOST_CARDS} कार्ड आते हैं।`))
      return
    }
    const card = { id: crypto.randomUUID(), text }
    edit((now) => addCard(now, columnId, card))
  }

  const dragged = drag ? findCard(board, drag.id)?.card : undefined
  const open = asking && asking.kind === 'card' ? findCard(board, asking.id) : null
  const column = asking && asking.kind === 'column' ? board.columns.find((item) => item.id === asking.id) : undefined
  const asText = board.columns
    .map((item) => [`## ${item.name}`, ...item.cards.map((card) => `- ${card.text.replace(/\n/g, '\n  ')}`)].join('\n'))
    .join('\n\n')

  return (
    <ToolLayout
      title="Kanban board"
      lede={L(
        'Move cards from one column to the next as the work gets done. Your boards stay in this browser.',
        'काम आगे बढ़े तो कार्ड को अगले कॉलम में ले जाएँ। आपके बोर्ड इसी ब्राउज़र में रहते हैं।',
      )}
    >
      <NotSaved failed={saved.failed} text={boards.length ? asText : ''} onRetry={saved.retry} />
      <div className="kanban-top">
        {boards.length > 1 ? (
          <label className="kanban-pick">
            <span className="visually-hidden">{L('Board', 'बोर्ड')}</span>
            <select className="text-input" value={board.id} onChange={(event) => show(event.target.value)}>
              {boards.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <h2 dir="auto">{board.name}</h2>
        )}
        <div className="row">
          <button type="button" className="btn" onClick={() => setAsking({ kind: 'board', isNew: false })}>
            {L('Rename or delete', 'नाम बदलें या हटाएँ')}
          </button>
          <button
            type="button"
            className="btn"
            disabled={boards.length >= MOST_BOARDS}
            onClick={() => setAsking({ kind: 'board', isNew: true })}
          >
            <Plus size={16} aria-hidden="true" />
            {L('New board', 'नया बोर्ड')}
          </button>
        </div>
      </div>
      <div
        ref={surface}
        className="kanban-columns"
        data-drop-scroll
        data-dragging={drag ? true : undefined}
        role="group"
        aria-label={L('Columns', 'कॉलम')}
        hidden={!ready}
      >
        {board.columns.map((item) => {
          const here = drag?.over?.list === item.id ? drag.over : null
          return (
            <section
              key={item.id}
              className="kanban-column"
              data-drop-list={item.id}
              data-over={here ? true : undefined}
              aria-label={item.name}
            >
              <header>
                <h3 dir="auto">{item.name}</h3>
                <span
                  className="kanban-count"
                  aria-label={L(`${item.cards.length} cards`, `${item.cards.length} कार्ड`)}
                >
                  {item.cards.length}
                </span>
                <button
                  type="button"
                  className="kanban-more"
                  aria-label={L(`Change the column ${item.name}`, `कॉलम ${item.name} बदलें`)}
                  onClick={() => setAsking({ kind: 'column', id: item.id })}
                >
                  <Ellipsis size={18} aria-hidden="true" />
                </button>
              </header>
              <ul>
                {item.cards.map((card, index) => (
                  <li
                    key={card.id}
                    className="kanban-card"
                    data-drop-item={card.id}
                    data-dragged={drag?.id === card.id || undefined}
                    data-drop-here={(here && here.before === card.id) || undefined}
                    data-drop-end={(here && here.before === null && index === item.cards.length - 1) || undefined}
                    {...whole(card.id)}
                  >
                    <button
                      type="button"
                      className="kanban-text"
                      dir="auto"
                      data-drag-ok
                      aria-describedby="kanban-keys"
                      onClick={() => setAsking({ kind: 'card', id: card.id })}
                      onKeyDown={(event) => onCardKey(event, card.id)}
                    >
                      {card.text}
                    </button>
                    <span className="drag-grip" aria-hidden="true" {...grip(card.id)}>
                      <GripVertical size={18} />
                    </span>
                  </li>
                ))}
              </ul>
              {adding === item.id ? (
                <NewCard onAdd={(text) => addCards(item.id, text)} onClose={() => setAdding(null)} />
              ) : (
                <button type="button" className="kanban-add" onClick={() => setAdding(item.id)}>
                  <Plus size={16} aria-hidden="true" />
                  {L('Add a card', 'कार्ड जोड़ें')}
                </button>
              )}
            </section>
          )
        })}
        {board.columns.length < MOST_COLUMNS ? (
          <NewColumn
            onAdd={(name) => {
              const made = { id: crypto.randomUUID(), name, cards: [] }
              edit((now) => addColumn(now, made))
            }}
          />
        ) : null}
      </div>
      <StatusText tone="quiet">{said}</StatusText>
      <p id="kanban-keys" className="hint">
        {L(
          'Drag a card to move it, or press it to change it. On a keyboard, hold Alt and press an arrow key.',
          'कार्ड खिसकाने के लिए खींचें, बदलने के लिए दबाएँ। कीबोर्ड पर Alt दबाकर तीर की कुंजी दबाएँ।',
        )}
      </p>
      <section className="panel" aria-label={L('Backup', 'बैकअप')}>
        <KeepFile prefKey={KANBAN_KEY} name="boards" saved={saved} read={readBoards} />
      </section>
      <KeepNotice saved={saved.wrote} />
      <DragGhost drag={drag}>{dragged?.text}</DragGhost>
      {open ? (
        <CardDialog
          key={open.card.id}
          text={open.card.text}
          columnId={open.column.id}
          board={board}
          onSave={(text, columnId) => {
            setAsking(null)
            const { id } = open.card
            if (text !== open.card.text) edit((now) => editCard(now, id, text))
            if (columnId !== open.column.id) move(id, columnId, null)
          }}
          up={neighbour(open.column.cards, open.card.id, -1)}
          down={neighbour(open.column.cards, open.card.id, 1)}
          onMove={(before) => move(open.card.id, open.column.id, before)}
          onDelete={() => deleteCard(open.card.id)}
          onClose={() => setAsking(null)}
        />
      ) : null}
      {column ? (
        <NameDialog
          title={L('Column', 'कॉलम')}
          name={column.name}
          onSave={(name) => {
            setAsking(null)
            edit((now) => renameColumn(now, column.id, name))
          }}
          deleteLabel={L('Delete the column and its cards', 'कॉलम और उसके कार्ड हटाएँ')}
          onDelete={() => deleteColumn(column.id)}
          onClose={() => setAsking(null)}
        >
          {([-1, 1] as const).map((by) => {
            const before = neighbour(board.columns, column.id, by)
            return (
              <button
                key={by}
                type="button"
                className="btn"
                disabled={before === undefined}
                onClick={() => edit((now) => moveColumn(now, column.id, before ?? null))}
              >
                {by < 0 ? L('Move left', 'बाएँ ले जाएँ') : L('Move right', 'दाएँ ले जाएँ')}
              </button>
            )
          })}
        </NameDialog>
      ) : null}
      {asking?.kind === 'board' ? (
        <NameDialog
          title={asking.isNew ? L('New board', 'नया बोर्ड') : L('Board', 'बोर्ड')}
          name={asking.isNew ? '' : board.name}
          onSave={(name) => saveBoard(name, asking.isNew)}
          deleteLabel={L('Delete the board', 'बोर्ड हटाएँ')}
          onDelete={!asking.isNew && boards.length ? deleteBoard : undefined}
          onClose={() => setAsking(null)}
        />
      ) : null}
    </ToolLayout>
  )
}

function NewCard({ onAdd, onClose }: { onAdd: (text: string) => void; onClose: () => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [text, setText] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const add = () => {
    const words = tidyCard(text)
    if (words) onAdd(words)
    setText('')
    box.current?.focus()
  }
  return (
    <form
      className="kanban-new"
      onSubmit={(event) => {
        event.preventDefault()
        add()
      }}
    >
      <textarea
        ref={box}
        className="text-input"
        dir="auto"
        autoFocus
        rows={2}
        value={text}
        maxLength={MOST_CARD_LETTERS}
        enterKeyHint="done"
        aria-label={L('Text of the new card', 'नए कार्ड का टेक्स्ट')}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose()
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
          event.preventDefault()
          add()
        }}
      />
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
          {L('Add', 'जोड़ें')}
        </button>
        <button type="button" className="btn" onClick={onClose}>
          {L('Close', 'बंद करें')}
        </button>
      </div>
    </form>
  )
}

function NewColumn({ onAdd }: { onAdd: (name: string) => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [name, setName] = useState('')
  return (
    <form
      className="kanban-column kanban-new-column"
      onSubmit={(event) => {
        event.preventDefault()
        if (tidyName(name)) onAdd(tidyName(name))
        setName('')
      }}
    >
      <label className="field">
        <span>{L('New column', 'नया कॉलम')}</span>
        <input
          className="text-input"
          dir="auto"
          value={name}
          maxLength={MOST_NAME}
          enterKeyHint="done"
          placeholder={L('Waiting', 'इंतज़ार में')}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <button type="submit" className="btn" disabled={!name.trim()}>
        {L('Add the column', 'कॉलम जोड़ें')}
      </button>
    </form>
  )
}

type NameProps = {
  title: string
  name: string
  deleteLabel: string
  onSave: (name: string) => void
  onDelete?: () => void
  onClose: () => void
  children?: React.ReactNode
}

function NameDialog({ title, name, deleteLabel, onSave, onDelete, onClose, children }: NameProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [text, setText] = useState(name)
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="kanban-dialog"
        onSubmit={(event) => {
          event.preventDefault()
          if (tidyName(text)) onSave(tidyName(text))
        }}
      >
        <label className="field">
          <span>{L('Name', 'नाम')}</span>
          <input
            className="text-input"
            dir="auto"
            data-autofocus
            value={text}
            maxLength={MOST_NAME}
            enterKeyHint="done"
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        {children ? <div className="row">{children}</div> : null}
        <div className="dialog-actions">
          <button type="submit" className="btn btn-primary" disabled={!text.trim()}>
            {L('Save', 'सेव करें')}
          </button>
          {onDelete ? (
            <button type="button" className="btn" onClick={onDelete}>
              {deleteLabel}
            </button>
          ) : null}
        </div>
      </form>
    </Dialog>
  )
}

type CardProps = {
  text: string
  columnId: string
  board: Board
  up: string | null | undefined
  down: string | null | undefined
  onMove: (before: string | null) => void
  onSave: (text: string, columnId: string) => void
  onDelete: () => void
  onClose: () => void
}

function CardDialog({ text, columnId, board, up, down, onMove, onSave, onDelete, onClose }: CardProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [words, setWords] = useState(text)
  const [column, setColumn] = useState(columnId)
  return (
    <Dialog title={L('Card', 'कार्ड')} onClose={onClose}>
      <form
        className="kanban-dialog"
        onSubmit={(event) => {
          event.preventDefault()
          onSave(tidyCard(words) || text, column)
        }}
      >
        <label className="field">
          <span>{L('Text', 'टेक्स्ट')}</span>
          <textarea
            className="text-input"
            dir="auto"
            data-autofocus
            rows={5}
            value={words}
            maxLength={MOST_CARD_LETTERS}
            onChange={(event) => setWords(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{L('Column', 'कॉलम')}</span>
          <select className="text-input" value={column} onChange={(event) => setColumn(event.target.value)}>
            {board.columns.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
        <div className="row">
          <button type="button" className="btn" disabled={up === undefined} onClick={() => onMove(up ?? null)}>
            {L('Move up', 'ऊपर')}
          </button>
          <button type="button" className="btn" disabled={down === undefined} onClick={() => onMove(down ?? null)}>
            {L('Move down', 'नीचे')}
          </button>
        </div>
        <div className="dialog-actions">
          <button type="submit" className="btn btn-primary">
            {L('Save', 'सेव करें')}
          </button>
          <button type="button" className="btn" onClick={onDelete}>
            {L('Delete the card', 'कार्ड हटाएँ')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
