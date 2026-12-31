import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Award, ChevronDown, Trash2 } from 'lucide-react'
import '../../gameStyles'
import './gameStats.css'
import { Segmented } from '../../components/Segmented'
import { ToolIcon } from '../../components/ToolIcon'
import { ToolLayout } from '../../components/ToolLayout'
import {
  formatBest,
  formatSpent,
  overall,
  statKeys,
  summarize,
  type GameSummary,
  type LevelSummary,
} from '../../lib/games/summary'
import { BADGES, OVERALL, OVERALL_BADGES } from '../../lib/games/badges'
import { GAME_ROSTER } from '../../lib/games/roster'
import { winRate, type GameStats } from '../../lib/games/stats'
import { toolText } from '../../lib/hiTools'
import { useI18n } from '../../lib/i18n'
import { CATEGORY_META, tools } from '../../registry'
import { awardAll, earnedBadges } from './engine/awards'
import { BadgeList, BadgesDialog } from './engine/Badges'
import { GameDialog } from './engine/GameDialog'
import { erase, read, storedKeys, useSetting } from './engine/store'
import { dateLocale, showNumber } from '../../lib/numberStyle'

type Sort = 'recent' | 'played' | 'time' | 'name'

function useWords() {
  const { language } = useI18n()
  const hi = language === 'hi'
  return { hi, language, L: (en: string, hindi: string) => (hi ? hindi : en) }
}

function Figure({ label, children, note }: { label: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        {children}
        {note ? <small>{note}</small> : null}
      </dd>
    </div>
  )
}

function dayText(at: number, hi: boolean) {
  const date = new Date(at)
  const start = new Date()
  start.setHours(0, 0, 0, 0)
  if (at >= start.getTime()) return hi ? 'आज' : 'Today'
  if (at >= start.getTime() - 864e5) return hi ? 'कल' : 'Yesterday'
  const thisYear = date.getFullYear() === start.getFullYear()
  return date.toLocaleDateString(dateLocale(hi ? 'hi' : 'en'), {
    day: 'numeric',
    month: 'short',
    year: thisYear ? undefined : 'numeric',
  })
}

function tally(stats: GameStats, L: (en: string, hi: string) => string) {
  const parts = [
    L(`${stats.won} won`, `${stats.won} जीते`),
    L(`${stats.lost} lost`, `${stats.lost} हारे`),
    stats.drawn ? L(`${stats.drawn} drawn`, `${stats.drawn} बराबर`) : '',
  ]
  return parts.filter(Boolean).join(', ')
}

