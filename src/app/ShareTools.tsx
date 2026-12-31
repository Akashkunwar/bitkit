import { useEffect, useMemo, useState } from 'react'
import { Check, Copy, Share2 } from 'lucide-react'
import { ErrorText } from '../components/ErrorText'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { arrange, MOST_SHARED, NAME_LENGTH, tidyName, useFolders, writeSet } from '../lib/myTools'
import { useCopied } from '../lib/useCopied'
import { usePins } from '../lib/usePins'
import { getTool } from '../registry'

export const ALL_PINS = 'all'

type Props = {
  /** A folder's id, or ALL_PINS. */
  source: string
  onSource: (source: string) => void
}

/** Makes a link that holds a name and a list of tools, and nothing else. */
export function ShareTools({ source, onSource }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pins } = usePins()
  const saved = useFolders()
  const { folders, order } = useMemo(() => arrange(pins, saved), [pins, saved])
  const folder = folders.find((one) => one.id === source)
  const offered = (folder ? folder.tools : order).filter(getTool)
  const [name, setName] = useState(folder?.name ?? '')
  const [left, setLeft] = useState<string[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const { copied, copy } = useCopied(1600)

  const folderName = folder?.name ?? ''
  useEffect(() => {
    setName(folderName)
    setLeft([])
    setProblem(null)
  }, [source, folderName])

  const chosen = offered.filter((id) => !left.includes(id)).slice(0, MOST_SHARED)
  const link = `${window.location.origin}/my-tools${writeSet({ name, tools: chosen })}`
  const title = tidyName(name) || L('Tools on BitKit', 'BitKit के उपकरण')
  const canShare = typeof navigator.share === 'function'

  const share = async () => {
    try {
      await navigator.share({ title, url: link })
    } catch (error) {
      // Closing the share sheet is not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return
      setProblem(L('Sharing did not work. Copy the link instead.', 'शेयर नहीं हो पाया। लिंक कॉपी करें।'))
    }
  }

  return (
    <div className="share-tools">
      <div className="share-tools-fields">
        {folders.length ? (
          <label className="field">
            <span>{L('Tools from', 'कहाँ से')}</span>
            <select value={folder ? source : ALL_PINS} onChange={(event) => onSource(event.target.value)}>
              <option value={ALL_PINS}>{L('All pinned tools', 'सभी पिन किए उपकरण')}</option>
              {folders
                .filter((one) => one.tools.length)
                .map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
            </select>
          </label>
        ) : null}
        <label className="field">
          <span>{L('Name of the list', 'सूची का नाम')}</span>
          <input
            value={name}
            maxLength={NAME_LENGTH}
            autoComplete="off"
            placeholder={L('Such as Exam forms', 'जैसे परीक्षा फ़ॉर्म')}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
      </div>
      <fieldset className="share-tools-pick">
        <legend>{L('In the list', 'सूची में')}</legend>
        {offered.map((id) => (
          <label key={id}>
            <input
              type="checkbox"
              checked={!left.includes(id)}
              onChange={(event) =>
                setLeft((now) => (event.target.checked ? now.filter((other) => other !== id) : [...now, id]))
              }
            />
            {toolText(language, getTool(id)!).title}
          </label>
        ))}
      </fieldset>
      {chosen.length ? (
        <>
          <label className="field">
            <span>{L('Link', 'लिंक')}</span>
            <input readOnly value={link} onFocus={(event) => event.target.select()} />
          </label>
          <div className="row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                void copy(link).then((ok) =>
                  setProblem(
                    ok
                      ? null
                      : L(
                          'This browser did not allow copying. Select the link and copy it.',
                          'ब्राउज़र ने कॉपी नहीं करने दिया। लिंक चुनकर कॉपी करें।',
                        ),
                  ),
                )
              }
            >
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied ? L('Copied', 'कॉपी हुआ') : L('Copy link', 'लिंक कॉपी करें')}
            </button>
            {canShare ? (
              <button type="button" className="btn" onClick={() => void share()}>
                <Share2 size={16} aria-hidden="true" />
                {L('Share', 'शेयर करें')}
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <p className="hint">{L('Tick at least one tool.', 'कम से कम एक उपकरण चुनें।')}</p>
      )}
      <ErrorText>{problem}</ErrorText>
      <p className="visually-hidden" role="status">
        {copied ? L('Link copied', 'लिंक कॉपी हुआ') : ''}
      </p>
      <p className="hint">
        {L(
          'The link holds the name and the tools you ticked. Your short names, files and settings are not in it.',
          'लिंक में सिर्फ़ नाम और चुने हुए उपकरण हैं। आपके छोटे नाम, फ़ाइलें और सेटिंग उसमें नहीं हैं।',
        )}
      </p>
    </div>
  )
}
