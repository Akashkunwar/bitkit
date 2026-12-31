import { useRef } from 'react'
import { Maximize2, Minimize2, SkipBack, SkipForward } from 'lucide-react'
import { MiniWindow } from '../../components/MiniWindow'
import { PresetBar } from '../../components/PresetBar'
import { StatusText } from '../../components/StatusText'
import { useI18n } from '../../lib/i18n'
import { useShareLink, within } from '../../lib/shareLink'
import { changeTimers, useTimers } from '../../lib/timerEngine'
import {
  clockText,
  jumpWorkout,
  lengthText,
  pauseWorkout,
  resetWorkout,
  SECOND,
  segmentAt,
  startWorkout,
  workoutElapsed,
  workoutMs,
  type SegmentKind,
  type WorkoutPlan,
} from '../../lib/timers'
import { useWakeLock } from '../../lib/wakeLock'
import { useFullscreen } from '../games/engine/fullscreen'
import { CountField, DurationFields } from './fields'
import { useNow } from './useNow'

const READY: { id: string; en: string; hi: string; plan: WorkoutPlan }[] = [
  {
    id: 'tabata',
    en: 'Tabata: 20 s on, 10 s off',
    hi: 'टबाटा: 20 सेकंड काम, 10 सेकंड आराम',
    plan: { warm: 10, work: 20, rest: 10, cool: 0, rounds: 8 },
  },
  {
    id: 'hiit',
    en: 'HIIT: 40 s on, 20 s off',
    hi: 'HIIT: 40 सेकंड काम, 20 सेकंड आराम',
    plan: { warm: 10, work: 40, rest: 20, cool: 0, rounds: 8 },
  },
  {
    id: 'minute',
    en: 'Every minute, 10 rounds',
    hi: 'हर मिनट, 10 राउंड',
    plan: { warm: 10, work: 60, rest: 0, cool: 0, rounds: 10 },
  },
  {
    id: 'run',
    en: 'Run 1 min, walk 2 min',
    hi: '1 मिनट दौड़ें, 2 मिनट चलें',
    plan: { warm: 300, work: 60, rest: 120, cool: 300, rounds: 8 },
  },
  {
    id: 'boxing',
    en: 'Boxing: 3 min, rest 1 min',
    hi: 'बॉक्सिंग: 3 मिनट, आराम 1 मिनट',
    plan: { warm: 10, work: 180, rest: 60, cool: 0, rounds: 3 },
  },
]

const HOUR_IN_SECONDS = 3600
const whole = (low: number, high: number) => (value: number) => Number.isInteger(value) && within(low, high)(value)

