import { MiniWindow } from '../../components/MiniWindow'
import { Segmented } from '../../components/Segmented'
import { StatusText } from '../../components/StatusText'
import { saveFocus, readTasks, TASKS_KEY } from '../../lib/focusLog'
import { useI18n } from '../../lib/i18n'
import { useShareLink, within } from '../../lib/shareLink'
import { changeTimers, useTimers } from '../../lib/timerEngine'
import {
  clockText,
  DEFAULT_LENGTHS,
  focusSoFar,
  pausePomodoro,
  phaseAfter,
  phaseLength,
  pomodoroLeft,
  startPomodoro,
  stopRinging,
  toPhase,
  type Phase,
  type Pomodoro,
} from '../../lib/timers'
import { useSaved } from '../../lib/useSaved'
import { CountField } from './fields'
import { FocusTasks } from './FocusTasks'
import { FocusTotals } from './FocusTotals'
import { useNow } from './useNow'

const wholeWithin = (low: number, high: number) => (value: number) =>
  Number.isInteger(value) && within(low, high)(value)

export function PomodoroPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pomodoro } = useTimers().state
  const tasks = useSaved(TASKS_KEY, readTasks)
  const { phase, endsAt, left, rounds, ringing, every } = pomodoro
  const running = endsAt !== null
  const now = useNow(running)
  const rest = pomodoroLeft(pomodoro, now)
  const task = tasks.value.find(({ id }) => id === pomodoro.task)

  const set = (change: Partial<Pomodoro>) =>
    changeTimers((state) => ({ ...state, pomodoro: { ...state.pomodoro, ...change } }))
  /** Leaves the phase. Time already spent on a focus round is kept in the totals. */
  const leave = (next: Phase, nextRounds?: number) => {
    const spent = focusSoFar(pomodoro, Date.now())
    if (spent) void saveFocus(spent).catch(() => undefined)
    changeTimers(toPhase(next, nextRounds))
  }

  useShareLink({
    focus: [pomodoro.focus, (focus) => set({ focus }), wholeWithin(1, 600)],
    shortBreak: [pomodoro.short, (short) => set({ short }), wholeWithin(1, 600)],
    longBreak: [pomodoro.long, (long) => set({ long }), wholeWithin(1, 600)],
    every: [every, (value) => set({ every: value }), wholeWithin(1, 20)],
    autoBreak: [pomodoro.autoBreak, (autoBreak) => set({ autoBreak })],
    autoFocus: [pomodoro.autoFocus, (autoFocus) => set({ autoFocus })],
  })

  const names: Record<Phase, string> = {
    focus: L('Focus', 'फ़ोकस'),
    short: L('Short break', 'छोटा ब्रेक'),
    long: L('Long break', 'लंबा ब्रेक'),
  }
  const progress = running || left !== null ? 1 - rest / Math.max(1, phaseLength(pomodoro)) : 0
  const begun = running || left !== null
  const next = phaseAfter(pomodoro).phase
  const inCycle = rounds % every

  return (
    <>
      <Segmented
        label={L('Now', 'अभी')}
        hideLabel
        className="timers-phase"
        value={phase}
        options={(['focus', 'short', 'long'] as const).map((value) => ({ value, label: names[value] }))}
        onChange={(value) => value !== phase && leave(value)}
      />

      <MiniWindow title={L('Pomodoro', 'पोमोडोरो')} width={340} height={300}>
        <p className="timer-card-name" dir="auto">
          {phase === 'focus' ? (task?.text ?? names.focus) : names[phase]}
        </p>
        <div className="timer-face" data-done={ringing !== null}>
          <div
            className="timer-progress"
            style={{ width: `${Math.min(1, Math.max(0, progress)) * 100}%` }}
            aria-hidden="true"
          />
          <span className="timer-value" role="timer">
            {clockText(rest)}
          </span>
        </div>
        <StatusText className="timers-done">
          {ringing !== null
            ? phase === 'focus'
              ? L('The break is over. Ready for the next round?', 'ब्रेक खत्म हुआ। अगले राउंड के लिए तैयार?')
              : L('Focus round done. Take a break.', 'फ़ोकस का समय पूरा। अब ब्रेक लें।')
            : null}
        </StatusText>
        <div className="timers-controls">
          {running ? (
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => changeTimers(pausePomodoro(Date.now()))}
            >
              {L('Pause', 'रोकें')}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => changeTimers(startPomodoro(Date.now()))}
            >
              {left !== null
                ? L('Resume', 'जारी रखें')
                : phase === 'focus'
                  ? L('Start focus', 'फ़ोकस शुरू करें')
                  : L('Start break', 'ब्रेक शुरू करें')}
            </button>
          )}
          {ringing !== null ? (
            <button
              type="button"
              className="btn btn-lg"
              onClick={() => changeTimers(stopRinging({ kind: 'pomodoro', id: 'pomodoro' }))}
            >
              {L('Stop the sound', 'आवाज़ बंद करें')}
            </button>
          ) : null}
          {begun ? (
            <>
              <button type="button" className="btn btn-lg" onClick={() => leave(phase)}>
                {L('Reset', 'रीसेट करें')}
              </button>
              <button type="button" className="btn btn-lg" onClick={() => leave(next)}>
                {L(`Skip to ${names[next].toLowerCase()}`, `${names[next]} पर जाएँ`)}
              </button>
            </>
          ) : null}
        </div>
      </MiniWindow>

      <p className="pomodoro-cycle">
        <span className="pomodoro-dots" aria-hidden="true">
          {Array.from({ length: every }, (_, i) => (
            <i key={i} data-done={i < (inCycle || (rounds && phase === 'long' ? every : 0))} />
          ))}
        </span>
        <span>
          {rounds === 1
            ? L('1 focus round done', 'फ़ोकस का 1 राउंड पूरा')
            : L(`${rounds} focus rounds done`, `फ़ोकस के ${rounds} राउंड पूरे`)}
        </span>
        {rounds || phase !== 'focus' ? (
          <button type="button" className="btn-ghost" onClick={() => leave('focus', 0)}>
            {L('Start the count again', 'गिनती फिर से शुरू करें')}
          </button>
        ) : null}
      </p>

      <FocusTasks saved={tasks} active={pomodoro.task} onPick={(id) => set({ task: id })} />
      <FocusTotals tasks={tasks.value} />

      <details className="panel timer-options">
        <summary>{L('Lengths and what starts by itself', 'समय, और क्या अपने आप शुरू हो')}</summary>
        <div className="timer-options-grid">
          <CountField
            label={names.focus}
            unit={L('min', 'मिनट')}
            value={pomodoro.focus}
            low={1}
            high={600}
            onChange={(focus) => set({ focus })}
          />
          <CountField
            label={names.short}
            unit={L('min', 'मिनट')}
            value={pomodoro.short}
            low={1}
            high={600}
            onChange={(short) => set({ short })}
          />
          <CountField
            label={names.long}
            unit={L('min', 'मिनट')}
            value={pomodoro.long}
            low={1}
            high={600}
            onChange={(long) => set({ long })}
          />
          <CountField
            label={L('Long break after', 'लंबा ब्रेक इतने बाद')}
            unit={L('rounds', 'राउंड')}
            value={every}
            low={1}
            high={20}
            onChange={(value) => set({ every: value })}
          />
        </div>
        <label className="timer-check">
          <input
            type="checkbox"
            checked={pomodoro.autoBreak}
            onChange={(event) => set({ autoBreak: event.target.checked })}
          />
          <span>{L('Start breaks by themselves', 'ब्रेक अपने आप शुरू हों')}</span>
        </label>
        <label className="timer-check">
          <input
            type="checkbox"
            checked={pomodoro.autoFocus}
            onChange={(event) => set({ autoFocus: event.target.checked })}
          />
          <span>{L('Start the next focus round by itself', 'अगला फ़ोकस राउंड अपने आप शुरू हो')}</span>
        </label>
        {begun ? (
          <p className="hint">{L('A new length counts from the next round.', 'नया समय अगले राउंड से लागू होगा।')}</p>
        ) : null}
        <button type="button" className="btn" onClick={() => set(DEFAULT_LENGTHS)}>
          {L('Back to 25, 5 and 15 minutes', 'वापस 25, 5 और 15 मिनट')}
        </button>
      </details>
    </>
  )
}
