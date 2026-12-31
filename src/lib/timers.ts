/**
 * Everything the Timers tool keeps running: countdowns, alarms, the stopwatch,
 * Pomodoro and the workout timer.
 *
 * Nothing here counts. A running timer is the moment at which it ends, so a
 * refresh, another tool or a slow tab changes nothing: `advance` compares those
 * moments with the clock and says what is over. `timerEngine.ts` calls it.
 */

export const SECOND = 1000
export const MINUTE = 60 * SECOND
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

/** Later than this, nobody is waiting for the sound any more: the computer slept, or the page was closed. */
export const LATE = 10 * MINUTE
/** An alarm that nobody stops goes quiet after this. */
export const LONGEST_RING = 10 * MINUTE
/** The next Pomodoro round starts by itself only when somebody can be there. */
const STILL_HERE = MINUTE
/** A signal inside a workout is of use only on time. */
const SIGNAL_LATE = 1.5 * SECOND

/** 99 hours, 59 minutes and 59 seconds, which is what the face has room for. */
export const LONGEST = 100 * HOUR - SECOND
export const MOST_ITEMS = 40
export const MOST_LAPS = 999
export const NAME_LENGTH = 60

export type Countdown = {
  id: string
  name: string
  /** The time it was set to. */
  ms: number
  /** When it ends. Null while it stands still. */
  endsAt: number | null
  /** What was left when it was paused. Null when it has not been started. */
  left: number | null
  /** When it last ran out, until it is started again. */
  doneAt: number | null
  /** Since when it has been asking for attention. */
  ringing: number | null
}

export type Alarm = {
  id: string
  name: string
  /** By the clock of this device, such as "07:30". */
  time: string
  /** Weekdays it repeats on, Sunday is 0. Empty for once. */
  days: number[]
  on: boolean
  /** The first time after this moment is the one that rings. */
  setAt: number
  snooze: number | null
  ringing: number | null
}

export type Missed = { id: string; name: string; at: number }

export type Watch = { startedAt: number | null; elapsed: number; laps: number[] }

export const PHASES = ['focus', 'short', 'long'] as const
export type Phase = (typeof PHASES)[number]

export type Pomodoro = {
  phase: Phase
  endsAt: number | null
  left: number | null
  /** How long the phase under way is in all, whatever the setting says by now. */
  full: number | null
  ringing: number | null
  /** Focus rounds finished since the cycle began. */
  rounds: number
  /** Minutes. */
  focus: number
  short: number
  long: number
  /** A long break comes after this many rounds. */
  every: number
  autoBreak: boolean
  autoFocus: boolean
  /** The task that finished rounds are counted for. */
  task: string | null
}

export type WorkoutPlan = {
  /** Seconds. */
  warm: number
  work: number
  rest: number
  cool: number
  rounds: number
}

export type Workout = {
  plan: WorkoutPlan
  startedAt: number | null
  /** How far it was when it was paused. Null when it has not been started. */
  elapsed: number | null
  /** Signals up to here have been given. */
  seen: number
  doneAt: number | null
}

export const TONES = ['bell', 'beeps', 'chime', 'soft', 'ring', 'none'] as const
export type Tone = (typeof TONES)[number]

export type TimerSound = {
  tone: Tone
  /** 0 to 100. */
  volume: number
  /** Until somebody presses Stop. */
  repeat: boolean
  /** A message from the browser as well. */
  notify: boolean
  /** Keeps the screen on while something runs. */
  awake: boolean
}

export const CUES = ['focus', 'break', 'ready', 'work', 'rest', 'finish'] as const
export type CueKind = (typeof CUES)[number]
/** A short signal. It is part of the state, so that whichever open tab may play sound can give it. */
export type Cue = { id: string; kind: CueKind; at: number }

export type TimerState = {
  timers: Countdown[]
  alarms: Alarm[]
  missed: Missed[]
  watch: Watch
  pomodoro: Pomodoro
  workout: Workout
  sound: TimerSound
  cue: Cue | null
}

/** A stretch of focus that is over. */
export type FocusEntry = {
  id: string
  /** The day it ended, as YYYY-MM-DD. */
  day: string
  ms: number
  /** False when it was ended early. */
  round: boolean
  task: string | null
}

/* ---------- Starting values ---------- */

