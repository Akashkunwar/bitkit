import { lazy, Suspense, useDeferredValue, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Gamepad2, Lightbulb, Zap } from 'lucide-react'
import { StatusText } from '../components/StatusText'
import { actionText, setPreset, type Action } from '../lib/actions'
import { askedPreset } from '../lib/askedSize'
import { announce } from '../lib/announce'
import { arrowThrough } from '../lib/gridKeys'
import { useHiddenCategories } from '../lib/hiddenCategories'
import { toolText } from '../lib/hiTools'
import { useI18n } from '../lib/i18n'
import { useNicknames } from '../lib/myTools'
import { suggestSpellings } from '../lib/spelling'
import { categoryTools, findTools, popularTools, shownTools, type ToolCategory, type ToolMeta } from '../registry'
import { EnterHint, RESULTS_ID } from './Finder'
import { answerLine } from './answerText'
import { AnswerCard, CannotCard } from './SearchAnswer'
import { asTyped, countRows, searchEverything, searchNote, type Everything } from './searchEverything'
import { ToolGrid } from './ToolCard'
import { useSearchHelp } from './useSearchHelp'

const FeedbackDialog = lazy(() => import('./FeedbackDialog'))

/** Long enough that a screen reader is not interrupted on every letter. */
const SETTLED_MS = 700

type Props = {
  text: string
  /** Search for something else instead. */
  onSearch: (text: string) => void
  /** Only this category is searched, and no actions. */
  category?: ToolCategory
  /** Runs an action, such as "Shrink a PDF under 1MB". */
  onRun?: (action: Action) => void
  /** What the last action had to say. */
  message?: string | null
}

