import { useState } from 'react'
import { CalendarDays, ImagePlus } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { CHAT_WIDTH, drawChat } from '../../lib/mockupPaint'
import { chatById, minuteAfter, newMessage, type ChatMessage, type ChatTheme, type Shade } from '../../lib/mockups'
import { useRemembered } from '../../lib/useRemembered'
import { MakerFrame } from './MakerFrame'
import { MessageList } from './MessageList'
import { PhotoButton, PhotoFailed } from './PhotoButton'
import { usePastedPhoto, usePictures } from './pictures'
import type { Change, Output, Work } from './work'

const PHOTO_SIDE = 800

type Props = {
  theme: ChatTheme
  shade: Shade
  output: Output
  work: Work
  change: Change
}

export function ChatMaker({ theme, shade, output, work, change }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { lines: messages, status } = work
  const setMessages = (next: ChatMessage[] | ((now: ChatMessage[]) => ChatMessage[])) =>
    change((now) => ({ lines: typeof next === 'function' ? next(now.lines) : next }))
  const [draft, setDraft] = useState('')
  const [times, setTimes] = useState(true)
  const [hours, setHours] = useState<'12' | '24'>('12')
  useRemembered('mockup:chat', { times: [times, setTimes], hours: [hours, setHours, ['12', '24'] as const] })

  const pictures = usePictures([work.avatar, ...messages.map((item) => item.photo)])
  const nextTime = () => minuteAfter(messages.findLast((item) => item.time)?.time ?? '') || '18:42'
  const add = (part: Partial<ChatMessage>) => setMessages((now) => [...now, newMessage({ time: nextTime(), ...part })])
  const addText = (mine: boolean) => {
    if (!draft.trim()) return
    add({ mine, text: draft.trim() })
    setDraft('')
  }
  const pasteFailed = usePastedPhoto(PHOTO_SIDE, (photo) => add({ mine: true, photo }))

  const words = (mark: string | null) => ({
    mark,
    read: L('Read', 'पढ़ लिया'),
    delivered: L('Delivered', 'पहुँच गया'),
    sent: L('Sent', 'भेजा गया'),
    name: L('Name', 'नाम'),
  })

  return (
    <MakerFrame
      output={output}
      width={CHAT_WIDTH}
      file={`${theme.id}-chat.png`}
      label={L(
        `A made-up ${theme.label} chat with ${work.name}. ${messages.map((item) => item.text).join('. ')}`,
        `${work.name} के साथ ${theme.label} की नमूना चैट। ${messages.map((item) => item.text).join('। ')}`,
      ).slice(0, 600)}
      draw={(canvas, scale, mark) =>
        drawChat(
          canvas,
          {
            theme,
            colours: chatById(theme.id)[shade],
            name: work.name,
            status,
            avatar: work.avatar ? pictures.get(work.avatar) : undefined,
            messages,
            photos: pictures,
            times,
            hours,
            words: words(mark),
          },
          scale,
        )
      }
    >
      <h2>{L('Messages', 'संदेश')}</h2>
      {messages.length ? (
        <MessageList messages={messages} onChange={setMessages} hours={hours} photoSide={PHOTO_SIDE} />
      ) : (
        <p className="hint">{L('No messages yet.', 'अभी कोई संदेश नहीं।')}</p>
      )}
      <label className="field">
        <span>{L('New message', 'नया संदेश')}</span>
        <textarea
          className="text-input"
          rows={2}
          value={draft}
          placeholder={L('Type, then add it as them or you', 'लिखें, फिर उनका या अपना बनाकर जोड़ें')}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
            event.preventDefault()
            addText(true)
          }}
        />
      </label>
      <div className="mock-add">
        <button type="button" className="btn" disabled={!draft.trim()} onClick={() => addText(false)}>
          {L('Add as them', 'उनका संदेश')}
        </button>
        <button type="button" className="btn" disabled={!draft.trim()} onClick={() => addText(true)}>
          {L('Add as you', 'मेरा संदेश')}
        </button>
        <PhotoButton
          side={PHOTO_SIDE}
          onPhoto={(photo) => {
            add({ mine: true, photo, text: draft.trim() })
            setDraft('')
          }}
        >
          <ImagePlus size={16} aria-hidden="true" />
          {L('Photo', 'फ़ोटो')}
        </PhotoButton>
        <button
          type="button"
          className="btn"
          onClick={() => {
            add({ kind: 'date', text: draft.trim() || L('Yesterday', 'बीता कल'), time: '' })
            setDraft('')
          }}
        >
          <CalendarDays size={16} aria-hidden="true" />
          {L('Date', 'तारीख')}
        </button>
      </div>
      {pasteFailed ? <PhotoFailed /> : null}

      <h2>{L('Person', 'व्यक्ति')}</h2>
      <label className="field">
        <span>{L('Name', 'नाम')}</span>
        <input className="text-input" value={work.name} onChange={(event) => change({ name: event.target.value })} />
      </label>
      <label className="field">
        <span>{L('Line under the name', 'नाम के नीचे की पंक्ति')}</span>
        <input className="text-input" value={status} onChange={(event) => change({ status: event.target.value })} />
      </label>
      <PhotoButton
        photo={work.avatar}
        side={240}
        onPhoto={(avatar) => change({ avatar })}
        onRemove={() => change({ avatar: undefined })}
        removeLabel={L('Remove the profile picture', 'प्रोफ़ाइल फ़ोटो हटाएँ')}
      >
        {work.avatar ? L('Change picture', 'फ़ोटो बदलें') : L('Add a profile picture', 'प्रोफ़ाइल फ़ोटो जोड़ें')}
      </PhotoButton>
      <label className="row mock-check">
        <input type="checkbox" checked={times} onChange={(event) => setTimes(event.target.checked)} />
        <span>{L('Show the time of each message', 'हर संदेश का समय दिखाएँ')}</span>
      </label>
      {times ? (
        <Segmented
          label={L('Clock', 'घड़ी')}
          value={hours}
          onChange={setHours}
          options={[
            { value: '12', label: L('6:42 PM', '6:42 PM') },
            { value: '24', label: '18:42' },
          ]}
        />
      ) : null}
    </MakerFrame>
  )
}
