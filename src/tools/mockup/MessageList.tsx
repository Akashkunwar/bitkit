import { useState } from 'react'
import { ChevronDown, GripVertical, X } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { SortableGrid } from '../../components/SortableGrid'
import { useI18n } from '../../lib/i18n'
import { clockText, RECEIPTS, type ChatMessage, type Receipt } from '../../lib/mockups'
import { useRemoval } from '../../lib/useRemoval'
import { PhotoButton } from './PhotoButton'

type Props = {
  messages: ChatMessage[]
  onChange: (next: ChatMessage[] | ((now: ChatMessage[]) => ChatMessage[])) => void
  hours: '12' | '24'
  photoSide: number
}

/** The messages in order. Drag one, use its number, or press Alt and an arrow key to move it. Press one to change it. */
export function MessageList({ messages, onChange, hours, photoSide }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [open, setOpen] = useState<number | null>(null)
  const edit = (id: number, part: Partial<ChatMessage>) =>
    onChange((now) => now.map((item) => (item.id === id ? { ...item, ...part } : item)))

  const RECEIPT: Record<Receipt, string> = {
    sent: L('Sent', 'भेजा गया'),
    delivered: L('Delivered', 'पहुँच गया'),
    read: L('Read', 'पढ़ लिया'),
  }
  const who = (item: ChatMessage) =>
    item.kind === 'date' ? L('Date', 'तारीख') : item.mine ? L('You', 'आप') : L('Them', 'वे')
  const words = (item: ChatMessage) => item.text.trim().replace(/\s+/g, ' ') || (item.photo ? L('Photo', 'फ़ोटो') : '…')

  return (
    <div className="mock-list">
      <SortableGrid
        ariaLabel={L('Messages', 'संदेश')}
        items={messages}
        getKey={(item) => String(item.id)}
        getLabel={(item) => `${who(item)}: ${words(item).slice(0, 40)}`}
        onMove={(from, to) =>
          onChange((now) => {
            const next = [...now]
            next.splice(to, 0, ...next.splice(from, 1))
            return next
          })
        }
        cardProps={(item) => ({ 'data-mine': item.mine || undefined, 'data-kind': item.kind })}
        renderMedia={() => <GripVertical size={18} aria-hidden="true" />}
        renderActions={(item) => (
          <>
            <button
              type="button"
              className="mock-open"
              aria-expanded={open === item.id}
              onClick={() => setOpen(open === item.id ? null : item.id)}
            >
              {item.photo ? <img src={item.photo} alt="" /> : null}
              <span className="mock-words">
                <b>{who(item)}</b> {words(item)}
              </span>
              {item.time && item.kind === 'message' ? <small>{clockText(item.time, hours)}</small> : null}
              <ChevronDown size={16} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="mock-remove"
              aria-label={L(`Remove ${words(item)}`, `${words(item)} हटाएँ`)}
              onClick={() =>
                takeOut(
                  messages,
                  onChange,
                  messages.filter((one) => one.id !== item.id),
                )
              }
            >
              <X size={16} aria-hidden="true" />
            </button>
            {open === item.id ? (
              <div className="mock-edit stack">
                <label className="field">
                  <span>{item.kind === 'date' ? L('Date or note', 'तारीख या नोट') : L('Message', 'संदेश')}</span>
                  <textarea
                    className="text-input"
                    rows={2}
                    value={item.text}
                    onChange={(event) => edit(item.id, { text: event.target.value })}
                  />
                </label>
                {item.kind === 'message' ? (
                  <>
                    <Segmented
                      label={L('From', 'किसका')}
                      value={item.mine ? 'mine' : 'theirs'}
                      onChange={(value) => edit(item.id, { mine: value === 'mine' })}
                      block
                      options={[
                        { value: 'theirs', label: L('Them', 'वे') },
                        { value: 'mine', label: L('You', 'आप') },
                      ]}
                    />
                    <label className="field">
                      <span>{L('Time', 'समय')}</span>
                      <input
                        type="time"
                        className="text-input"
                        value={item.time}
                        onChange={(event) => edit(item.id, { time: event.target.value })}
                      />
                    </label>
                    {item.mine ? (
                      <Segmented
                        label={L('Ticks', 'टिक')}
                        value={item.receipt}
                        onChange={(receipt) => edit(item.id, { receipt })}
                        block
                        options={RECEIPTS.map((value) => ({ value, label: RECEIPT[value] }))}
                      />
                    ) : null}
                    <PhotoButton
                      photo={item.photo}
                      side={photoSide}
                      onPhoto={(photo) => edit(item.id, { photo })}
                      onRemove={() => edit(item.id, { photo: undefined })}
                      removeLabel={L('Remove the photo', 'फ़ोटो हटाएँ')}
                    >
                      {item.photo ? L('Change photo', 'फ़ोटो बदलें') : L('Add a photo', 'फ़ोटो जोड़ें')}
                    </PhotoButton>
                  </>
                ) : null}
              </div>
            ) : null}
          </>
        )}
      />
    </div>
  )
}