function Actions({ list, onRun }: { list: Action[]; onRun: (action: Action) => void }) {
  const { t, language } = useI18n()
  return (
    <div className="search-actions">
      <h3 className="search-subhead">{t('palette.actions')}</h3>
      <div className="suggest-grid">
        {list.map((action) => {
          const { label, hint } = actionText(language, action)
          return (
            <button key={action.id} type="button" className="suggest-item search-action" onClick={() => onRun(action)}>
              <span className="tool-icon" aria-hidden="true">
                <Zap size={16} />
              </span>
              <span>
                <strong>{label}</strong>
                <span>{hint}</span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function SearchResults({ text, onSearch, category, onRun, message }: Props) {
  const { t, language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [asking, setAsking] = useState(false)
  const query = useDeferredValue(text).trim()
  const help = useSearchHelp(!category)
  const nicknames = useNicknames()
  const hidden = useHiddenCategories()
  const result = useMemo<Omit<Everything, 'rows'>>(
    () =>
      category
        ? { ...findTools(query, categoryTools(category)), actions: [], actionsFirst: false }
        : searchEverything(query, { help, nicknames, hidden }),
    [category, query, help, nicknames, hidden],
  )
  const { tools: found, meant, pair, actions, actionsFirst, answer, cannot } = result
  // An action that answers the search leaves nothing to apologise for.
  const close = result.close && !actionsFirst
  const elsewhere = useMemo(() => {
    if (!category || (found.length && !close)) return 0
    const all = findTools(query, shownTools(hidden))
    return all.close ? 0 : all.tools.length
  }, [category, query, found, close, hidden])
  const spellings = useMemo(
    () =>
      pair || (found.length && !close && !meant)
        ? []
        : suggestSpellings(shownTools(hidden), query).filter((one) => one !== meant),
    [found, close, meant, pair, query, hidden],
  )

  const name = category ? t(`category.${category}`) : ''
  const many = category ? t(`categoryMany.${category}`) : ''
  const top = actionsFirst ? actionText(language, actions[0]).label : found[0] ? toolText(language, found[0]).title : ''
  const count = countRows(found.length, actions.length, language)
  const nothing = !found.length && !actions.length
  // Somebody may be looking for a game under a name it does not have here.
  const maybeGame =
    !category &&
    !hidden.has('Games') &&
    !answer &&
    !cannot &&
    (nothing || (close && /\bgames?\b|गेम|खेल|\bkhel/i.test(query)))
  const note = searchNote(result, query, language)
  const heading = answer
    ? L('Tools for this', 'इसके उपकरण')
    : cannot
      ? L('Closest tools', 'मिलते-जुलते उपकरण')
      : nothing
        ? t('home.noMatch', { query: asTyped(query) })
        : category
          ? L(`${count} in ${name}`, `${name} में ${count}`)
          : count

  const enter = L(`Press Enter for ${top}.`, `${top} के लिए Enter दबाएँ।`)
  const said = (
    answer
      ? [answerLine(answer), L('Press Enter to copy it.', 'कॉपी करने के लिए Enter दबाएँ।')]
      : cannot
        ? [cannot.title[language], cannot.why[language]]
        : [nothing ? heading : L(`${heading} found.`, `${heading} मिले।`), note, nothing ? '' : enter]
  )
    .filter(Boolean)
    .join(' ')
  useEffect(() => {
    const timer = window.setTimeout(() => announce(said), SETTLED_MS)
    return () => window.clearTimeout(timer)
  }, [said])

  /** "Compress pdf to 200kb" opens the tool with 200 KB filled in. */
  const handOver = (tool: ToolMeta) => {
    const preset = askedPreset(tool.id, query)
    if (preset) setPreset(tool.id, preset)
  }

  const gameHint = maybeGame ? (
    <div className="search-ask">
      <p>
        {L(
          'Looking for a game? Ours have names of their own, and are sorted by kind.',
          'कोई गेम खोज रहे हैं? यहाँ के गेम के अपने नाम हैं, और वे किस्म के हिसाब से लगे हैं।',
        )}
      </p>
      <Link className="btn" to="/games">
        <Gamepad2 size={16} aria-hidden="true" />
        {L('See all games', 'सभी गेम देखें')}
      </Link>
    </div>
  ) : null

  const everywhere = `/?q=${encodeURIComponent(query)}`

  return (
    <section
      className="home-section"
      id={RESULTS_ID}
      aria-label={L('Search results', 'खोज के नतीजे')}
      onKeyDown={(event) =>
        arrowThrough(event, 'a.tool-card-link, .search-action', () =>
          document.querySelector<HTMLElement>('.finder-input input'),
        )
      }
    >
      {answer ? <AnswerCard answer={answer} /> : null}
      {cannot ? <CannotCard cannot={cannot} /> : null}
      {answer ? <StatusText tone="quiet">{message}</StatusText> : null}
      <div className="home-section-head search-head">
        <h2>{heading}</h2>
        {top && !answer && !cannot && (actionsFirst || !close) ? <EnterHint title={top} /> : null}
      </div>
      {category ? (
        <p className="search-note">
          {elsewhere
            ? L(`Only ${many} are searched here. `, `यहाँ सिर्फ़ ${many} में खोजा जाता है। `)
            : L(`Showing only ${many}. `, `सिर्फ़ ${many} दिख रहे हैं। `)}
          <Link to={everywhere}>
            {elsewhere
              ? L(`See ${elsewhere} in other categories`, `बाकी श्रेणियों में ${elsewhere} देखें`)
              : L('Search all tools and games', 'सभी उपकरणों और गेम में खोजें')}
          </Link>
        </p>
      ) : null}
      {note ? <p className="search-note">{note}</p> : null}
      {result.outOfSight ? (
        <p className="search-note">
          {L(
            `${result.outOfSight} more ${result.outOfSight === 1 ? 'is' : 'are'} in categories you have hidden. `,
            `${result.outOfSight} और उन श्रेणियों में हैं जो आपने छिपाई हैं। `,
          )}
          <Link to="/settings#categories">{L('Choose what to show', 'चुनें कि क्या दिखे')}</Link>
        </p>
      ) : null}
      {spellings.length ? (
        <p className="search-meant">
          <span>{L('Did you mean', 'क्या आप यह खोज रहे थे')}</span>
          {spellings.map((spelling) => (
            <button key={spelling} type="button" className="chip" onClick={() => onSearch(spelling)}>
              {spelling}
            </button>
          ))}
        </p>
      ) : null}

      {actionsFirst && onRun ? <Actions list={actions} onRun={onRun} /> : null}
      {answer ? null : <StatusText tone="quiet">{message}</StatusText>}

      {/* Above the popular tools, or it would be off the screen. */}
      {nothing ? gameHint : null}
      {found.length ? (
        <ToolGrid tools={found} showTag={!category} onOpen={handOver} />
      ) : actions.length ? null : (
        <>
          <h3 className="search-subhead">{L('Popular tools', 'लोकप्रिय उपकरण')}</h3>
          <ToolGrid
            tools={popularTools()
              .filter((tool) => !hidden.has(tool.category))
              .slice(0, 6)}
            showTag
          />
        </>
      )}

      {!actionsFirst && actions.length && onRun ? <Actions list={actions} onRun={onRun} /> : null}

      {nothing ? null : gameHint}
      {nothing || close ? (
        <div className="search-ask">
          <p>{L('Cannot find what you need?', 'जो चाहिए वह नहीं मिला?')}</p>
          <button type="button" className="btn" onClick={() => setAsking(true)}>
            <Lightbulb size={16} aria-hidden="true" />
            {L('Request this tool', 'यह उपकरण माँगें')}
          </button>
        </div>
      ) : null}
      {asking ? (
        <Suspense fallback={null}>
          <FeedbackDialog
            kind="idea"
            about={{ en: 'BitKit', shown: 'BitKit' }}
            start={query}
            onClose={() => setAsking(false)}
          />
        </Suspense>
      ) : null}
    </section>
  )
}
