import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { AlarmClock, BellRing, VolumeX } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { dateLocale } from '../lib/numberStyle'
import { steadyInterval } from '../lib/miniWindow'
import { changeTimers, onBeat, useTimers } from '../lib/timerEngine'
import {
  addTime,
  alarmDue,
  clockText,
  DAY,
  isRunning,
  leftOf,
  MINUTE,
  pomodoroLeft,
  ringingNow,
  segmentAt,
  snoozeAlarm,
  startPomodoro,
  stopRinging,
  workoutElapsed,
  type Ringing,
  type TimerState,
} from '../lib/timers'
import { useWakeLock } from '../lib/wakeLock'
import './timerDock.css'

type Shown = { mode: string; text: string; name: string }

/** The one thing worth showing in a small place: what ends first, or else the stopwatch. */
function soonest(state: TimerState, now: number, L: (en: string, hi: string) => string): Shown | null {
  const { timers, pomodoro, workout, watch } = state
  const list = timers
    .filter((timer) => timer.endsAt !== null)
    .map((timer) => ({ mode: 'countdown', left: leftOf(timer, now), name: timer.name || L('Timer', 'टाइमर') }))
  if (pomodoro.endsAt !== null) {
    const name = pomodoro.phase === 'focus' ? L('Focus', 'फ़ोकस') : L('Break', 'ब्रेक')
    list.push({ mode: 'pomodoro', left: pomodoroLeft(pomodoro, now), name })
  }
  if (workout.startedAt !== null) {
    const { left } = segmentAt(workout.plan, workoutElapsed(workout, now))
    list.push({ mode: 'interval', left, name: L('Intervals', 'इंटरवल') })
  }
  for (const alarm of state.alarms) {
    // An alarm for next week is no news on every page.
    const left = alarm.on || alarm.snooze !== null ? alarmDue(alarm) - now : DAY
    if (left < DAY) list.push({ mode: 'alarm', left, name: alarm.name || L('Alarm', 'अलार्म') })
  }
  const first = list.sort((a, b) => a.left - b.left)[0]
  if (first && (first.mode !== 'alarm' || watch.startedAt === null))
    return { mode: first.mode, text: clockText(first.left), name: first.name }
  if (watch.startedAt === null) return null
  return {
    mode: 'stopwatch',
    text: clockText(now - watch.startedAt, true).slice(0, -3),
    name: L('Stopwatch', 'स्टॉपवॉच'),
  }
}

/** A message from the browser. On Android only the service worker may show one. */
async function notify(title: string, body: string, tag: string): Promise<void> {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
  const options: NotificationOptions = { body, tag, icon: '/icon-192.png', silent: true, requireInteraction: true }
  try {
    const note = new Notification(title, options)
    note.onclick = () => {
      window.focus()
      note.close()
    }
  } catch {
    const worker = await navigator.serviceWorker?.getRegistration().catch(() => undefined)
    await worker?.showNotification(title, options).catch(() => undefined)
  }
}

/** An open dialog, or what is in full screen: the browser switches off the page outside of it. */
function activePart(): HTMLElement {
  const dialog =
    document.activeElement?.closest('dialog') ?? [...document.querySelectorAll<HTMLElement>('dialog[open]')].at(-1)
  const full = document.fullscreenElement
  // A video or a picture shows nothing that is put into it.
  const holds = full instanceof HTMLElement && !full.matches('video, img, canvas, iframe')
  return dialog ?? (holds ? full : document.body)
}

/** Older browsers have no popovers. There the message lies above the page by its z-index. */
const canPop = (element: HTMLElement | null): element is HTMLElement =>
  !!element?.isConnected && typeof element.showPopover === 'function'

/**
 * Keeps the message where it can be seen and pressed: inside the part of the
 * page that is active, and as a popover above everything else.
 */