function LevelTable({ game }: { game: GameSummary }) {
  const { hi, L } = useWords()
  const solved = game.info.kind !== 'score' || game.levels.some((level) => winRate(level.stats) !== null)
  const best = game.levels.some((level) => level.best !== null)
  const cell = (level: LevelSummary) => {
    const rate = winRate(level.stats)
    return rate === null ? '–' : `${rate}%`
  }
  return (
    <details className="gst-levels">
      <summary>
        {L('Details', 'पूरा ब्योरा')} <ChevronDown size={15} aria-hidden="true" />
      </summary>
      <div className="gst-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">{L('Mode', 'मोड')}</th>
              <th scope="col">{L('Played', 'खेले')}</th>
              {solved ? <th scope="col">{L('Won', 'जीते')}</th> : null}
              {best ? <th scope="col">{L('Best', 'सबसे अच्छा')}</th> : null}
              <th scope="col">{L('Time', 'समय')}</th>
            </tr>
          </thead>
          <tbody>
            {game.levels.map((level) => (
              <tr key={level.id}>
                <th scope="row">{level.name?.[hi ? 1 : 0] ?? L('All', 'सब')}</th>
                <td>{level.stats.played || '–'}</td>
                {solved ? <td>{cell(level)}</td> : null}
                {best ? <td>{level.best === null ? '–' : formatBest(level.best, level.format, hi)}</td> : null}
                <td>{level.stats.seconds ? formatSpent(level.stats.seconds, hi) : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

/** How many of a game's badges are earned. */
function countOf(name: string, all: { id: string }[]) {
  const have = earnedBadges(name)
  return { got: all.filter((badge) => have[badge.id]).length, of: all.length }
}

function GameCard({ game, onClear, onBadges }: { game: GameSummary; onClear: () => void; onBadges: () => void }) {
  const { hi, language, L } = useWords()
  const tool = tools.find((item) => item.id === game.id)
  if (!tool) return null
  const title = toolText(language, tool).title
  const { stats, best, info } = game
  const rate = winRate(stats)
  const badges = countOf(game.id, BADGES[game.id] ?? [])
  const bestLevel = best && game.levels.length > 1 ? best.name?.[hi ? 1 : 0] : undefined
  return (
    <li className="gst-card">
      <div className="gst-head">
        <ToolIcon icon={tool.icon} category={tool.category} size="sm" />
        <h3>
          <Link to={tool.path}>{title}</Link>
        </h3>
        <button
          type="button"
          className="icon-btn icon-btn-sm"
          onClick={onClear}
          aria-label={L(`Clear the numbers for ${title}`, `${title} के आँकड़े मिटाएँ`)}
          title={L('Clear', 'मिटाएँ')}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>
      <dl className="gst-figures">
        {/* Bests from before games were counted have no number of games or time to go with them. */}
        {stats.played ? (
          <Figure
            label={L('Played', 'खेले')}
            note={stats.last ? `${L('Last', 'आखिरी बार')}: ${dayText(stats.last, hi)}` : undefined}
          >
            {stats.played}
          </Figure>
        ) : null}
        {best ? (
          <Figure label={info.bestLabel?.[hi ? 1 : 0] ?? L('Best', 'सबसे अच्छा')} note={bestLevel}>
            {formatBest(best.best ?? 0, best.format, hi)}
          </Figure>
        ) : null}
        {rate !== null ? (
          <>
            <Figure label={L('Win rate', 'जीत की दर')} note={tally(stats, L)}>
              {rate}%
            </Figure>
            <Figure
              label={L('Win streak', 'लगातार जीत')}
              note={L(`Longest ${stats.bestStreak}`, `सबसे लंबी ${stats.bestStreak}`)}
            >
              {stats.streak}
            </Figure>
          </>
        ) : null}
        {stats.seconds ? (
          <Figure label={L('Time played', 'खेलने का समय')}>{formatSpent(stats.seconds, hi)}</Figure>
        ) : null}
      </dl>
      {rate !== null ? (
        <span className="gst-meter" style={{ '--w': `${rate}%` } as CSSProperties} aria-hidden="true" />
      ) : null}
      {badges.of ? (
        <button
          type="button"
          className="gst-badges"
          onClick={onBadges}
          aria-label={L(
            `${title}: ${badges.got} of ${badges.of} badges`,
            `${title}: ${badges.of} में से ${badges.got} बैज`,
          )}
        >
          <Award size={15} aria-hidden="true" />
          {L(`${badges.got} of ${badges.of} badges`, `${badges.of} में से ${badges.got} बैज`)}
        </button>
      ) : null}
      {game.levels.length > 1 ? <LevelTable game={game} /> : null}
    </li>
  )
}

export default function GameStatsTool() {
  const { hi, language, L } = useWords()
  const [sort, setSort] = useSetting<Sort>('stats', 'sort', 'recent')
  const [seen, setSeen] = useState(0)
  /** What the open question would clear: one game, everything, or nothing. */
  const [asking, setAsking] = useState<string | null>(null)
  const [said, setSaid] = useState('')
  const [badgesOf, setBadgesOf] = useState<string | null>(null)
  const games = useMemo(() => {
    // Scores from before badges existed count too.
    awardAll()
    return summarize(storedKeys(), (key) => read<unknown>(key, null))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seen])
  const goals = countOf(OVERALL, OVERALL_BADGES)
  const badges = games.reduce((sum, game) => sum + countOf(game.id, BADGES[game.id] ?? []).got, goals.got)
  const all = overall(games)
  const rate = winRate(all)
  const titleOf = (id: string) => {
    const tool = tools.find((item) => item.id === id)
    return tool ? toolText(language, tool).title : id
  }

  // A game played in another tab shows up when this page is looked at again.
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) setSeen((value) => value + 1)
    }
    // A run given up by coming here is filed as its page goes, just after this one is first drawn.
    refresh()
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('storage', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [])

  const shown = [...games].sort((a, b) => {
    const byName = titleOf(a.id).localeCompare(titleOf(b.id), hi ? 'hi' : 'en')
    if (sort === 'name') return byName
    if (sort === 'played') return b.stats.played - a.stats.played || byName
    if (sort === 'time') return b.stats.seconds - a.stats.seconds || byName
    return b.stats.last - a.stats.last || byName
  })
  const unplayed = Object.keys(GAME_ROSTER).length - games.length

  const clear = () => {
    const keys = storedKeys()
    const targets = asking === 'all' ? games.map((game) => game.id) : asking ? [asking] : []
    targets.flatMap((id) => statKeys(id, keys)).forEach(erase)
    setSaid(
      asking === 'all'
        ? L('All game numbers cleared.', 'सारे आँकड़े मिटा दिए गए।')
        : L(`${titleOf(asking ?? '')} cleared.`, `${titleOf(asking ?? '')} के आँकड़े मिटा दिए गए।`),
    )
    setAsking(null)
    setSeen((value) => value + 1)
  }

  return (
    <ToolLayout
      title="Game Statistics"
      lede="Games played, win rate, streaks, best results and time for every game. All of it is kept on this device."
    >
      <div className="stack gst">
        <p className="visually-hidden" role="status">
          {said}
        </p>
        {games.length ? (
          <>
            <div className="stat-grid">
              <div className="stat">
                <span className="stat-label">{L('Games played', 'कुल खेल')}</span>
                <strong className="stat-value">{showNumber(all.played)}</strong>
              </div>
              <div className="stat">
                <span className="stat-label">{L('Time played', 'खेलने का समय')}</span>
                <strong className="stat-value">{formatSpent(all.seconds, hi)}</strong>
              </div>
              <div className="stat">
                <span className="stat-label">{L('Win rate', 'जीत की दर')}</span>
                <strong className="stat-value">{rate === null ? '–' : `${rate}%`}</strong>
              </div>
              <div className="stat">
                <span className="stat-label">{L('Longest win streak', 'सबसे लंबी लगातार जीत')}</span>
                <strong className="stat-value">{all.bestStreak}</strong>
              </div>
              <div className="stat">
                <span className="stat-label">{L('Badges earned', 'मिले बैज')}</span>
                <strong className="stat-value">{badges}</strong>
              </div>
            </div>
            <details className="gst-goals">
              <summary>
                <Award size={16} aria-hidden="true" />
                {L(
                  `Goals across all games: ${goals.got} of ${goals.of}`,
                  `सारे खेलों के लक्ष्य: ${goals.of} में से ${goals.got}`,
                )}
                <ChevronDown size={15} aria-hidden="true" />
              </summary>
              <BadgeList name={OVERALL} />
            </details>
            <div className="gst-bar">
              <Segmented
                label={L('Sort by', 'क्रम')}
                value={sort}
                onChange={setSort}
                options={[
                  { value: 'recent', label: L('Recent', 'हाल के') },
                  { value: 'played', label: L('Most played', 'ज़्यादा खेले') },
                  { value: 'time', label: L('Time', 'समय') },
                  { value: 'name', label: L('Name', 'नाम') },
                ]}
              />
              <button type="button" className="btn btn-sm" onClick={() => setAsking('all')}>
                <Trash2 size={14} aria-hidden="true" /> {L('Clear all', 'सब मिटाएँ')}
              </button>
            </div>
            <ul className="gst-list">
              {shown.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  onClear={() => setAsking(game.id)}
                  onBadges={() => setBadgesOf(game.id)}
                />
              ))}
            </ul>
          </>
        ) : (
          <div className="empty-state">
            <p>
              {L(
                'Nothing here yet. Finish a game and its numbers show up on this page.',
                'अभी यहाँ कुछ नहीं है। कोई खेल पूरा करें, उसके आँकड़े यहाँ दिखेंगे।',
              )}
            </p>
          </div>
        )}
        <p className="gst-more">
          {games.length && unplayed > 0
            ? L(`${unplayed} games you have not tried yet. `, `${unplayed} खेल आपने अभी नहीं खेले। `)
            : ''}
          <Link to={CATEGORY_META.Games.path}>{L('See all games', 'सारे खेल देखें')}</Link>
        </p>
      </div>
      {badgesOf ? <BadgesDialog id={badgesOf} title={titleOf(badgesOf)} onClose={() => setBadgesOf(null)} /> : null}
      {asking ? (
        <GameDialog
          title={
            asking === 'all'
              ? L('Clear every game?', 'सारे खेलों के आँकड़े मिटाएँ?')
              : L(`Clear ${titleOf(asking)}?`, `${titleOf(asking)} के आँकड़े मिटाएँ?`)
          }
          onClose={() => setAsking(null)}
        >
          <p>
            {L(
              'This removes games played, wins, streaks, time and best results. It cannot be undone. Badges, top ten lists, unfinished games, daily calendars and settings stay.',
              'इससे खेले गए खेल, जीत, सिलसिले, समय और सबसे अच्छे नतीजे मिट जाएँगे। इसे वापस नहीं ला सकते। बैज, टॉप टेन की सूचियाँ, अधूरे खेल, रोज़ के कैलेंडर और सेटिंग बने रहेंगे।',
            )}
          </p>
          <div className="gst-ask">
            <button type="button" className="btn" onClick={() => setAsking(null)}>
              {L('Keep them', 'रहने दें')}
            </button>
            <button type="button" className="btn btn-danger" onClick={clear}>
              <Trash2 size={15} aria-hidden="true" /> {L('Clear', 'मिटाएँ')}
            </button>
          </div>
        </GameDialog>
      ) : null}
    </ToolLayout>
  )
}
