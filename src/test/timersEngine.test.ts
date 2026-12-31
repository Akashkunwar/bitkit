import { describe, expect, it } from 'vitest'
import {
  addTime,
  advance,
  alarmDue,
  clockText,
  DAY,
  dayOf,
  emptyTimers,
  focusSoFar,
  HOUR,
  jumpWorkout,
  leftOf,
  lengthText,
  LONGEST,
  LONGEST_RING,
  MINUTE,
  newCountdown,
  nextAlarm,
  nextDue,
  pausePomodoro,
  pauseTimer,
  pauseWorkout,
  readTimers,
  resetTimer,
  ringingNow,
  SECOND,
  segments,
  setTimer,
  snoozeAlarm,
  SNOOZE,
  startPomodoro,
  startTimer,
  startWorkout,
  stopRinging,
  toPhase,
  TONES,
  workoutMs,
  workoutSignals,
  type Alarm,
  type TimerState,
} from '../lib/timers'
import { cueSamples, toneSamples } from '../lib/timerTones'

/** Wednesday 10 June 2026, 08:00 on the clock of the machine the test runs on. */
const NOW = new Date(2026, 5, 10, 8).getTime()
const run = (state: TimerState, ...edits: ((state: TimerState) => TimerState)[]) =>
  edits.reduce((current, edit) => edit(current), state)
const first = (state: TimerState) => state.timers[0]

const alarm = (change: Partial<Alarm> = {}): Alarm => ({
  id: 'a',
  name: 'Medicine',
  time: '09:00',
  days: [],
  on: true,
  setAt: NOW,
  snooze: null,
  ringing: null,
  ...change,
})
const withAlarm = (change?: Partial<Alarm>): TimerState => ({ ...emptyTimers(), alarms: [alarm(change)] })

describe('a countdown', () => {
  it('is only the moment it ends, so a stored one is right after any pause', () => {
    const started = run(emptyTimers(), startTimer('first', NOW))
    const again = readTimers(JSON.parse(JSON.stringify(started)))
    expect(leftOf(first(again), NOW + 2 * MINUTE)).toBe(3 * MINUTE)
    expect(nextDue(again)).toBe(NOW + 5 * MINUTE)
  })

  it('goes back to the time it was set to when it is over, and rings', () => {
    const { state } = advance(run(emptyTimers(), startTimer('first', NOW)), NOW + 5 * MINUTE)
    expect(first(state)).toMatchObject({
      endsAt: null,
      left: null,
      doneAt: NOW + 5 * MINUTE,
      ringing: NOW + 5 * MINUTE,
    })
    expect(leftOf(first(state), NOW + HOUR)).toBe(5 * MINUTE)
    expect(ringingNow(run(state, stopRinging({ kind: 'timer', id: 'first' })))).toEqual([])
  })

  it('does not ring for something that ended long ago, and does not ring for ever', () => {
    const running = run(emptyTimers(), startTimer('first', NOW))
    expect(first(advance(running, NOW + 3 * HOUR).state)).toMatchObject({ doneAt: NOW + 5 * MINUTE, ringing: null })
    const ringing = advance(running, NOW + 5 * MINUTE).state
    expect(ringingNow(advance(ringing, NOW + 5 * MINUTE + LONGEST_RING).state)).toEqual([])
  })

  it('pauses, goes on, takes more time and starts over', () => {
    const paused = run(emptyTimers(), startTimer('first', NOW), pauseTimer('first', NOW + MINUTE))
    expect(leftOf(first(paused), NOW + DAY)).toBe(4 * MINUTE)
    expect(leftOf(first(run(paused, addTime('first', MINUTE, NOW))), NOW)).toBe(5 * MINUTE)
    expect(first(run(paused, startTimer('first', NOW + HOUR))).endsAt).toBe(NOW + HOUR + 4 * MINUTE)
    expect(leftOf(first(run(paused, resetTimer('first'))), NOW)).toBe(5 * MINUTE)
    expect(first(run(paused, setTimer('first', 0), startTimer('first', NOW))).endsAt).toBeNull()
  })

  it('runs beside others, each on its own', () => {
    const state = { ...emptyTimers(), timers: [newCountdown(MINUTE, 'Eggs'), newCountdown(HOUR, 'Bread')] }
    const [eggs, bread] = state.timers
    const later = advance(run(state, startTimer(eggs.id, NOW), startTimer(bread.id, NOW)), NOW + MINUTE).state
    expect(ringingNow(later).map(({ name }) => name)).toEqual(['Eggs'])
    expect(leftOf(later.timers[1], NOW + MINUTE)).toBe(59 * MINUTE)
  })

  it('gives back the same object while nothing is over', () => {
    const state = run(emptyTimers(), startTimer('first', NOW))
    expect(advance(state, NOW + MINUTE).state).toBe(state)
  })
})