export function IntervalPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { workout } = useTimers().state
  const { plan, startedAt, elapsed: pausedAt, doneAt } = workout
  const running = startedAt !== null
  const begun = running || pausedAt !== null
  const now = useNow(running, 100)
  const elapsed = workoutElapsed(workout, now)
  const total = workoutMs(plan)
  const { segment, left, next } = segmentAt(plan, elapsed)
  const stage = useRef<HTMLDivElement>(null)
  const full = useFullscreen(stage)
  // A workout is never watched with a finger on the screen, so this one does not ask.
  useWakeLock(running)

  const set = (change: Partial<WorkoutPlan>) =>
    changeTimers((state) => ({
      ...state,
      workout: {
        ...state.workout,
        plan: { ...state.workout.plan, ...change },
        startedAt: null,
        elapsed: null,
        seen: 0,
        doneAt: null,
      },
    }))
  const fields = {
    warm: [plan.warm, (warm: number) => set({ warm }), whole(0, HOUR_IN_SECONDS)] as const,
    work: [plan.work, (work: number) => set({ work }), whole(1, HOUR_IN_SECONDS)] as const,
    rest: [plan.rest, (rest: number) => set({ rest }), whole(0, HOUR_IN_SECONDS)] as const,
    cool: [plan.cool, (cool: number) => set({ cool }), whole(0, HOUR_IN_SECONDS)] as const,
    rounds: [plan.rounds, (rounds: number) => set({ rounds }), whole(1, 99)] as const,
  }
  useShareLink(fields)

  const names: Record<SegmentKind, string> = {
    warm: L('Get ready', 'तैयार हो जाएँ'),
    work: L('Work', 'काम'),
    rest: L('Rest', 'आराम'),
    cool: L('Cool down', 'धीरे-धीरे रुकें'),
  }
  const nextText = next
    ? L(
        `Next: ${names[next.kind]}, ${lengthText(next.ms, language)}`,
        `आगे: ${names[next.kind]}, ${lengthText(next.ms, language)}`,
      )
    : L('Last one', 'यह आखिरी है')

  return (
    <>
      <MiniWindow title={L('Intervals', 'इंटरवल')} width={360} height={380}>
        <div
          ref={stage}
          className="workout-stage"
          data-kind={begun ? segment.kind : 'idle'}
          data-full={full.active}
          data-pseudo={full.pseudo}
        >
          <p className="workout-kind">
            {begun ? names[segment.kind] : doneAt !== null ? L('Well done!', 'शाबाश!') : L('Workout', 'कसरत')}
          </p>
          <span className="timer-value" role="timer">
            {begun ? clockText(left) : clockText(total)}
          </span>
          <p className="workout-round">
            {begun
              ? L(`Round ${segment.round} of ${plan.rounds}`, `राउंड ${segment.round} / ${plan.rounds}`)
              : L(
                  `${plan.rounds} ${plan.rounds === 1 ? 'round' : 'rounds'}, ${lengthText(total, language)} in all`,
                  `${plan.rounds} राउंड, कुल ${lengthText(total, language)}`,
                )}
          </p>
          <p className="workout-next">{begun ? nextText : ' '}</p>
          <div className="workout-progress" aria-hidden="true">
            <i style={{ width: `${total ? Math.min(100, (elapsed / total) * 100) : 0}%` }} />
          </div>
          <div className="timers-controls">
            {begun ? (
              <button
                type="button"
                className="icon-btn"
                aria-label={L('Back', 'पीछे')}
                onClick={() => changeTimers(jumpWorkout(-1, Date.now()))}
              >
                <SkipBack size={20} aria-hidden="true" />
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => changeTimers(running ? pauseWorkout(Date.now()) : startWorkout(Date.now()))}
            >
              {running
                ? L('Pause', 'रोकें')
                : pausedAt !== null
                  ? L('Resume', 'जारी रखें')
                  : doneAt !== null
                    ? L('Start again', 'फिर शुरू करें')
                    : L('Start', 'शुरू करें')}
            </button>
            {begun ? (
              <>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={L('Skip', 'आगे बढ़ें')}
                  onClick={() => changeTimers(jumpWorkout(1, Date.now()))}
                >
                  <SkipForward size={20} aria-hidden="true" />
                </button>
                <button type="button" className="btn btn-lg" onClick={() => changeTimers(resetWorkout)}>
                  {L('End', 'खत्म करें')}
                </button>
              </>
            ) : null}
            <button type="button" className="btn btn-lg workout-full" onClick={full.toggle}>
              {full.active ? <Minimize2 size={17} aria-hidden="true" /> : <Maximize2 size={17} aria-hidden="true" />}
              {full.active ? L('Exit full screen', 'पूरी स्क्रीन से बाहर') : L('Full screen', 'पूरी स्क्रीन')}
            </button>
          </div>
        </div>
      </MiniWindow>
      <StatusText className="visually-hidden">
        {begun
          ? `${names[segment.kind]}, ${L(`round ${segment.round}`, `राउंड ${segment.round}`)}`
          : doneAt !== null
            ? L('Workout finished.', 'कसरत पूरी हुई।')
            : null}
      </StatusText>

      {begun ? null : (
        <section className="panel workout-plan" aria-label={L('Plan', 'योजना')}>
          <div className="chip-row">
            {READY.map(({ id, en, hi, plan: ready }) => (
              <button
                key={id}
                type="button"
                className="chip"
                aria-pressed={(Object.keys(ready) as (keyof WorkoutPlan)[]).every((key) => ready[key] === plan[key])}
                onClick={() => set(ready)}
              >
                {L(en, hi)}
              </button>
            ))}
          </div>
          <div className="workout-fields">
            <DurationFields
              label={L('Get ready or warm up', 'तैयारी या वार्म-अप')}
              hours={false}
              most={HOUR_IN_SECONDS * SECOND}
              ms={plan.warm * SECOND}
              onChange={(ms) => set({ warm: ms / SECOND })}
            />
            <DurationFields
              label={L('Work', 'काम')}
              hours={false}
              most={HOUR_IN_SECONDS * SECOND}
              ms={plan.work * SECOND}
              onChange={(ms) => set({ work: Math.max(1, ms / SECOND) })}
            />
            <DurationFields
              label={L('Rest', 'आराम')}
              hours={false}
              most={HOUR_IN_SECONDS * SECOND}
              ms={plan.rest * SECOND}
              onChange={(ms) => set({ rest: ms / SECOND })}
            />
            <DurationFields
              label={L('Cool down', 'धीरे-धीरे रुकना')}
              hours={false}
              most={HOUR_IN_SECONDS * SECOND}
              ms={plan.cool * SECOND}
              onChange={(ms) => set({ cool: ms / SECOND })}
            />
            <CountField
              label={L('Rounds', 'राउंड')}
              value={plan.rounds}
              low={1}
              high={99}
              onChange={(rounds) => set({ rounds })}
            />
          </div>
          <PresetBar
            toolId="timers"
            title={L('My workouts', 'मेरी कसरतें')}
            example={L('Monday legs', 'सोमवार की कसरत')}
            fields={fields}
          />
        </section>
      )}
      <p className="hint">
        {L(
          'Three short beeps come before each change. The screen stays on while it runs.',
          'हर बदलाव से पहले तीन छोटी बीप आती हैं। चलते समय स्क्रीन चालू रहती है।',
        )}
      </p>
    </>
  )
}
