import { Fragment, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Clock, House, Search, Star } from 'lucide-react'
import { Dialog } from '../components/Dialog'
import { ToolIcon } from '../components/ToolIcon'
import { useHiddenCategories } from '../lib/hiddenCategories'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { historyOn, readRecents } from '../lib/prefs'
import { arrange, useFolders } from '../lib/myTools'
import { usePins } from '../lib/usePins'
import { getTool, type ToolMeta } from '../registry'
import './bottomBar.css'
import './pins.css'

type Sheet = 'pinned' | 'recent'

/**
 * Home, Search, Pinned and Recent at the bottom edge, where a thumb reaches.
 * Shown on upright phones only (bottomBar.css), and not on a game, whose own
 * controls are down there.
 */
export function BottomBar({ onSearch }: { onSearch: () => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pathname } = useLocation()
  const [sheet, setSheet] = useState<Sheet | null>(null)
  useEffect(() => setSheet(null), [pathname])

  const button = (which: Sheet, label: string, Icon: typeof Star) => (
    <button type="button" aria-haspopup="dialog" onClick={() => setSheet(which)}>
      <Icon size={20} aria-hidden="true" />
      {label}
    </button>
  )

  return (
    <>
      <nav className="bottom-bar no-print" aria-label={L('Shortcuts', 'शॉर्टकट')}>
        <Link to="/" aria-current={pathname === '/' ? 'page' : undefined}>
          <House size={20} aria-hidden="true" />
          {L('Home', 'होम')}
        </Link>
        <button type="button" aria-haspopup="dialog" onClick={onSearch}>
          <Search size={20} aria-hidden="true" />
          {L('Search', 'खोजें')}
        </button>
        {button('pinned', L('Pinned', 'पिन किए'), Star)}
        {button('recent', L('Recent', 'हाल के'), Clock)}
      </nav>
      {sheet ? <ToolSheet which={sheet} onClose={() => setSheet(null)} /> : null}
    </>
  )
}

function ToolSheet({ which, onClose }: { which: Sheet; onClose: () => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pathname } = useLocation()
  const { pins } = usePins()
  const [recents, setRecents] = useState<string[] | null>(null)
  useEffect(() => {
    let live = true
    void readRecents()
      .catch(() => [])
      .then((ids) => live && setRecents(ids))
    return () => {
      live = false
    }
  }, [])

  const pinned = arrange(pins, useFolders())
  const hidden = useHiddenCategories()
  const seen = recents?.filter((id) => !hidden.has(getTool(id)?.category ?? 'Site')) ?? null
  const ids = which === 'pinned' ? pinned.order : seen
  const known = (some: string[]) => some.map(getTool).filter((tool): tool is ToolMeta => !!tool)
  const list = known(ids ?? [])
  const groups =
    which === 'pinned'
      ? [{ id: '', name: '', tools: pinned.loose }, ...pinned.folders].filter((group) => group.tools.length)
      : [{ id: '', name: '', tools: seen ?? [] }]
  const empty =
    which === 'pinned'
      ? L(
          'Nothing pinned yet. Open a tool and press the star beside its name to keep it here.',
          'अभी कुछ पिन नहीं है। कोई उपकरण खोलें और नाम के पास वाला तारा दबाएँ, वह यहाँ दिखेगा।',
        )
      : historyOn()
        ? L('Tools you open will show up here.', 'आप जो उपकरण खोलेंगे, वे यहाँ दिखेंगे।')
        : L(
            'BitKit is set not to remember which tools you open. You can change that in Data & settings.',
            'BitKit को आपके खोले उपकरण याद न रखने को कहा गया है। इसे डेटा और सेटिंग में बदल सकते हैं।',
          )

  return (
    <Dialog
      className="bottom-sheet"
      title={which === 'pinned' ? L('Pinned tools', 'पिन किए उपकरण') : L('Recent tools', 'हाल के उपकरण')}
      onClose={onClose}
    >
      {list.length ? (
        groups.map((group) => (
          <Fragment key={group.id}>
            {group.name ? <h3 className="pin-folder-name">{group.name}</h3> : null}
            <ul className="bottom-sheet-list">
              {known(group.tools).map((tool) => (
                <li key={tool.id}>
                  {/* The page that is open already: nothing would change, so the sheet has to close itself. */}
                  <Link to={tool.path} aria-current={tool.path === pathname ? 'page' : undefined} onClick={onClose}>
                    <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
                    {toolText(language, tool).title}
                  </Link>
                </li>
              ))}
            </ul>
          </Fragment>
        ))
      ) : ids ? (
        <p>{empty}</p>
      ) : null}
      {which === 'pinned' && list.length ? (
        <Link className="btn" to="/my-tools" onClick={onClose}>
          {L('Arrange and share', 'क्रम बदलें और शेयर करें')}
        </Link>
      ) : null}
    </Dialog>
  )
}