describe('an alarm', () => {
  it('finds the next time the clock shows it', () => {
    expect(nextAlarm('09:00', [], NOW)).toBe(NOW + HOUR)
    expect(nextAlarm('08:00', [], NOW)).toBe(new Date(2026, 5, 11, 8).getTime())
    // Wednesday is 3.
    expect(nextAlarm('07:00', [3], NOW)).toBe(new Date(2026, 5, 17, 7).getTime())
    expect(nextAlarm('07:00', [1, 5], NOW)).toBe(new Date(2026, 5, 12, 7).getTime())
  })

  it('rings once and is off, or goes on to its next day', () => {
    const once = advance(withAlarm(), NOW + HOUR).state.alarms[0]
    expect(once).toMatchObject({ on: false, ringing: NOW + HOUR })
    const daily = advance(withAlarm({ days: [3, 4] }), NOW + HOUR).state.alarms[0]
    expect(daily).toMatchObject({ on: true, ringing: NOW + HOUR })
    expect(alarmDue(daily)).toBe(new Date(2026, 5, 11, 9).getTime())
  })

  it('comes back after five minutes', () => {
    const ringing = advance(withAlarm(), NOW + HOUR).state
    const snoozed = run(ringing, snoozeAlarm('a', NOW + HOUR))
    expect(ringingNow(snoozed)).toEqual([])
    expect(nextDue(snoozed)).toBe(NOW + HOUR + SNOOZE)
    expect(ringingNow(advance(snoozed, NOW + HOUR + SNOOZE).state)).toHaveLength(1)
  })

  it('says that it was missed when the page was closed', () => {
    const { state } = advance(withAlarm(), NOW + 5 * HOUR)
    expect(ringingNow(state)).toEqual([])
    expect(state.missed).toEqual([expect.objectContaining({ name: 'Medicine', at: NOW + HOUR })])
  })
})

describe('Pomodoro', () => {
  const start = (change = {}) => {
    const state = emptyTimers()
    return run({ ...state, pomodoro: { ...state.pomodoro, task: 't', ...change } }, startPomodoro(NOW))
  }

  it('counts the round, keeps the time, and gets the break ready', () => {
    const { state, focus } = advance(start(), NOW + 25 * MINUTE)
    expect(state.pomodoro).toMatchObject({ phase: 'short', rounds: 1, endsAt: null, ringing: NOW + 25 * MINUTE })
    expect(focus).toEqual({
      id: `focus-${NOW + 25 * MINUTE}`,
      day: dayOf(NOW),
      ms: 25 * MINUTE,
      round: true,
      task: 't',
    })
  })

  it('gives the long break after the chosen number of rounds', () => {
    expect(advance(start({ every: 2, rounds: 1 }), NOW + 25 * MINUTE).state.pomodoro.phase).toBe('long')
    expect(advance(start({ every: 3, rounds: 1 }), NOW + 25 * MINUTE).state.pomodoro.phase).toBe('short')
  })

  it('goes on by itself only when that is chosen and somebody can be there', () => {
    const state = start({ autoBreak: true, short: 7 })
    expect(advance(state, NOW + 25 * MINUTE).state.pomodoro).toMatchObject({
      endsAt: NOW + 32 * MINUTE,
      ringing: null,
    })
    expect(advance(state, NOW + 3 * HOUR).state.pomodoro.endsAt).toBeNull()
  })

  it('keeps the time of a round that ends early, by the length it began with', () => {
    const running = start()
    const changed = { ...running, pomodoro: { ...running.pomodoro, focus: 50 } }
    expect(focusSoFar(changed.pomodoro, NOW + 10 * MINUTE)).toMatchObject({ ms: 10 * MINUTE, round: false })
    expect(focusSoFar(changed.pomodoro, NOW + 30 * SECOND)).toBeNull()
    expect(advance(changed, NOW + 25 * MINUTE).focus?.ms).toBe(25 * MINUTE)
    const paused = run(changed, pausePomodoro(NOW + 5 * MINUTE), startPomodoro(NOW + HOUR))
    expect(paused.pomodoro.endsAt).toBe(NOW + HOUR + 20 * MINUTE)
    expect(focusSoFar(run(changed, toPhase('short')).pomodoro, NOW + 10 * MINUTE)).toBeNull()
  })
})