export const newCountdown = (ms = 5 * MINUTE, name = ''): Countdown => ({
  id: crypto.randomUUID(),
  name,
  ms,
  endsAt: null,
  left: null,
  doneAt: null,
  ringing: null,
})

export const DEFAULT_PLAN: WorkoutPlan = { warm: 10, work: 40, rest: 20, cool: 0, rounds: 8 }

export const DEFAULT_LENGTHS = { focus: 25, short: 5, long: 15, every: 4 }

export function emptyTimers(): TimerState {
  return {
    // A fixed id, so that it is the same timer in two tabs before anything is saved.
    timers: [{ ...newCountdown(), id: 'first' }],
    alarms: [],
    missed: [],
    watch: { startedAt: null, elapsed: 0, laps: [] },
    pomodoro: {
      phase: 'focus',
      endsAt: null,
      left: null,
      full: null,
      ringing: null,
      rounds: 0,
      ...DEFAULT_LENGTHS,
      autoBreak: false,
      autoFocus: false,
      task: null,
    },
    workout: { plan: DEFAULT_PLAN, startedAt: null, elapsed: null, seen: 0, doneAt: null },
    sound: { tone: 'bell', volume: 70, repeat: true, notify: false, awake: true },
    cue: null,
  }
}

/* ---------- Reading what was stored ---------- */

type Obj = Record<string, unknown>
const isObject = (value: unknown): value is Obj => !!value && typeof value === 'object' && !Array.isArray(value)
const objects = (value: unknown): Obj[] => (Array.isArray(value) ? value.filter(isObject).slice(0, MOST_ITEMS) : [])
const nameOf = (value: unknown) => (typeof value === 'string' ? value.slice(0, NAME_LENGTH) : '')
const idOf = (value: unknown) => (typeof value === 'string' && value ? value : crypto.randomUUID())
/** A moment that a calendar has. */
const moment = (value: unknown): number | null =>
  typeof value === 'number' && value > 0 && value < 8.6e15 ? value : null

/** A number inside its limits, or what stands there otherwise. */
export function between(value: unknown, low: number, high: number, otherwise: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, value)) : otherwise
}

const whole = (value: unknown, low: number, high: number, otherwise: number) =>
  Math.round(between(value, low, high, otherwise))

const lasting = (value: unknown): number | null => (typeof value === 'number' ? between(value, 0, LONGEST, 0) : null)

export const isTime = (value: unknown): value is string =>
  typeof value === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)

export function readPlan(value: unknown): WorkoutPlan {
  const plan = isObject(value) ? value : {}
  return {
    warm: whole(plan.warm, 0, 3600, DEFAULT_PLAN.warm),
    work: whole(plan.work, 1, 3600, DEFAULT_PLAN.work),
    rest: whole(plan.rest, 0, 3600, DEFAULT_PLAN.rest),
    cool: whole(plan.cool, 0, 3600, DEFAULT_PLAN.cool),
    rounds: whole(plan.rounds, 1, 99, DEFAULT_PLAN.rounds),
  }
}

