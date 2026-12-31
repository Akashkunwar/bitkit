import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useDraft } from '../../lib/drafts'
import { useI18n } from '../../lib/i18n'
import { chatById, postById, type Shade } from '../../lib/mockups'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemembered } from '../../lib/useRemembered'
import { ChatMaker } from './ChatMaker'
import { Gallery } from './Gallery'
import { Helpers } from './Helpers'
import { LOOK_IDS, LOOKS, lookById, nameOf } from './looks'
import { PostMaker } from './PostMaker'
import { ScreenMaker } from './ScreenMaker'
import { draftOf, fromDraft, sampleWork, SIZES, type Change, type Output, type OutputSize, type Work } from './work'
import './mockup.css'

export default function MockupTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [id, setId] = useQueryMode<string>(LOOK_IDS, LOOKS[0].id)
  const look = lookById(id)
  const [work, setWork] = useState<Work>(() => sampleWork(L))
  const change: Change = (part) => setWork((now) => ({ ...now, ...(typeof part === 'function' ? part(now) : part) }))
  useDraft('mockup', draftOf(work), (saved) => setWork((now) => fromDraft(saved, now)))

  const [size, setSize] = useState<OutputSize>('large')
  useRemembered('mockup', { size: [size, setSize, SIZES] })
  // On again at every visit: leaving the mark off is a choice for one picture, not a habit to keep.
  const [marked, setMarked] = useState(true)
  const output: Output = { size, setSize, marked, setMarked }

  // Each app opens in the shade people know it by.
  const [chosen, setChosen] = useState<{ id: string; shade: Shade } | null>(null)
  const theme = look.group === 'chats' ? chatById(look.id) : look.group === 'posts' ? postById(look.id) : null
  const shade = chosen?.id === look.id ? chosen.shade : (theme?.usual ?? 'light')

  return (
    <ToolLayout title="Fake chat and post maker" lede="Pick an app, type the words, and save the picture.">
      <Gallery look={look} onPick={setId} />
      {theme ? (
        <Segmented
          label={L('Look', 'रूप')}
          value={shade}
          onChange={(next) => setChosen({ id: look.id, shade: next })}
          options={[
            { value: 'light', label: L('Light', 'हल्का') },
            { value: 'dark', label: L('Dark', 'गहरा') },
          ]}
        />
      ) : null}
      {look.group === 'chats' ? (
        <ChatMaker theme={chatById(look.id)} shade={shade} output={output} work={work} change={change} />
      ) : look.group === 'posts' ? (
        <PostMaker theme={postById(look.id)} shade={shade} output={output} work={work} change={change} />
      ) : look.spec && look.group === 'screens' ? (
        <ScreenMaker
          key={look.id}
          id={look.id}
          spec={look.spec}
          label={nameOf(look, language)}
          output={output}
          work={work}
          change={change}
        />
      ) : look.spec ? (
        <Helpers kind={look.spec.kind} title={nameOf(look, language)} />
      ) : null}
    </ToolLayout>
  )
}
