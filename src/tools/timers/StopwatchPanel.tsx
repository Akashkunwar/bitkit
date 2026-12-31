import { MiniWindow } from '../../components/MiniWindow'
import { useI18n } from '../../lib/i18n'
import { changeTimers, useTimers } from '../../lib/timerEngine'
import { clockText, MOST_LAPS, type Watch } from '../../lib/timers'
import { useCopied } from '../../lib/useCopied'
import { useUndo } from '../../lib/undo'
import { useNow } from './useNow'

const elapsedOf = (watch: Watch, now: number) =>
  watch.startedAt === null ? watch.elapsed : Math.max(0, now - watch.startedAt)

export function StopwatchPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const { copied, copy } = useCopied()
  const { watch } = useTimers().state
  const running = watch.startedAt !== null
  const now = useNow(running, 60)
  const elapsed = elapsedOf(watch, now)
  const { laps } = watch

  const set = (change: (watch: Watch, now: number) => Watch) =>
    changeTimers((state) => ({ ...state, watch: change(state.watch, Date.now()) }))

  const reset = () => {
    const before: Watch = { startedAt: null, elapsed: elapsedOf(watch, Date.now()), laps }
    set(() => ({ startedAt: null, elapsed: 0, laps: [] }))
    if (before.elapsed) push({ label: L('Stopwatch cleared', 'स्टॉपवॉच साफ़ हुई'), undo: () => set(() => before) })
  }

  const rows = laps.map((lap, i) => ({
    number: laps.length - i,
    total: clockText(lap, true),
    lap: clockText(lap - (laps[i + 1] ?? 0), true),
  }))

  return (
    <>
      <MiniWindow title={L('Stopwatch', 'स्टॉपवॉच')} width={340} height={270}>
        <div className="timer-face">
          <span className="timer-value" role="timer">
            {clockText(elapsed, true)}
          </span>
        </div>
        <div className="timers-controls">
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() =>
              set((current, at) =>
                current.startedAt === null
                  ? { ...current, startedAt: at - current.elapsed }
                  : { ...current, startedAt: null, elapsed: at - current.startedAt },
              )
            }
          >
            {running ? L('Pause', 'रोकें') : elapsed > 0 ? L('Resume', 'जारी रखें') : L('Start', 'शुरू करें')}
          </button>
          {running ? (
            <button
              type="button"
              className="btn btn-lg"
              disabled={laps.length >= MOST_LAPS}
              onClick={() => set((current, at) => ({ ...current, laps: [elapsedOf(current, at), ...current.laps] }))}
            >
              {L('Lap', 'लैप')}
            </button>
          ) : null}
          <button type="button" className="btn btn-lg" disabled={!elapsed && !laps.length} onClick={reset}>
            {L('Reset', 'रीसेट करें')}
          </button>
        </div>
      </MiniWindow>
      {rows.length ? (
        <>
          <ol className="result-list timer-laps" aria-label={L('Laps', 'लैप')}>
            {rows.map(({ number, total, lap }) => (
              <li key={number} className="result-row">
                <span className="pill">{L(`Lap ${number}`, `लैप ${number}`)}</span>
                <span className="mono-val">{total}</span>
                <span className="hint">+{lap}</span>
              </li>
            ))}
          </ol>
          <div className="row">
            <button
              type="button"
              className="btn"
              onClick={() =>
                void copy(
                  [...rows]
                    .reverse()
                    .map(({ number, total, lap }) => `${number}\t${lap}\t${total}`)
                    .join('\n'),
                )
              }
            >
              {copied ? L('Copied', 'कॉपी हो गया') : L('Copy the laps', 'लैप कॉपी करें')}
            </button>
          </div>
        </>
      ) : null}
    </>
  )
}