describe('a workout', () => {
  const plan = { warm: 10, work: 20, rest: 10, cool: 0, rounds: 3 }
  const state = (): TimerState => ({ ...emptyTimers(), workout: { ...emptyTimers().workout, plan } })

  it('has no rest after the last round', () => {
    expect(segments(plan).map(({ kind }) => kind)).toEqual(['warm', 'work', 'rest', 'work', 'rest', 'work'])
    expect(workoutMs(plan)).toBe(90 * SECOND)
    expect(workoutSignals({ ...plan, rounds: 1 })).toEqual([
      { at: 7 * SECOND, kind: 'ready' },
      { at: 10 * SECOND, kind: 'work' },
      { at: 27 * SECOND, kind: 'ready' },
      { at: 30 * SECOND, kind: 'finish' },
    ])
  })

  it('gives each signal once, and none that is late', () => {
    let current = run(state(), startWorkout(NOW))
    const heard: string[] = []
    for (let at = 0; at <= 91 * SECOND; at += SECOND) {
      const next = advance(current, NOW + at).state
      if (next.cue && next.cue.id !== current.cue?.id) heard.push(`${at / SECOND} ${next.cue.kind}`)
      current = next
    }
    expect(heard).toEqual([
      ...['7 ready', '10 work', '27 ready', '30 rest', '37 ready', '40 work'],
      ...['57 ready', '60 rest', '67 ready', '70 work', '87 ready', '90 finish'],
    ])
    expect(current.workout).toMatchObject({ startedAt: null, doneAt: NOW + 90 * SECOND })
    expect(advance(run(state(), startWorkout(NOW)), NOW + 20 * SECOND).state.cue).toBeNull()
  })

  it('pauses and skips', () => {
    const paused = run(state(), startWorkout(NOW), pauseWorkout(NOW + 15 * SECOND))
    expect(paused.workout.elapsed).toBe(15 * SECOND)
    expect(run(paused, jumpWorkout(1, NOW)).workout.elapsed).toBe(30 * SECOND)
    expect(run(paused, jumpWorkout(-1, NOW)).workout.elapsed).toBe(10 * SECOND)
    expect(run(paused, jumpWorkout(-1, NOW), jumpWorkout(-1, NOW)).workout.elapsed).toBe(0)
  })
})

describe('what was stored', () => {
  it.each([null, 7, 'x', [], {}, { timers: 'no', alarms: [{}], pomodoro: 3, workout: null, sound: [] }])(
    'makes a usable state of %j',
    (stored) => {
      const state = readTimers(stored)
      expect(state.timers).toHaveLength(1)
      expect(state.alarms).toEqual([])
      expect(state.pomodoro).toEqual(emptyTimers().pomodoro)
      expect(state.workout.plan).toEqual(emptyTimers().workout.plan)
    },
  )

  it('keeps wild numbers inside their limits', () => {
    const state = readTimers({
      timers: [{ id: 'x', ms: 1e20, endsAt: Infinity, left: -5 }],
      alarms: [
        { id: 'a', time: '25:00' },
        { id: 'b', time: '07:30', days: [9, 1, 1, 'x'], on: true, setAt: NOW },
      ],
      pomodoro: { focus: 0, every: 1000 },
      sound: { tone: 'siren', volume: 900 },
    })
    expect(first(state)).toMatchObject({ ms: LONGEST, endsAt: null, left: 0 })
    expect(state.alarms).toEqual([expect.objectContaining({ id: 'b', days: [1] })])
    expect(state.pomodoro).toMatchObject({ focus: 1, every: 20 })
    expect(state.sound).toMatchObject({ tone: 'bell', volume: 100 })
  })
})

describe('words and sounds', () => {
  it('writes times', () => {
    expect([clockText(299_001), clockText(0), clockText(3_605_000), clockText(61_239, true)]).toEqual([
      '05:00',
      '00:00',
      '1:00:05',
      '01:01.23',
    ])
    expect(lengthText(HOUR + 5 * MINUTE, 'en')).toBe('1 h 5 min')
    expect(lengthText(2 * HOUR + SECOND, 'hi')).toBe('2 घंटे 1 सेकंड')
  })

  it('makes every tone loud enough to hear and never too loud to play', () => {
    expect(toneSamples('none', 8000)).toBeNull()
    const sounds = [
      ...TONES.flatMap((tone) => toneSamples(tone, 8000) ?? []),
      ...(['focus', 'break', 'ready', 'work', 'rest', 'finish'] as const).map((kind) => cueSamples(kind, 8000)),
    ]
    for (const samples of sounds) {
      const peak = samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0)
      expect(peak).toBeGreaterThan(0.3)
      expect(peak).toBeLessThanOrEqual(1)
      expect(Math.abs(samples.at(-1)!)).toBeLessThan(0.02)
    }
  })
})
