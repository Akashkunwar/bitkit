import { useCallback, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Check, Star } from 'lucide-react'
import { ToolIcon } from '../components/ToolIcon'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { useSingleKeys } from '../lib/singleKeys'
import { MOST_FOLDERS, readSet, saveFolders, setNumberKeysOn, useFolders, useNumberKeys } from '../lib/myTools'
import { useUndo } from '../lib/undo'
import { setPins, usePins } from '../lib/usePins'
import { getTool, type ToolMeta } from '../registry'
import { SitePage } from './pages/SitePage'
import { PinList } from './PinList'
import { ALL_PINS, ShareTools } from './ShareTools'
import { ShortNames } from './ShortNames'
import { ToolChooser } from './ToolChooser'
import './myTools.css'

/** A list that came with the link, with one button to pin all of it. */
function SharedSet({ hash }: { hash: string }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pins } = usePins()
  const folders = useFolders()
  const { push } = useUndo()
  const set = useMemo(() => readSet(hash), [hash])
  if (!set) {
    return (
      <section className="panel shared-set">
        <h2>{L('This list cannot be read', 'यह सूची पढ़ी नहीं जा सकी')}</h2>
        <p>
          {L(
            'The link is not complete. Ask for it again, and copy all of it.',
            'लिंक पूरा नहीं है। इसे दोबारा मँगाएँ और पूरा कॉपी करें।',
          )}
        </p>
      </section>
    )
  }
  const list = set.tools.map(getTool).filter((tool): tool is ToolMeta => !!tool)
  const lost = set.tools.length - list.length
  const missing = list.filter((tool) => !pins.includes(tool.id)).map((tool) => tool.id)

  const pinAll = () => {
    const before = { pins, folders }
    void setPins([...pins, ...missing])
    // The name is worth keeping, so the new tools go into a folder called that.
    const filed = new Set(folders.flatMap((folder) => folder.tools))
    const free = missing.filter((id) => !filed.has(id))
    const same = folders.find((folder) => folder.name.toLowerCase() === set.name.toLowerCase())
    if (set.name && free.length && (same || folders.length < MOST_FOLDERS)) {
      void saveFolders(
        same
          ? folders.map((folder) => (folder === same ? { ...folder, tools: [...folder.tools, ...free] } : folder))
          : [...folders, { id: crypto.randomUUID(), name: set.name, tools: free }],
      )
    }
    push({
      label: L(
        `Pinned ${missing.length} ${missing.length === 1 ? 'tool' : 'tools'}`,
        `${missing.length} उपकरण पिन किए गए`,
      ),
      undo: async () => {
        await Promise.all([setPins(before.pins), saveFolders(before.folders)])
      },
    })
  }

  return (
    <section className="panel shared-set" aria-labelledby="shared-set-title">
      <h2 id="shared-set-title">{set.name || L('A list of tools', 'उपकरणों की सूची')}</h2>
      <ul className="shared-set-list">
        {list.map((tool) => (
          <li key={tool.id}>
            <Link to={tool.path}>
              <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
              <span>
                <strong>{toolText(language, tool).title}</strong>
                <span>{toolText(language, tool).blurb}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {lost ? (
        <p className="hint">
          {L(
            `${lost} ${lost === 1 ? 'tool' : 'tools'} in the link ${lost === 1 ? 'is' : 'are'} not in BitKit.`,
            `लिंक के ${lost} उपकरण BitKit में नहीं हैं।`,
          )}
        </p>
      ) : null}
      {list.length ? (
        <button type="button" className="btn btn-primary" disabled={!missing.length} onClick={pinAll}>
          {missing.length ? <Star size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}
          {missing.length ? L('Pin all', 'सबको पिन करें') : L('All pinned', 'सब पिन हैं')}
        </button>
      ) : null}
      {pins.length ? (
        <p>
          <Link to="/my-tools">{L('Arrange my pinned tools', 'मेरे पिन किए उपकरण क्रम में लगाएँ')}</Link>
        </p>
      ) : null}
    </section>
  )
}

/** Pinned tools in order and in folders, short names, number keys, and lists to share. */
export function MyTools() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { hash } = useLocation()
  const { pins, isPinned, toggle } = usePins()
  const keys = useNumberKeys()
  const singleKeys = useSingleKeys()
  const [source, setSource] = useState(ALL_PINS)
  const skip = useCallback((tool: ToolMeta) => isPinned(tool.id), [isPinned])

  const share = (from: string) => {
    setSource(from)
    window.requestAnimationFrame(() => {
      const section = document.getElementById('share-tools')
      section?.scrollIntoView({ block: 'start' })
      section?.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true })
    })
  }

  // Somebody who follows a link came for the list, not to arrange pins.
  if (hash.startsWith('#set=')) {
    return (
      <SitePage
        icon={Star}
        badge={L('A shared list', 'शेयर की गई सूची')}
        title={L('Tools shared with you', 'आपके लिए भेजे गए उपकरण')}
        lede={L(
          'Open one, or pin them all to have them at the top of BitKit.',
          'कोई भी खोलें, या सबको पिन करें ताकि वे BitKit में सबसे ऊपर रहें।',
        )}
      >
        <SharedSet hash={hash} />
      </SitePage>
    )
  }

  return (
    <SitePage
      icon={Star}
      badge={L('My tools', 'मेरे उपकरण')}
      title={L('Your pinned tools', 'आपके पिन किए उपकरण')}
      lede={L(
        'Put them in the order you like and sort them into folders. They are at the top of Home, the menu and the search.',
        'इन्हें अपने क्रम में लगाएँ और फ़ोल्डरों में बाँटें। ये होम, मेन्यू और खोज में सबसे ऊपर रहते हैं।',
      )}
    >
      <section className="my-tools-part" aria-labelledby="my-pins">
        <h2 id="my-pins">{L('Pinned', 'पिन किए')}</h2>
        {pins.length ? (
          <p className="hint">
            {L(
              'Drag a tool by its dots, or use the arrow keys on them.',
              'बिंदुओं से पकड़कर खींचें, या उन पर तीर वाली कुंजियाँ दबाएँ।',
            )}
          </p>
        ) : (
          <p>
            {L(
              'Nothing is pinned yet. Add a tool here, or press the star on any tool.',
              'अभी कुछ पिन नहीं है। यहाँ कोई उपकरण जोड़ें, या किसी भी उपकरण का तारा दबाएँ।',
            )}
          </p>
        )}
        <PinList onShare={share} />
        <ToolChooser
          label={L('Pin another tool', 'एक और उपकरण पिन करें')}
          skip={skip}
          action={() => <Star size={16} aria-hidden="true" />}
          onChoose={(tool) => toggle(tool.id)}
        />
      </section>

      {pins.length ? (
        <section className="my-tools-part" id="share-tools" aria-labelledby="share-tools-title">
          <h2 id="share-tools-title" tabIndex={-1}>
            {L('Share a list', 'सूची शेयर करें')}
          </h2>
          <p className="hint">
            {L(
              'Whoever opens the link sees the tools and can pin them all at once.',
              'लिंक खोलने वाले को ये उपकरण दिखेंगे और वह सबको एक साथ पिन कर सकेगा।',
            )}
          </p>
          <ShareTools source={source} onSource={setSource} />
        </section>
      ) : null}

      <section className="my-tools-part" aria-labelledby="my-names">
        <h2 id="my-names">{L('Short names', 'छोटे नाम')}</h2>
        <p className="hint">
          {L(
            'Type a short name in the search and that tool comes first.',
            'खोज में छोटा नाम लिखें, वही उपकरण सबसे पहले आएगा।',
          )}
        </p>
        <ShortNames />
      </section>

      <section className="my-tools-part" aria-labelledby="my-keys">
        <h2 id="my-keys">{L('Number keys', 'अंकों वाली कुंजियाँ')}</h2>
        <label className="switch">
          <input
            type="checkbox"
            checked={keys && singleKeys}
            disabled={!singleKeys}
            onChange={(event) => setNumberKeysOn(event.target.checked)}
          />
          {L('Open the first nine pinned tools with 1 to 9', 'पहले नौ पिन किए उपकरण 1 से 9 दबाकर खोलें')}
        </label>
        <p className="hint">
          {singleKeys ? (
            L(
              'For a keyboard. Inside a tool, where numbers are for typing, press G, the number, then Enter.',
              'कीबोर्ड के लिए। उपकरण के अंदर अंक लिखने के काम आते हैं, इसलिए वहाँ G, फिर अंक, फिर Enter दबाएँ।',
            )
          ) : (
            <>
              {L('Shortcuts of one key are switched off. ', 'एक कुंजी वाले शॉर्टकट बंद हैं। ')}
              <Link to="/settings#keys">{L('Change this', 'इसे बदलें')}</Link>
            </>
          )}
        </p>
      </section>
    </SitePage>
  )
}
