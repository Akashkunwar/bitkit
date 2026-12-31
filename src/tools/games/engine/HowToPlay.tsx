import { useEffect, useState } from 'react'
import { useI18n } from '../../../lib/i18n'
import { padHelp } from '../../../lib/games/gamepad'
import type { HowTo, HowToGrid } from '../../../lib/games/howto/types'
import { GameDialog } from './GameDialog'

type Found = { how: HowTo | null; grid: HowToGrid | null; tips: string[] }

/** The rules live in their own files, one per language, loaded the first time someone asks. */
async function loadHowTo(id: string, language: string): Promise<Found> {
  const [words, advice, pictures] = await Promise.all([
    language === 'hi' ? import('../../../lib/games/howto/hi') : import('../../../lib/games/howto/en'),
    language === 'hi' ? import('../../../lib/games/howto/tipsHi') : import('../../../lib/games/howto/tipsEn'),
    import('../../../lib/games/howto/grids'),
  ])
  // `sudoku.easy` uses the rules of `sudoku`; a test such as `bench.aim` has its own.
  const parts = id.split('.')
  const names = parts.map((_, at) => parts.slice(0, parts.length - at).join('.'))
  const name = names.find((entry) => words.HOW_TO[entry]) ?? id
  return { how: words.HOW_TO[name] ?? null, grid: pictures.GRIDS[name] ?? null, tips: advice.TIPS[name] ?? [] }
}

/** A few cells of the board, drawn small. A mark in front of a cell colours it: see grids.ts. */
function ExampleGrid({ grid, label }: { grid: HowToGrid; label: string }) {
  return (
    <div
      className="how-grid"
      role="img"
      aria-label={label}
      style={{ gridTemplateColumns: `repeat(${grid.rows[0].length}, 1fr)` }}
      data-look={grid.look}
    >
      {grid.rows.flatMap((row, r) =>
        row.map((cell, c) => {
          const mark = /^[*!?~]/.test(cell) && cell.length > 1 ? cell[0] : ''
          return (
            <span key={`${r}-${c}`} data-mark={mark || undefined} data-blank={cell === '.' || undefined}>
              {cell === '.' ? '' : mark ? cell.slice(1) : cell}
            </span>
          )
        }),
      )}
    </div>
  )
}

/**
 * How to play: the aim, the rules, what fingers do, what keys do, and one
 * example worked through, then a few tips. Every game has one, on every kind of device.
 */
export function HowToPlay({
  id,
  title,
  help,
  howTo,
  onClose,
}: {
  id: string
  title: string
  help: Array<[string, string]>
  /** A game's own text, for one that is not in the shared files. */
  howTo?: HowTo
  onClose: () => void
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [data, setData] = useState<Found | null>(howTo ? { how: howTo, grid: null, tips: [] } : null)
  const [failed, setFailed] = useState(false)
  const [keys] = useState(() => window.matchMedia?.('(any-hover: hover), (any-pointer: fine)').matches ?? true)

  useEffect(() => {
    if (howTo) return
    let live = true
    loadHowTo(id, language).then(
      (found) => live && setData(found),
      () => live && setFailed(true),
    )
    return () => {
      live = false
    }
  }, [id, language, howTo])

  const how = data?.how
  const pad = padHelp(id, language === 'hi')
  return (
    <GameDialog title={`${L('How to play', 'कैसे खेलें')}: ${title}`} onClose={onClose} className="how-to">
      {failed || (data && !how) ? (
        <p role="alert">
          {L(
            'The rules could not load. Check your connection and open this again.',
            'नियम नहीं खुल पाए। इंटरनेट देखें और इसे फिर खोलें।',
          )}
        </p>
      ) : !how ? (
        <p role="status">{L('Loading the rules', 'नियम खुल रहे हैं')}</p>
      ) : (
        <>
          <p className="how-goal">{how.goal}</p>
          <section>
            <h3>{L('Rules', 'नियम')}</h3>
            <ul>
              {how.rules.map((rule) => (
                <li key={rule}>{rule}</li>
              ))}
            </ul>
          </section>
          <section>
            <h3>{L('On a touch screen', 'टच स्क्रीन पर')}</h3>
            <ul>
              {how.touch.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
          {keys && help.length ? (
            <section>
              <h3>{L('With a keyboard or mouse', 'कीबोर्ड या माउस से')}</h3>
              <ul className="how-keys">
                {help.map(([key, action]) => (
                  <li key={key + action}>
                    <kbd>{key}</kbd>
                    <span>{action}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {keys && pad.length ? (
            <section>
              <h3>{L('With a game controller', 'गेम कंट्रोलर से')}</h3>
              <ul className="how-keys">
                {pad.map(([button, action]) => (
                  <li key={button}>
                    <kbd>{button}</kbd>
                    <span>{action}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <section className="how-example">
            <h3>{L('Example', 'उदाहरण')}</h3>
            {data?.grid ? (
              <ExampleGrid grid={data.grid} label={L('The board in this example', 'इस उदाहरण का बोर्ड')} />
            ) : null}
            <p>{how.example}</p>
          </section>
          {data?.tips.length ? (
            <section>
              <h3>{L('Tips', 'सुझाव')}</h3>
              <ul>
                {data.tips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </GameDialog>
  )
}
