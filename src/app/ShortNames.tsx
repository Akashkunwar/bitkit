import { useEffect, useRef, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { ErrorText } from '../components/ErrorText'
import { ToolIcon } from '../components/ToolIcon'
import { announce } from '../lib/announce'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { NICKNAME_LENGTH, nicknameTaken, saveNicknames, tidyName, useNicknames } from '../lib/myTools'
import { useUndo } from '../lib/undo'
import { getTool, type ToolMeta } from '../registry'
import { ToolChooser } from './ToolChooser'

/** Short names of somebody's own, which the search then understands. */
export function ShortNames() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const names = useNicknames()
  const { push } = useUndo()
  const [tool, setTool] = useState<ToolMeta | null>(null)
  const [text, setText] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (tool) field.current?.focus()
  }, [tool])

  const titleOf = (one: ToolMeta) => toolText(language, one).title
  const choose = (one: ToolMeta) => {
    setProblem(null)
    setText(names[one.id] ?? '')
    setTool(one)
  }
  const save = () => {
    if (!tool) return
    const name = tidyName(text, NICKNAME_LENGTH)
    if (!name) {
      setProblem(L('Type a short name.', 'कोई छोटा नाम लिखें।'))
      return
    }
    const taken = nicknameTaken(names, name, tool.id)
    const other = taken && getTool(taken)
    if (other) {
      setProblem(L(`${titleOf(other)} has this short name already.`, `यह छोटा नाम ${titleOf(other)} का है।`))
      return
    }
    const rest = Object.fromEntries(Object.entries(names).filter(([id]) => id !== taken))
    void saveNicknames({ ...rest, [tool.id]: name })
    announce(L(`${titleOf(tool)} is now also ${name}.`, `${titleOf(tool)} का छोटा नाम ${name} है।`))
    setTool(null)
    setText('')
    setProblem(null)
  }
  const remove = (id: string) => {
    const before = names
    void saveNicknames(Object.fromEntries(Object.entries(names).filter(([other]) => other !== id)))
    push({ label: L(`Removed ${names[id]}`, `${names[id]} हटाया`), undo: () => saveNicknames(before) })
  }

  const rows = Object.entries(names).flatMap(([id, name]) => {
    const one = getTool(id)
    return one ? [{ one, name }] : []
  })

  return (
    <div className="short-names">
      {rows.length ? (
        <ul>
          {rows.map(({ one, name }) => (
            <li key={one.id}>
              <button type="button" className="short-name" onClick={() => choose(one)}>
                <ToolIcon icon={one.icon} category={one.category} size="sm" />
                <span>
                  <strong>{name}</strong>
                  <span>{titleOf(one)}</span>
                </span>
                <span className="visually-hidden">{L(', change it', ', बदलें')}</span>
              </button>
              <button
                type="button"
                className="icon-btn btn-ghost"
                aria-label={L(`Remove ${name}`, `${name} हटाएँ`)}
                onClick={() => remove(one.id)}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {tool ? (
        <form
          className="folder-form"
          onSubmit={(event) => {
            event.preventDefault()
            save()
          }}
        >
          <label className="field">
            <span>{L(`Short name for ${titleOf(tool)}`, `${titleOf(tool)} का छोटा नाम`)}</span>
            <input
              ref={field}
              value={text}
              maxLength={NICKNAME_LENGTH}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder={L('Such as ka or office form', 'जैसे फ़ॉर्म')}
              onChange={(event) => {
                setText(event.target.value)
                setProblem(null)
              }}
            />
          </label>
          <button type="submit" className="btn btn-primary">
            {L('Save', 'सहेजें')}
          </button>
          <button type="button" className="btn" onClick={() => setTool(null)}>
            {L('Cancel', 'रद्द करें')}
          </button>
          <ErrorText>{problem}</ErrorText>
        </form>
      ) : (
        <ToolChooser
          label={L('Give a tool a short name', 'किसी उपकरण को छोटा नाम दें')}
          action={() => <span className="tool-chooser-do">{L('Name it', 'नाम दें')}</span>}
          onChoose={choose}
        />
      )}
    </div>
  )
}
