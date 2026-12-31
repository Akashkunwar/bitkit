import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Check, Star } from 'lucide-react'
import { STARTER_SETS, type StarterSetId } from '../catalog/starterSets'
import type { StarterTool } from '../catalog/starterTools'
import { ErrorText } from '../components/ErrorText'
import { ToolIcon } from '../components/ToolIcon'
import { useHiddenCategories } from '../lib/hiddenCategories'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { useUndo } from '../lib/undo'
import { setPins, usePins } from '../lib/usePins'
import { CATEGORY_META, getTool } from '../registry'
import './starterSets.css'

type Lists = Record<StarterSetId, StarterTool[]>

let loaded: Lists | null = null

/** Six short lists for somebody who does not know which of the tools they need. */
export function StarterSets() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [params, setParams] = useSearchParams()
  const { pins } = usePins()
  const { push } = useUndo()
  const [lists, setLists] = useState(loaded)
  const [failed, setFailed] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  const chosen = STARTER_SETS.find((set) => set.id === params.get('set'))
  const wanted = chosen?.id

  useEffect(() => {
    if (!wanted || lists) return undefined
    let current = true
    setFailed(false)
    import('../catalog/starterTools')
      .then((file) => {
        loaded = file.STARTER_TOOLS
        if (current) setLists(loaded)
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [wanted, lists])

  // On a phone the list opens under all six names, which can be below the screen.
  const picked = useRef(false)
  useEffect(() => {
    if (!picked.current || !wanted || !lists) return
    picked.current = false
    list.current?.scrollIntoView({ block: 'nearest' })
  }, [wanted, lists])

  const choose = (id: StarterSetId) => {
    picked.current = id !== wanted
    // Read from the address bar: the search box may have written to it a moment ago, on losing the focus.
    const next = new URLSearchParams(window.location.search)
    if (id === wanted) next.delete('set')
    else next.set('set', id)
    setParams(next, { replace: true })
  }

  const hidden = useHiddenCategories()
  const rows = (wanted && lists ? lists[wanted] : []).filter(([id]) => !hidden.has(getTool(id)?.category ?? 'Site'))
  const missing = rows.map(([id]) => id).filter((id) => !pins.includes(id))
  const pinAll = () => {
    const before = pins
    void setPins([...pins, ...missing])
    push({
      label: L(`Pinned ${missing.length} tools`, `${missing.length} उपकरण पिन किए गए`),
      undo: () => setPins(before),
    })
  }

  return (
    <section className="home-section" id="home-sets" aria-labelledby="home-sets-title">
      <div className="home-section-head">
        <div>
          <h2 id="home-sets-title">{L('What are you working on?', 'आप क्या काम कर रहे हैं?')}</h2>
          <p>{L('Pick one to see the tools for it.', 'कोई एक चुनें और उसके काम के उपकरण देखें।')}</p>
        </div>
      </div>
      <div className="starter-names">
        {STARTER_SETS.map(({ id, title, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className="starter-name"
            aria-expanded={id === wanted}
            aria-controls="starter-list"
            onClick={() => choose(id)}
          >
            <Icon size={18} aria-hidden="true" />
            {title[language]}
          </button>
        ))}
      </div>
      <div id="starter-list" ref={list} className="starter-list" hidden={!chosen}>
        <ErrorText>
          {failed && !lists
            ? L(
                'This list did not load. Check your connection and choose it again.',
                'यह सूची नहीं खुली। कनेक्शन देखें और इसे दोबारा चुनें।',
              )
            : null}
        </ErrorText>
        {chosen && rows.length ? (
          <>
            <h3>{L(`Tools for: ${chosen.title.en}`, `${chosen.title.hi} के उपकरण`)}</h3>
            <ul>
              {rows.map(([id, en, hi]) => {
                const tool = getTool(id)
                if (!tool) return null
                return (
                  <li key={id}>
                    <Link to={tool.path} style={{ '--cat': CATEGORY_META[tool.category].color } as CSSProperties}>
                      <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
                      <span>
                        <strong>{toolText(language, tool).title}</strong>
                        <span>{L(en, hi)}</span>
                      </span>
                    </Link>
                  </li>
                )
              })}
            </ul>
            <button type="button" className="btn btn-sm" disabled={!missing.length} onClick={pinAll}>
              {missing.length ? <Star size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
              {missing.length
                ? L('Pin these to the top', 'इन्हें सबसे ऊपर पिन करें')
                : L('All pinned at the top', 'सब ऊपर पिन हैं')}
            </button>
          </>
        ) : null}
      </div>
    </section>
  )
}
