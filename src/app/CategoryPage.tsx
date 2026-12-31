import type { CSSProperties } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChevronRight, Smartphone, Users, type LucideIcon } from 'lucide-react'
import { GAME_GROUPS, gameSections, gamesIn, GROUP_NAMES, isPhoneGame, isTwoPlayer } from '../catalog/gameGroups'
import { ToolIcon } from '../components/ToolIcon'
import { setCategoryHidden, useHiddenCategories } from '../lib/hiddenCategories'
import { useI18n } from '../lib/i18n'
import { CATEGORY_META, categoryTools, type ToolCategory, type ToolMeta } from '../registry'
import { CategoryNav } from './CategoryNav'
import { Finder } from './Finder'
import { SearchResults } from './SearchResults'
import { ToolGrid } from './ToolCard'
import { useSearchText } from './useSearchText'
import './categoryPage.css'

/** Small signs on a game's card. The words are there for screen readers. */
function GameMarks({ game }: { game: ToolMeta }) {
  const { language } = useI18n()
  const hi = language === 'hi'
  return (
    <>
      {isPhoneGame(game.id) ? (
        <span className="game-mark" title={hi ? 'फ़ोन पर अच्छा चलता है' : 'Good on a phone'}>
          <Smartphone size={13} aria-hidden="true" />
          <span className="visually-hidden">{hi ? ', फ़ोन पर अच्छा चलता है' : ', good on a phone'}</span>
        </span>
      ) : null}
      {isTwoPlayer(game.id) ? (
        <span className="game-mark" title={hi ? 'दो खिलाड़ी' : 'Two players'}>
          <Users size={13} aria-hidden="true" />
          <span className="visually-hidden">{hi ? ', दो खिलाड़ी' : ', two players'}</span>
        </span>
      ) : null}
    </>
  )
}

const marks = (game: ToolMeta) => <GameMarks game={game} />

type GameFilter = {
  id: string
  short: { en: string; hi: string }
  title: { en: string; hi: string }
  icon?: LucideIcon
  games: (all: ToolMeta[]) => ToolMeta[]
}

const TWO_PLAYERS = { en: 'Two players', hi: 'दो खिलाड़ी' }
const ON_PHONE = { en: 'Good on a phone', hi: 'फ़ोन पर अच्छे' }

const GAME_FILTERS: GameFilter[] = [
  ...GROUP_NAMES.map((group) => ({
    id: group.toLowerCase(),
    short: GAME_GROUPS[group].short,
    title: GAME_GROUPS[group],
    games: (all: ToolMeta[]) => gamesIn(group, all),
  })),
  // Their icons are the marks on the cards, so these two buttons also explain the marks.
  {
    id: 'two-players',
    short: TWO_PLAYERS,
    title: TWO_PLAYERS,
    icon: Users,
    games: (all) => all.filter((game) => isTwoPlayer(game.id)),
  },
  {
    id: 'phone',
    short: ON_PHONE,
    title: ON_PHONE,
    icon: Smartphone,
    games: (all) => all.filter((game) => isPhoneGame(game.id)),
  },
]

function Games({ all }: { all: ToolMeta[] }) {
  const { language } = useI18n()
  const hi = language === 'hi'
  const [params] = useSearchParams()
  const chosen = GAME_FILTERS.find((filter) => filter.id === params.get('kind'))
  const list = chosen?.games(all)

  return (
    <>
      <nav className="game-filters" aria-label={hi ? 'गेम छाँटें' : 'Kinds of game'}>
        <Link className="chip" to="/games" replace aria-current={chosen ? undefined : 'page'}>
          {hi ? 'सभी' : 'All'}
        </Link>
        {GAME_FILTERS.map((filter) => (
          <Link
            key={filter.id}
            className="chip"
            to={`/games?kind=${filter.id}`}
            replace
            aria-current={filter === chosen ? 'page' : undefined}
          >
            {filter.icon ? <filter.icon size={15} aria-hidden="true" /> : null}
            {filter.short[language]}
          </Link>
        ))}
      </nav>
      {chosen && list ? (
        <section className="home-section">
          <div className="home-section-head">
            <h2>{chosen.title[language]}</h2>
            <span className="home-section-count">{list.length}</span>
          </div>
          <ToolGrid tools={list} marks={marks} />
        </section>
      ) : (
        gameSections(all).map(({ id, title, games }) => (
          <section key={id} className="home-section" id={`games-${id}`}>
            <div className="home-section-head">
              <h2>{title[language]}</h2>
              <span className="home-section-count">{games.length}</span>
            </div>
            <ToolGrid tools={games} marks={marks} />
          </section>
        ))
      )}
    </>
  )
}

/** Every tool in one category, at the category's own address. */
export function CategoryPage({ category }: { category: ToolCategory }) {
  const { t, language } = useI18n()
  const { text, setText, keep } = useSearchText()
  const { icon, color, page } = CATEGORY_META[category]
  const hidden = useHiddenCategories().has(category)
  const all = categoryTools(category)
  const name = t(`category.${category}`)
  const many = t(`categoryMany.${category}`)
  const label = language === 'hi' ? `${all.length} ${many} में खोजें` : `Search ${all.length} ${many}`

  return (
    <div className="home category-page" style={{ '--cat': color } as CSSProperties}>
      <header className="category-head">
        <nav className="crumbs" aria-label={language === 'hi' ? 'आप यहाँ हैं' : 'Breadcrumb'}>
          <Link to="/">{t('nav.home')}</Link>
          <ChevronRight size={14} aria-hidden="true" />
          <span aria-current="page">{name}</span>
        </nav>
        <div className="category-title">
          <ToolIcon icon={icon} category={category} size="lg" />
          <div>
            <h1>{language === 'hi' ? page.hi.heading : page.heading}</h1>
            <p className="lede">{t(`categoryBlurb.${category}`)}</p>
          </div>
        </div>
        {all.length > 6 ? (
          <Finder text={text} setText={setText} keep={keep} among={all} label={label} placeholder={label} />
        ) : null}
      </header>

      {hidden ? (
        <div className="row">
          <p className="search-note">
            {language === 'hi'
              ? 'आपने यह श्रेणी होम, मेन्यू और खोज से छिपाई है।'
              : 'You have hidden this category from Home, the menu and search.'}
          </p>
          <button type="button" className="btn btn-sm" onClick={() => setCategoryHidden(category, false)}>
            {language === 'hi' ? 'फिर दिखाएँ' : 'Show it again'}
          </button>
        </div>
      ) : null}

      <CategoryNav current={category} text={text} />

      {text.trim() ? (
        <SearchResults text={text} onSearch={setText} category={category} />
      ) : category === 'Games' ? (
        <Games all={all} />
      ) : (
        <section className="home-section" aria-label={name}>
          <ToolGrid tools={all} />
        </section>
      )}
    </div>
  )
}
