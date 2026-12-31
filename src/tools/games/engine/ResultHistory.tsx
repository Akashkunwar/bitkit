import { Eraser, TrendingUp, Undo2 } from 'lucide-react'
import { lowerIsBetter } from '../../../lib/gameMerge'
import { lastResults, scoredRuns, trendOf } from '../../../lib/games/history'
import { gameKind } from '../../../lib/games/roster'
import { useI18n } from '../../../lib/i18n'
import { GameDialog } from './GameDialog'
import { loadStats } from './stats'
import { dateLocale } from '../../../lib/numberStyle'

/** Points on the small line. The list behind it has all fifty. */
const SHOWN = 20
const W = 200
const H = 44
const PAD = 5

const RESULT = {
  win: ['Won', 'जीते'],
  loss: ['Lost', 'हारे'],
  draw: ['Draw', 'बराबर'],
  done: ['Finished', 'पूरा'],
  none: ['Played', 'खेला'],
} as const

function useWords() {
  const { language } = useI18n()
  const hi = language === 'hi'
  return { hi, L: (en: string, hindi: string) => (hi ? hindi : en) }
}

/** The latest results as a line, or as a row of won and lost for games without a number. */
export function ResultTrend({ id, format }: { id: string; format: (value: number) => string }) {
  const { hi, L } = useWords()
  const { runs } = loadStats(id)
  const scores = scoredRuns(runs)
    .slice(-SHOWN)
    .map((run) => run.score)
  const trend = trendOf(scores, lowerIsBetter(id))
  if (trend) {
    const at = (point: { x: number; y: number }) => [PAD + point.x * (W - PAD * 2), H - PAD - point.y * (H - PAD * 2)]
    const best = at(trend.points[trend.best])
    const last = at(trend.points[trend.points.length - 1])
    const label = L(
      `Your last ${scores.length} results. Best of them ${format(scores[trend.best])}, latest ${format(scores[scores.length - 1])}.`,
      `आपके पिछले ${scores.length} नतीजे। सबसे अच्छा ${format(scores[trend.best])}, सबसे नया ${format(scores[scores.length - 1])}।`,
    )
    return (
      <svg className="game-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        <line className="game-trend-best" x1={PAD} x2={W - PAD} y1={best[1]} y2={best[1]} />
        <polyline points={trend.points.map((point) => at(point).join(',')).join(' ')} />
        <circle className="game-trend-top" cx={best[0]} cy={best[1]} r={3} />
        <circle className="game-trend-now" cx={last[0]} cy={last[1]} r={4} />
      </svg>
    )
  }
  const results = gameKind(id, 'none') === 'score' ? [] : lastResults(runs, 10)
  if (results.length < 2) return null
  const said = results.map((result) => RESULT[result][hi ? 1 : 0]).join(', ')
  return (
    <span
      className="game-form"
      role="img"
      aria-label={`${L('Your last results, newest last', 'आपके पिछले नतीजे, सबसे नया आख़िर में')}: ${said}`}
    >
      {results.map((result, index) => (
        <span key={index} data-result={result}>
          {hi ? { win: 'जी', loss: 'हा', draw: 'ब' }[result] : { win: 'W', loss: 'L', draw: 'D' }[result]}
        </span>
      ))}
    </span>
  )
}

export type ClearScores = {
  /** There is a best or a past score to clear. */
  has: boolean
  cleared: boolean
  clear: () => void
  undo: () => void
}

/** Clears the best score, and offers it back in the same place. */
export function ClearBest({ scores }: { scores: ClearScores }) {
  const { L } = useWords()
  if (scores.cleared) {
    return (
      <span className="game-clear">
        <span role="status">{L('Best score cleared.', 'सबसे अच्छा स्कोर मिट गया।')}</span>
        <button type="button" className="game-clear-btn" onClick={scores.undo}>
          <Undo2 size={13} aria-hidden="true" /> {L('Undo', 'वापस लाएँ')}
        </button>
      </span>
    )
  }
  if (!scores.has) return null
  return (
    <button
      type="button"
      className="game-clear-btn"
      onClick={scores.clear}
      title={L(
        'Removes the best score and the past scores of this game. Games played and wins stay.',
        'इस खेल का सबसे अच्छा और पुराने स्कोर मिटाता है। खेले गए खेल और जीत बने रहते हैं।',
      )}
    >
      <Eraser size={13} aria-hidden="true" /> {L('Clear best', 'सबसे अच्छा स्कोर मिटाएँ')}
    </button>
  )
}

/** Every kept result of this game or level, newest first, with its date. */
export function HistoryDialog({
  id,
  title,
  level,
  format,
  scores,
  onClose,
}: {
  id: string
  title: string
  level: string
  format: (value: number) => string
  scores: ClearScores
  onClose: () => void
}) {
  const { hi, L } = useWords()
  const { runs } = loadStats(id)
  const locale = dateLocale(hi ? 'hi' : 'en')
  const year = new Date().getFullYear()
  const day = (at: number) => {
    const date = new Date(at)
    return date.toLocaleString(locale, {
      day: 'numeric',
      month: 'short',
      year: date.getFullYear() === year ? undefined : 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
  }
  const scored = runs.some((run) => run.score !== null)
  const name = level ? `${title}, ${level}` : title
  return (
    <GameDialog title={`${L('Past results', 'पिछले नतीजे')}: ${name}`} onClose={onClose} className="game-history">
      {runs.length ? (
        <>
          <ResultTrend id={id} format={format} />
          <div className="game-history-list" tabIndex={0} role="region" aria-label={L('All results', 'सारे नतीजे')}>
            <table>
              <thead>
                <tr>
                  <th scope="col">{L('When', 'कब')}</th>
                  <th scope="col">{L('Result', 'नतीजा')}</th>
                  {scored ? <th scope="col">{L('Score', 'स्कोर')}</th> : null}
                </tr>
              </thead>
              <tbody>
                {[...runs].reverse().map((run, index) => (
                  <tr key={`${run.at}-${index}`}>
                    <td>{day(run.at)}</td>
                    <td>{RESULT[run.result][hi ? 1 : 0]}</td>
                    {scored ? <td>{run.score === null ? '–' : format(run.score)}</td> : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">
            {L('The last 50 games are kept, on this device only.', 'पिछले 50 खेल रखे जाते हैं, सिर्फ़ इसी डिवाइस पर।')}
          </p>
        </>
      ) : (
        <p>
          {L(
            'No finished games here yet. Results show up after you finish one.',
            'अभी यहाँ कोई पूरा खेल नहीं है। एक खेल पूरा करते ही नतीजा यहाँ दिखेगा।',
          )}
        </p>
      )}
      <ClearBest scores={scores} />
    </GameDialog>
  )
}

/** The trend on the result screen. Pressing it opens the full list. */
export function ResultHistory({
  id,
  format,
  onOpen,
}: {
  id: string
  format: (value: number) => string
  onOpen: () => void
}) {
  const { L } = useWords()
  return (
    <button
      type="button"
      className="game-trend-btn"
      onClick={onOpen}
      title={L('Show past results', 'पिछले नतीजे देखें')}
    >
      <ResultTrend id={id} format={format} />
      <span>
        <TrendingUp size={13} aria-hidden="true" /> {L('Past results', 'पिछले नतीजे')}
      </span>
    </button>
  )
}