/** Turns anything that was stored, or nothing, into a state every part of the tool can use. */
export function readTimers(stored: unknown): TimerState {
  const base = emptyTimers()
  if (!isObject(stored)) return base
  const timers = objects(stored.timers).map((item): Countdown => ({
    id: idOf(item.id),
    name: nameOf(item.name),
    ms: between(item.ms, 0, LONGEST, 5 * MINUTE),
    endsAt: moment(item.endsAt),
    left: lasting(item.left),
    doneAt: moment(item.doneAt),
    ringing: moment(item.ringing),
  }))
  const alarms = objects(stored.alarms)
    .filter((item) => isTime(item.time))
    .map((item): Alarm => ({
      id: idOf(item.id),
      name: nameOf(item.name),
      time: item.time as string,
      days: Array.isArray(item.days)
        ? [...new Set(item.days as unknown[])]
            .filter((day): day is number => [0, 1, 2, 3, 4, 5, 6].includes(day as number))
            .sort()
        : [],
      on: item.on === true && moment(item.setAt) !== null,
      setAt: moment(item.setAt) ?? 0,
      snooze: moment(item.snooze),
      ringing: moment(item.ringing),
    }))
  const missed = objects(stored.missed).flatMap((item): Missed[] => {
    const at = moment(item.at)
    return at === null ? [] : [{ id: idOf(item.id), name: nameOf(item.name), at }]
  })
  const watch = isObject(stored.watch) ? stored.watch : {}
  const pomodoro = isObject(stored.pomodoro) ? stored.pomodoro : {}
  const workout = isObject(stored.workout) ? stored.workout : {}
  const sound = isObject(stored.sound) ? stored.sound : {}
  const cue = isObject(stored.cue) ? stored.cue : {}
  return {
    timers: timers.length ? timers : base.timers,
    alarms,
    missed,
    watch: {
      startedAt: moment(watch.startedAt),
      elapsed: Math.max(0, between(watch.elapsed, 0, Number.MAX_SAFE_INTEGER, 0)),
      laps: Array.isArray(watch.laps)
        ? watch.laps.filter((lap): lap is number => typeof lap === 'number' && lap >= 0).slice(0, MOST_LAPS)
        : [],
    },
    pomodoro: {
      phase: PHASES.find((phase) => phase === pomodoro.phase) ?? 'focus',
      endsAt: moment(pomodoro.endsAt),
      left: lasting(pomodoro.left),
      full: lasting(pomodoro.full),
      ringing: moment(pomodoro.ringing),
      rounds: whole(pomodoro.rounds, 0, 9999, 0),
      focus: whole(pomodoro.focus, 1, 600, DEFAULT_LENGTHS.focus),
      short: whole(pomodoro.short, 1, 600, DEFAULT_LENGTHS.short),
      long: whole(pomodoro.long, 1, 600, DEFAULT_LENGTHS.long),
      every: whole(pomodoro.every, 1, 20, DEFAULT_LENGTHS.every),
      autoBreak: pomodoro.autoBreak === true,
      autoFocus: pomodoro.autoFocus === true,
      task: typeof pomodoro.task === 'string' ? pomodoro.task : null,
    },
    workout: {
      plan: readPlan(workout.plan),
      startedAt: moment(workout.startedAt),
      elapsed: lasting(workout.elapsed),
      seen: between(workout.seen, 0, LONGEST, 0),
      doneAt: moment(workout.doneAt),
    },
    sound: {
      tone: TONES.find((tone) => tone === sound.tone) ?? 'bell',
      volume: whole(sound.volume, 0, 100, 70),
      repeat: sound.repeat !== false,
      notify: sound.notify === true,
      awake: sound.awake !== false,
    },
    cue:
      typeof cue.id === 'string' && CUES.some((kind) => kind === cue.kind) && moment(cue.at) !== null
        ? { id: cue.id, kind: cue.kind as CueKind, at: cue.at as number }
        : null,
  }
}

/* ---------- Times ---------- */

const two = (n: number) => String(n).padStart(2, '0')

/** 4:59 left is shown until it is really less, so a countdown starts at its full time and ends on 00:00. */
export function clockText(ms: number, hundredths = false): string {
  const total = Math.max(0, hundredths ? ms : Math.ceil(ms / SECOND) * SECOND)
  const hours = Math.floor(total / HOUR)
  const rest = `${two(Math.floor((total % HOUR) / MINUTE))}:${two(Math.floor((total % MINUTE) / SECOND))}`
  const base = hours ? `${hours}:${rest}` : rest
  return hundredths ? `${base}.${two(Math.floor((total % SECOND) / 10))}` : base
}

/** "1 h 5 min", for a name or a sentence. */
export function lengthText(ms: number, language: 'en' | 'hi'): string {
  const total = Math.round(ms / SECOND)
  const parts = [
    { n: Math.floor(total / 3600), en: 'h', hi: 'घंटे' },
    { n: Math.floor((total % 3600) / 60), en: 'min', hi: 'मिनट' },
    { n: total % 60, en: 's', hi: 'सेकंड' },
  ].filter(({ n }) => n)
  if (!parts.length) return language === 'hi' ? '0 सेकंड' : '0 s'
  return parts
    .map((part) => `${part.n} ${language === 'hi' ? (part.n === 1 && part.hi === 'घंटे' ? 'घंटा' : part.hi) : part.en}`)
    .join(' ')
}

export const leftOf = (timer: Countdown, now: number): number =>
  timer.endsAt === null ? (timer.left ?? timer.ms) : Math.max(0, timer.endsAt - now)

