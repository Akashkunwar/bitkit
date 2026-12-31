import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useTimers } from '../../lib/timerEngine'
import { useQueryMode } from '../../lib/useQueryMode'
import { AlarmPanel } from './AlarmPanel'
import { CountdownPanel } from './CountdownPanel'
import { DateCountdown } from './DateCountdown'
import { IntervalPanel } from './IntervalPanel'
import { PomodoroPanel } from './PomodoroPanel'
import { SoundSettings } from './SoundSettings'
import { StopwatchPanel } from './StopwatchPanel'
import './timers.css'

const MODE_IDS = ['countdown', 'alarm', 'stopwatch', 'pomodoro', 'interval', 'date'] as const
type Mode = (typeof MODE_IDS)[number]

const MODE_NAMES: Record<Mode, { en: string; hi: string }> = {
  countdown: { en: 'Countdown', hi: 'काउंटडाउन' },
  alarm: { en: 'Alarm', hi: 'अलार्म' },
  stopwatch: { en: 'Stopwatch', hi: 'स्टॉपवॉच' },
  pomodoro: { en: 'Pomodoro', hi: 'पोमोडोरो' },
  interval: { en: 'Intervals', hi: 'इंटरवल' },
  date: { en: 'To a date', hi: 'तारीख तक' },
}

export default function TimersTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'countdown')
  const { silent, kept } = useTimers()

  return (
    <ToolLayout
      title={L('Timers', 'टाइमर')}
      lede={L(
        'Countdowns, an alarm clock, a stopwatch, Pomodoro and workout intervals. They go on while you use other tools or reload the page.',
        'काउंटडाउन, अलार्म घड़ी, स्टॉपवॉच, पोमोडोरो और कसरत के इंटरवल। दूसरे टूल खोलने या पेज रीलोड करने पर भी ये चलते रहते हैं।',
      )}
    >
      <div className="timers-mode">
        <Segmented
          label={L('Mode', 'मोड')}
          hideLabel
          value={mode}
          options={MODE_IDS.map((value) => ({ value, label: MODE_NAMES[value][language] }))}
          onChange={setMode}
        />
        <div role="status">
          {silent ? (
            <p className="banner">
              {L(
                'The page was reloaded, so the browser keeps the sound off. Press anywhere on the page to switch it on.',
                'पेज रीलोड हुआ है, इसलिए ब्राउज़र ने आवाज़ रोक रखी है। उसे चालू करने के लिए पेज पर कहीं भी दबाएँ।',
              )}
            </p>
          ) : null}
          {kept ? null : (
            <p className="banner warn">
              {L(
                'This browser does not let BitKit save anything, so a reload stops the timers.',
                'यह ब्राउज़र BitKit को कुछ सेव नहीं करने देता, इसलिए रीलोड करने पर टाइमर रुक जाएँगे।',
              )}
            </p>
          )}
        </div>
      </div>

      {mode === 'countdown' ? <CountdownPanel /> : null}
      {mode === 'alarm' ? <AlarmPanel /> : null}
      {mode === 'stopwatch' ? <StopwatchPanel /> : null}
      {mode === 'pomodoro' ? <PomodoroPanel /> : null}
      {mode === 'interval' ? <IntervalPanel /> : null}
      {mode === 'date' ? <DateCountdown /> : null}

      {mode === 'stopwatch' || mode === 'date' ? null : <SoundSettings />}
    </ToolLayout>
  )
}