function useOnTop(on: boolean) {
  const [host, setHost] = useState<HTMLElement>(() => document.body)
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!on) return
    const look = () => setHost(activePart())
    look()
    const observer = new MutationObserver(look)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] })
    document.addEventListener('fullscreenchange', look)
    return () => {
      observer.disconnect()
      document.removeEventListener('fullscreenchange', look)
      setHost(document.body)
    }
  }, [on])
  useLayoutEffect(() => {
    const element = box.current
    if (!on || !canPop(element)) return
    // What was shown last is on top, so it is shown again after a change to full screen.
    const raise = () => {
      if (element.matches(':popover-open')) element.hidePopover()
      element.showPopover()
    }
    raise()
    document.addEventListener('fullscreenchange', raise)
    return () => {
      document.removeEventListener('fullscreenchange', raise)
      if (element.isConnected && element.matches(':popover-open')) element.hidePopover()
    }
  }, [on, host])
  return { host, box }
}

/**
 * The part of Timers that is on every page: a chip with the time that is left,
 * and a message with a Stop button when something is over.
 */
export function TimerDock({ onTimers }: { onTimers: boolean }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { state, silent } = useTimers()
  const [now, setNow] = useState(() => Date.now())
  const running = isRunning(state)
  const waiting = running || state.alarms.some((alarm) => alarm.on || alarm.snooze !== null)
  const ringing = ringingNow(state)
  useWakeLock(state.sound.awake && (running || ringing.length > 0))

  useEffect(() => {
    if (!waiting) return
    setNow(Date.now())
    return steadyInterval(() => setNow(Date.now()), 500)
  }, [waiting])

  const time = (at: number) =>
    new Date(at).toLocaleTimeString(dateLocale(language), { hour: 'numeric', minute: '2-digit' })
  const titleOf = ({ kind, name, at }: Ringing) => {
    if (kind === 'timer')
      return name ? L(`${name}: time is up`, `${name}: समय पूरा हुआ`) : L('Time is up', 'समय पूरा हुआ')
    if (kind === 'alarm') return name ? `${time(at)} ${name}` : L(`Alarm, ${time(at)}`, `अलार्म, ${time(at)}`)
    return state.pomodoro.phase === 'focus'
      ? L('The break is over', 'ब्रेक खत्म हुआ')
      : L('Focus round done. Time for a break', 'फ़ोकस का समय पूरा। अब ब्रेक लें')
  }

  // Told once for each thing that is over.
  const told = useRef(new Set<string>())
  const keys = ringing.map(({ kind, id, at }) => `${kind}-${id}-${at}`).join(' ')
  useEffect(() => {
    const before = told.current
    told.current = new Set(keys.split(' '))
    for (const ring of ringingNow(state)) {
      if (before.has(`${ring.kind}-${ring.id}-${ring.at}`) || Date.now() - ring.at > 5000) continue
      if (state.sound.notify && (document.hidden || !document.hasFocus()))
        void notify(titleOf(ring), 'BitKit', `timer-${ring.kind}-${ring.id}`)
    }
    if (!keys) return
    // Chrome asks for a press on the page first, and says so in the console otherwise.
    if (!navigator.userActivation?.hasBeenActive) return
    navigator.vibrate?.(Array.from({ length: 60 }, (_, i) => (i % 4 === 3 ? 1000 : i % 2 ? 150 : 400)))
    return () => void navigator.vibrate?.(0)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each new key, in whatever language is on
  }, [keys])

  const alert = ringing[0] ? titleOf(ringing[0]) : null
  const chip = soonest(state, now, L)
  // On its own page the tab counts along, so it can be read from another tab.
  const title = alert ?? (onTimers && running && chip ? `${chip.text} ${chip.name}` : null)
  const shown = useRef<{ ours: string; theirs: string } | null>(null)
  useEffect(() => {
    if (title === null) {
      if (shown.current && document.title === shown.current.ours) document.title = shown.current.theirs
      shown.current = null
      return
    }
    // The page has set a title of its own in the meantime, so that is the one to go back to.
    const theirs = shown.current && document.title === shown.current.ours ? shown.current.theirs : document.title
    shown.current = { ours: title, theirs }
    document.title = title
  }, [title])
  // The visitor left for another page: the title belongs to that one now.
  useEffect(() => () => void (shown.current = null), [onTimers])
  // A hidden tab is slowed down to a tick a minute, except for this one.
  useEffect(() => onBeat(() => document.hidden && setNow(Date.now())), [])

  const missed = state.missed
  const { host, box } = useOnTop(ringing.length > 0 || missed.length > 0)
  return (
    <>
      {chip && !onTimers ? (
        <Link
          className="timer-chip"
          to={`/timers?mode=${chip.mode}`}
          aria-label={L(`${chip.name}, ${chip.text}. Open Timers`, `${chip.name}, ${chip.text}। टाइमर खोलें`)}
          title={
            silent
              ? L('Press anywhere on the page to switch the sound on.', 'आवाज़ चालू करने के लिए पेज पर कहीं भी दबाएँ।')
              : chip.name
          }
        >
          {silent ? <VolumeX size={15} aria-hidden="true" /> : <AlarmClock size={15} aria-hidden="true" />}
          <span>{chip.text}</span>
        </Link>
      ) : null}
      {createPortal(
        <div ref={box} className="timer-alerts no-print" role="alert" popover="manual">
          {ringing.map((ring) => (
            <div key={`${ring.kind}-${ring.id}`} className="timer-alert">
              <BellRing size={20} aria-hidden="true" />
              <p dir="auto">
                <strong>{titleOf(ring)}</strong>
                {silent ? <span>{L('Press anywhere to hear it.', 'आवाज़ सुनने के लिए कहीं भी दबाएँ।')}</span> : null}
              </p>
              <div className="timer-alert-actions">
                {ring.kind === 'alarm' ? (
                  <button type="button" className="btn" onClick={() => changeTimers(snoozeAlarm(ring.id, Date.now()))}>
                    {L('5 more minutes', '5 मिनट और')}
                  </button>
                ) : ring.kind === 'timer' ? (
                  <button
                    type="button"
                    className="btn"
                    onClick={() => changeTimers(addTime(ring.id, MINUTE, Date.now()))}
                  >
                    {L('1 more minute', '1 मिनट और')}
                  </button>
                ) : (
                  <button type="button" className="btn" onClick={() => changeTimers(startPomodoro(Date.now()))}>
                    {state.pomodoro.phase === 'focus'
                      ? L('Start focus', 'फ़ोकस शुरू करें')
                      : L('Start break', 'ब्रेक शुरू करें')}
                  </button>
                )}
                <button type="button" className="btn btn-primary" onClick={() => changeTimers(stopRinging(ring))}>
                  {L('Stop', 'बंद करें')}
                </button>
              </div>
            </div>
          ))}
          {missed.length ? (
            <div className="timer-alert" data-quiet="true">
              <AlarmClock size={20} aria-hidden="true" />
              <p dir="auto">
                <strong>{L('Alarm missed', 'अलार्म छूट गया')}</strong>
                <span>
                  {missed
                    .slice(-3)
                    .map(({ name, at }) => {
                      const day = new Date(at).toLocaleDateString(dateLocale(language), {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'short',
                      })
                      return `${name ? `${name}, ` : ''}${day}, ${time(at)}`
                    })
                    .join(' · ')}
                  {missed.length > 3 ? L(` and ${missed.length - 3} more`, ` और ${missed.length - 3}`) : ''}
                </span>
              </p>
              <div className="timer-alert-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => changeTimers((current) => ({ ...current, missed: [] }))}
                >
                  {L('OK', 'ठीक है')}
                </button>
              </div>
            </div>
          ) : null}
        </div>,
        host,
      )}
    </>
  )
}