/** The next moment after `after` at which the clock shows this time, on one of these days if there are any. */
export function nextAlarm(time: string, days: readonly number[], after: number): number {
  const [hour, minute] = time.split(':').map(Number)
  const from = new Date(after)
  for (let ahead = 0; ahead <= 8; ahead += 1) {
    const at = new Date(from.getFullYear(), from.getMonth(), from.getDate() + ahead, hour, minute)
    if (at.getTime() > after && (!days.length || days.includes(at.getDay()))) return at.getTime()
  }
  return Number.POSITIVE_INFINITY
}

export const alarmDue = (alarm: Alarm): number => alarm.snooze ?? nextAlarm(alarm.time, alarm.days, alarm.setAt)

export function dayOf(at: number): string {
  const date = new Date(at)
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`
}

/* ---------- Pomodoro ---------- */

export const phaseMs = (pomodoro: Pomodoro, phase = pomodoro.phase): number => pomodoro[phase] * MINUTE

/** The length of the phase under way, or of the one that is ready to start. */
export const phaseLength = (pomodoro: Pomodoro): number => pomodoro.full ?? phaseMs(pomodoro)

export const pomodoroLeft = (pomodoro: Pomodoro, now: number): number =>
  pomodoro.endsAt === null ? (pomodoro.left ?? phaseMs(pomodoro)) : Math.max(0, pomodoro.endsAt - now)

export function phaseAfter(pomodoro: Pomodoro): { phase: Phase; rounds: number } {
  if (pomodoro.phase !== 'focus') return { phase: 'focus', rounds: pomodoro.rounds }
  const rounds = pomodoro.rounds + 1
  return { phase: rounds % pomodoro.every === 0 ? 'long' : 'short', rounds }
}

/** Ending a focus round early still counts the time, from a minute on. */
export function focusSoFar(pomodoro: Pomodoro, now: number): FocusEntry | null {
  if (pomodoro.phase !== 'focus') return null
  const ms = phaseLength(pomodoro) - pomodoroLeft(pomodoro, now)
  return ms < MINUTE ? null : { id: crypto.randomUUID(), day: dayOf(now), ms, round: false, task: pomodoro.task }
}

/* ---------- Workout ---------- */

export type SegmentKind = 'warm' | 'work' | 'rest' | 'cool'
export type Segment = { kind: SegmentKind; from: number; ms: number; round: number }

/** What a workout is made of, in order. There is no rest after the last round. */
export function segments(plan: WorkoutPlan): Segment[] {
  const list: Segment[] = []
  let from = 0
  const add = (kind: SegmentKind, seconds: number, round: number) => {
    if (seconds <= 0) return
    list.push({ kind, from, ms: seconds * SECOND, round })
    from += seconds * SECOND
  }
  add('warm', plan.warm, 1)
  for (let round = 1; round <= plan.rounds; round += 1) {
    add('work', plan.work, round)
    if (round < plan.rounds) add('rest', plan.rest, round)
  }
  add('cool', plan.cool, plan.rounds)
  return list
}

export const workoutMs = (plan: WorkoutPlan): number => segments(plan).reduce((sum, segment) => sum + segment.ms, 0)

export const workoutElapsed = (workout: Workout, now: number): number =>
  workout.startedAt === null ? (workout.elapsed ?? 0) : Math.max(0, now - workout.startedAt)

/** Where a workout is: the segment, what is left of it, and what comes after. */
export function segmentAt(plan: WorkoutPlan, elapsed: number) {
  const list = segments(plan)
  const found = list.findIndex((segment) => elapsed < segment.from + segment.ms)
  const index = found < 0 ? list.length - 1 : found
  const segment = list[index]
  return {
    index,
    segment,
    left: Math.max(0, segment.from + segment.ms - elapsed),
    next: list[index + 1] ?? null,
  }
}

/** The signals of a workout: three beeps before each change, then the change itself. */
export function workoutSignals(plan: WorkoutPlan): { at: number; kind: CueKind }[] {
  const list = segments(plan)
  return list.flatMap((segment, index) => {
    const end = segment.from + segment.ms
    const next = list[index + 1]
    const kind: CueKind = !next ? 'finish' : next.kind === 'work' ? 'work' : 'rest'
    const change = { at: end, kind }
    return segment.ms > 5 * SECOND ? [{ at: end - 3 * SECOND, kind: 'ready' as const }, change] : [change]
  })
}

/* ---------- What the clock has done ---------- */

/** Something that is asking for attention, for the message with the Stop button. */
export type Ringing = { kind: 'timer' | 'alarm' | 'pomodoro'; id: string; name: string; at: number }

export function ringingNow(state: TimerState): Ringing[] {
  const list: Ringing[] = []
  for (const { id, name, ringing } of state.timers)
    if (ringing !== null) list.push({ kind: 'timer', id, name, at: ringing })
  for (const { id, name, ringing } of state.alarms)
    if (ringing !== null) list.push({ kind: 'alarm', id, name, at: ringing })
  if (state.pomodoro.ringing !== null)
    list.push({ kind: 'pomodoro', id: 'pomodoro', name: '', at: state.pomodoro.ringing })
  return list.sort((a, b) => a.at - b.at)
}

/** Whether anything is counting now. An alarm that is set does not count as running. */
export const isRunning = (state: TimerState): boolean =>
  state.timers.some((timer) => timer.endsAt !== null) ||
  state.watch.startedAt !== null ||
  state.pomodoro.endsAt !== null ||
  state.workout.startedAt !== null

/** Whether the page has anything to do for this state, now or later. */
export const isWaiting = (state: TimerState): boolean =>
  isRunning(state) ||
  state.alarms.some((alarm) => alarm.on || alarm.snooze !== null) ||
  ringingNow(state).length > 0 ||
  state.missed.length > 0

/** Whether there will be something to hear. A stopwatch makes no sound. */
export const needsSound = (state: TimerState): boolean =>
  state.sound.tone !== 'none' && state.sound.volume > 0 && Number.isFinite(nextDue(state))

/** The next moment at which `advance` has something to do, or infinity. */
export function nextDue(state: TimerState): number {
  const due = [Number.POSITIVE_INFINITY]
  for (const { endsAt, ringing } of state.timers) {
    if (endsAt !== null) due.push(endsAt)
    if (ringing !== null) due.push(ringing + LONGEST_RING)
  }
  for (const alarm of state.alarms) {
    if (alarm.on || alarm.snooze !== null) due.push(alarmDue(alarm))
    if (alarm.ringing !== null) due.push(alarm.ringing + LONGEST_RING)
  }
  const { pomodoro, workout } = state
  if (pomodoro.endsAt !== null) due.push(pomodoro.endsAt)
  if (pomodoro.ringing !== null) due.push(pomodoro.ringing + LONGEST_RING)
  if (workout.startedAt !== null) {
    const start = workout.startedAt
    const signal = workoutSignals(workout.plan).find(({ at }) => at > workout.seen)
    due.push(start + (signal?.at ?? workoutMs(workout.plan)))
  }
  return Math.min(...due)
}

/** The moment itself when it was noticed on time, so that two open tabs write down the same thing. */
const since = (due: number, now: number) => (now - due < 5 * SECOND ? due : now)

const tooLong = (ringing: number | null, now: number) => ringing !== null && now - ringing >= LONGEST_RING

/**
 * What is over by now. Gives back the same object when nothing is, so a caller
 * can tell whether there is anything to save.
 */
export function advance(state: TimerState, now: number): { state: TimerState; focus: FocusEntry | null } {
  let next = state
  let focus: FocusEntry | null = null

  if (state.timers.some(({ endsAt, ringing }) => (endsAt !== null && endsAt <= now) || tooLong(ringing, now))) {
    next = {
      ...next,
      timers: state.timers.map((timer) => {
        if (timer.endsAt !== null && timer.endsAt <= now) {
          const heard = now - timer.endsAt <= LATE
          return {
            ...timer,
            endsAt: null,
            left: null,
            doneAt: timer.endsAt,
            ringing: heard ? since(timer.endsAt, now) : null,
          }
        }
        return tooLong(timer.ringing, now) ? { ...timer, ringing: null } : timer
      }),
    }
  }

  const missed: Missed[] = []
  const alarms = state.alarms.map((alarm) => {
    let kept = alarm
    if (tooLong(alarm.ringing, now)) {
      missed.push({ id: crypto.randomUUID(), name: alarm.name, at: alarm.ringing! })
      kept = { ...kept, ringing: null }
    }
    if (!alarm.on && alarm.snooze === null) return kept
    const due = alarmDue(alarm)
    if (due > now) return kept
    const heard = now - due <= LATE
    if (!heard) missed.push({ id: crypto.randomUUID(), name: alarm.name, at: due })
    // A snoozed alarm for once is off already; one that repeats goes on to its next day.
    const on = alarm.on && alarm.days.length > 0
    return { ...kept, on, setAt: now, snooze: null, ringing: heard ? since(due, now) : null }
  })
  if (alarms.some((alarm, index) => alarm !== state.alarms[index]))
    next = { ...next, alarms, missed: [...next.missed, ...missed].slice(-MOST_ITEMS) }

  const { pomodoro } = state
  if (tooLong(pomodoro.ringing, now)) next = { ...next, pomodoro: { ...pomodoro, ringing: null } }
  if (pomodoro.endsAt !== null && pomodoro.endsAt <= now) {
    const ended = pomodoro.endsAt
    const { phase, rounds } = phaseAfter(pomodoro)
    if (pomodoro.phase === 'focus') {
      const ms = phaseLength(pomodoro)
      focus = { id: `focus-${ended}`, day: dayOf(ended), ms, round: true, task: pomodoro.task }
    }
    const goesOn = (phase === 'focus' ? pomodoro.autoFocus : pomodoro.autoBreak) && now - ended <= STILL_HERE
    next = {
      ...next,
      pomodoro: {
        ...pomodoro,
        phase,
        rounds,
        left: null,
        endsAt: goesOn ? ended + phaseMs(pomodoro, phase) : null,
        full: goesOn ? phaseMs(pomodoro, phase) : null,
        ringing: !goesOn && now - ended <= LATE ? since(ended, now) : null,
      },
      cue: goesOn ? { id: `pomodoro-${ended}`, kind: phase === 'focus' ? 'focus' : 'break', at: now } : next.cue,
    }
  }

  const { workout } = state
  if (workout.startedAt !== null) {
    const elapsed = now - workout.startedAt
    const total = workoutMs(workout.plan)
    const passed = workoutSignals(workout.plan).filter(({ at }) => at > workout.seen && at <= elapsed)
    if (passed.length || elapsed >= total) {
      const last = passed.at(-1)
      const started = workout.startedAt
      const over = elapsed >= total
      next = {
        ...next,
        workout: over
          ? { ...workout, startedAt: null, elapsed: null, seen: 0, doneAt: started + total }
          : { ...workout, seen: last!.at },
        cue:
          last && elapsed - last.at <= SIGNAL_LATE
            ? { id: `workout-${started}-${last.at}`, kind: last.kind, at: now }
            : next.cue,
      }
    }
  }
  return { state: next, focus }
}

/* ---------- What a press does ---------- */

type Edit = (state: TimerState) => TimerState

const editTimer =
  (id: string, change: (timer: Countdown) => Countdown): Edit =>
  (state) => ({ ...state, timers: state.timers.map((timer) => (timer.id === id ? change(timer) : timer)) })

export const startTimer = (id: string, now: number): Edit =>
  editTimer(id, (timer) => {
    const left = timer.left || timer.ms
    return left > 0 ? { ...timer, endsAt: now + left, left: null, doneAt: null, ringing: null } : timer
  })

export const pauseTimer = (id: string, now: number): Edit =>
  editTimer(id, (timer) => (timer.endsAt === null ? timer : { ...timer, endsAt: null, left: leftOf(timer, now) }))

export const resetTimer = (id: string): Edit =>
  editTimer(id, (timer) => ({ ...timer, endsAt: null, left: null, doneAt: null, ringing: null }))

export const setTimer = (id: string, ms: number): Edit =>
  editTimer(id, (timer) => ({
    ...timer,
    ms: between(ms, 0, LONGEST, 0),
    endsAt: null,
    left: null,
    doneAt: null,
    ringing: null,
  }))

export const nameTimer = (id: string, name: string): Edit =>
  editTimer(id, (timer) => ({ ...timer, name: name.slice(0, NAME_LENGTH) }))

/** Gives more time, to one that runs, one that is paused, or one that has just run out. */
export const addTime = (id: string, ms: number, now: number): Edit =>
  editTimer(id, (timer) => {
    if (timer.endsAt !== null) return { ...timer, endsAt: Math.min(timer.endsAt + ms, now + LONGEST) }
    if (timer.left !== null) return { ...timer, left: Math.min(timer.left + ms, LONGEST) }
    return { ...timer, endsAt: now + ms, doneAt: null, ringing: null }
  })

const editAlarm =
  (id: string, change: (alarm: Alarm) => Alarm): Edit =>
  (state) => ({ ...state, alarms: state.alarms.map((alarm) => (alarm.id === id ? change(alarm) : alarm)) })

export const switchAlarm = (id: string, on: boolean, now: number): Edit =>
  editAlarm(id, (alarm) => ({ ...alarm, on, setAt: now, snooze: null, ringing: null }))

export const SNOOZE = 5 * MINUTE

export const snoozeAlarm = (id: string, now: number): Edit =>
  editAlarm(id, (alarm) => ({ ...alarm, ringing: null, snooze: now + SNOOZE }))

export const stopRinging = ({ kind, id }: Pick<Ringing, 'kind' | 'id'>): Edit =>
  kind === 'timer'
    ? editTimer(id, (timer) => ({ ...timer, ringing: null }))
    : kind === 'alarm'
      ? editAlarm(id, (alarm) => ({ ...alarm, ringing: null }))
      : (state) => ({ ...state, pomodoro: { ...state.pomodoro, ringing: null } })

export const startPomodoro =
  (now: number): Edit =>
  (state) => ({
    ...state,
    pomodoro: {
      ...state.pomodoro,
      endsAt: state.pomodoro.endsAt ?? now + pomodoroLeft(state.pomodoro, now),
      left: null,
      full: phaseLength(state.pomodoro),
      ringing: null,
    },
  })

export const pausePomodoro =
  (now: number): Edit =>
  (state) => ({
    ...state,
    pomodoro: { ...state.pomodoro, endsAt: null, left: pomodoroLeft(state.pomodoro, now) },
  })

/** Stops where it is and gets another phase ready. */
export const toPhase =
  (phase: Phase, rounds?: number): Edit =>
  (state) => ({
    ...state,
    pomodoro: {
      ...state.pomodoro,
      phase,
      rounds: rounds ?? state.pomodoro.rounds,
      endsAt: null,
      left: null,
      full: null,
      ringing: null,
    },
  })

export const startWorkout =
  (now: number): Edit =>
  (state) => {
    const { workout } = state
    if (workout.startedAt !== null) return state
    const elapsed = workout.elapsed ?? 0
    return {
      ...state,
      workout: { ...workout, startedAt: now - elapsed, elapsed: null, seen: elapsed ? workout.seen : 0, doneAt: null },
      // Without a warm-up the work starts with the press, and so does its signal.
      cue: elapsed || workout.plan.warm ? state.cue : { id: `workout-${now}-start`, kind: 'work', at: now },
    }
  }

export const pauseWorkout =
  (now: number): Edit =>
  (state) =>
    state.workout.startedAt === null
      ? state
      : {
          ...state,
          workout: { ...state.workout, startedAt: null, elapsed: workoutElapsed(state.workout, now) },
        }

export const resetWorkout: Edit = (state) => ({
  ...state,
  workout: { ...state.workout, startedAt: null, elapsed: null, seen: 0, doneAt: null },
})

/** Goes to the start of the next segment, or of the one before. */
export const jumpWorkout =
  (step: -1 | 1, now: number): Edit =>
  (state) => {
    const { workout } = state
    const list = segments(workout.plan)
    const elapsed = workoutElapsed(workout, now)
    const { index, segment } = segmentAt(workout.plan, elapsed)
    // Back goes to the start of this one first, as on a music player.
    const target = step === 1 ? index + 1 : elapsed - segment.from > 3 * SECOND ? index : Math.max(0, index - 1)
    if (target >= list.length) return resetWorkout(state)
    const from = list[target].from
    return {
      ...state,
      workout: {
        ...workout,
        seen: from,
        doneAt: null,
        ...(workout.startedAt === null ? { elapsed: from } : { startedAt: now - from }),
      },
    }
  }
