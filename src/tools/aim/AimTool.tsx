import { useMemo, useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { AIM_YAW, cmPer360, convertSensitivity, edpi } from '../../lib/aim'
import { useQueryMode } from '../../lib/useQueryMode'
import { showNumber } from '../../lib/numberStyle'

const GAMES = [
  { id: 'cs2', label: 'CS2' },
  { id: 'valorant', label: 'Valorant' },
  { id: 'apex', label: 'Apex' },
  { id: 'overwatch', label: 'Overwatch' },
  { id: 'siege', label: 'Siege' },
]

const GAME_IDS = GAMES.map((game) => game.id)

const gameLabel = (id: string) => GAMES.find((game) => game.id === id)?.label ?? id

export default function AimTool() {
  const [dpi, setDpi] = useState(800)
  const [sens, setSens] = useState(1)
  const [from, setFrom] = useQueryMode(GAME_IDS, 'cs2', 'from')
  const [to, setTo] = useQueryMode(GAME_IDS, 'valorant', 'to')

  const result = useMemo(() => {
    try {
      return {
        edpi: edpi(dpi, sens),
        cm: cmPer360(dpi, sens, AIM_YAW[from]),
        converted: convertSensitivity(sens, AIM_YAW[from], AIM_YAW[to]),
        error: null as string | null,
      }
    } catch (err) {
      return { edpi: 0, cm: 0, converted: 0, error: err instanceof Error ? err.message : 'Check the numbers.' }
    }
  }, [dpi, sens, from, to])

  return (
    <ToolLayout
      title="Mouse sensitivity"
      lede="eDPI, centimetres per 360, and a sensitivity that matches between two games. The yaw values are the usual ones for those games."
    >
      <div className="split">
        <section className="panel">
          <div className="grid-2">
            <label className="field">
              <span>DPI</span>
              <input
                className="text-input"
                type="number"
                min={1}
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value))}
              />
            </label>
            <label className="field">
              <span>Sensitivity in {gameLabel(from)}</span>
              <input
                className="text-input"
                type="number"
                min={0.01}
                step={0.01}
                value={sens}
                onChange={(e) => setSens(Number(e.target.value))}
              />
            </label>
          </div>
          <div className="aim-games">
            <label className="field">
              <span>From</span>
              <select className="text-input" value={from} onChange={(e) => setFrom(e.target.value)}>
                {GAMES.map((game) => (
                  <option key={game.id} value={game.id}>
                    {game.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="icon-btn"
              aria-label="Swap games"
              title="Swap games"
              onClick={() => {
                setFrom(to)
                setTo(from)
                if (!result.error) setSens(Number(result.converted.toFixed(3)))
              }}
            >
              <ArrowLeftRight size={16} />
            </button>
            <label className="field">
              <span>To</span>
              <select className="text-input" value={to} onChange={(e) => setTo(e.target.value)}>
                {GAMES.map((game) => (
                  <option key={game.id} value={game.id}>
                    {game.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {result.error ? <ErrorText>{result.error}</ErrorText> : null}
        </section>
        <aside className="panel">
          <div className="stat-pills">
            <div className="stat" data-tone="accent">
              <span className="stat-label">Sensitivity in {gameLabel(to)}</span>
              <span className="stat-value" style={{ fontSize: '1.8rem' }}>
                {result.error ? '—' : showNumber(result.converted, { maximumFractionDigits: 3 })}
              </span>
            </div>
            <div className="grid-2" style={{ gap: '0.55rem' }}>
              <div className="stat">
                <span className="stat-label">eDPI</span>
                <span className="stat-value">
                  {result.error ? '—' : showNumber(result.edpi, { maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="stat">
                <span className="stat-label">cm per 360°</span>
                <span className="stat-value">
                  {result.error ? '—' : showNumber(result.cm, { maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>
          </div>
          <p className="hint" style={{ marginTop: '0.9rem' }}>
            Same DPI, same physical distance for a full turn. eDPI is DPI times in-game sensitivity.
          </p>
        </aside>
      </div>
    </ToolLayout>
  )
}
