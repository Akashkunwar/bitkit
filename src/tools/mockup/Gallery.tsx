import { useEffect, useRef, useState } from 'react'
import { AtSign, Clock, ListMusic, Trophy, type LucideIcon } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { drawChat, drawPost } from '../../lib/mockupPaint'
import { chatById, postById } from '../../lib/mockups'
import type { ScreenKind } from '../../lib/socialScreens'
import { GROUPS, groupOf, looksIn, nameOf, type Group, type Look } from './looks'
import { drawScreen } from './paintScreen'
import { sampleWork } from './work'

const ICONS: Partial<Record<ScreenKind, LucideIcon>> = { lists: AtSign, stamp: Clock, share: ListMusic, bias: Trophy }

/** A tiny real drawing of the look, so people choose by eye. */
function Thumb({ look, hindi }: { look: Look; hindi: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!canvas.current) return
    const L = (en: string, hi: string) => (hindi ? hi : en)
    const sample = sampleWork(L)
    const { name, handle, status, lines, body } = sample
    const words = { mark: null, read: L('Read', 'पढ़ लिया'), delivered: '', sent: '', name }
    if (look.group === 'chats') {
      const theme = chatById(look.id)
      const chat = { theme, colours: theme[theme.usual], name, status, messages: lines, photos: new Map() }
      drawChat(canvas.current, { ...chat, times: true, hours: '12', words }, 0.6)
    } else if (look.group === 'posts') {
      const theme = postById(look.id)
      const post = {
        colours: theme[theme.usual],
        name,
        handle,
        body,
        when: '',
        likes: '12',
        comments: '3',
        shares: '1',
      }
      drawPost(canvas.current, { ...post, words }, 0.6)
    } else if (look.spec) drawScreen(canvas.current, look.spec, sample, {}, hindi, null, 0.5)
  }, [look, hindi])
  return <canvas ref={canvas} aria-hidden="true" />
}

export function Gallery({ look, onPick }: { look: Look; onPick: (id: string) => void }) {
  const { language } = useI18n()
  const hindi = language === 'hi'
  const L = (en: string, hi: string) => (hindi ? hi : en)
  const [group, setGroup] = useState<Group>(look.group)
  const strip = useRef<HTMLDivElement>(null)
  // A link or the back button can change the look from outside.
  useEffect(() => setGroup(groupOf(look.id)), [look.id])

  const shown = looksIn(group)

  useEffect(() => {
    const box = strip.current
    const on = box?.querySelector<HTMLElement>('[aria-pressed="true"]')
    if (!box || !on) return
    box.scrollLeft = on.offsetLeft - box.clientWidth / 2 + on.clientWidth / 2
    box.scrollTop = on.offsetTop - box.clientHeight / 2 + on.clientHeight / 2
  }, [group])

  const NAMES: Record<Group, string> = {
    chats: L('Chats', 'चैट'),
    posts: L('Posts', 'पोस्ट'),
    screens: L('Screens', 'स्क्रीन'),
    helpers: L('Helpers', 'छोटे टूल'),
  }

  return (
    <section className="mock-gallery stack" aria-label={L('Choose what to make', 'क्या बनाना है चुनें')}>
      <Segmented
        label={L('Make', 'बनाएँ')}
        value={group}
        onChange={setGroup}
        options={GROUPS.map((value) => ({ value, label: NAMES[value] }))}
      />
      <div className="mock-strip" ref={strip} data-group={group}>
        {shown.map((item) => {
          const Icon = item.spec ? ICONS[item.spec.kind] : undefined
          return (
            <button
              key={item.id}
              type="button"
              className="mock-look"
              aria-pressed={item.id === look.id}
              onClick={() => onPick(item.id)}
            >
              <span className="mock-look-picture">
                {Icon ? <Icon size={26} aria-hidden="true" /> : <Thumb look={item} hindi={hindi} />}
              </span>
              {nameOf(item, language)}
            </button>
          )
        })}
      </div>
    </section>
  )
}
