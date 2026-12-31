import { useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { NumberSlider } from '../../components/NumberSlider'
import { useI18n } from '../../lib/i18n'
import { changeTimers, hearTone, useTimers } from '../../lib/timerEngine'
import { TONES, type TimerSound, type Tone } from '../../lib/timers'

const TONE_NAMES: Record<Tone, { en: string; hi: string }> = {
  bell: { en: 'Bell', hi: 'घंटी' },
  beeps: { en: 'Beeps', hi: 'बीप' },
  chime: { en: 'Clock chime', hi: 'दीवार घड़ी' },
  soft: { en: 'Soft', hi: 'धीमी' },
  ring: { en: 'Old telephone', hi: 'पुराना टेलीफ़ोन' },
  none: { en: 'No sound', hi: 'कोई आवाज़ नहीं' },
}

const canNotify = () => typeof Notification !== 'undefined'
const canStayAwake = () => typeof navigator !== 'undefined' && 'wakeLock' in navigator

/** One set of choices for every timer on the page. */
export function SoundSettings() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { state } = useTimers()
  const { sound } = state
  const [problem, setProblem] = useState<string | null>(null)
  const set = (change: Partial<TimerSound>) =>
    changeTimers((current) => ({ ...current, sound: { ...current.sound, ...change } }))

  const hear = async () => {
    setProblem(null)
    if (!(await hearTone())) setProblem(L('This browser did not play the sound.', 'इस ब्राउज़र ने आवाज़ नहीं बजाई।'))
  }

  const askToNotify = async (on: boolean) => {
    setProblem(null)
    if (!on) return set({ notify: false })
    const answer = await Notification.requestPermission().catch(() => 'denied')
    if (answer === 'granted') return set({ notify: true })
    setProblem(
      L(
        'The browser does not let BitKit show messages. You can change that in the settings of the browser for this site.',
        'ब्राउज़र BitKit को सूचना नहीं दिखाने दे रहा। इसे ब्राउज़र में इस साइट की सेटिंग से बदल सकते हैं।',
      ),
    )
  }

  const quiet = sound.tone === 'none' || sound.volume === 0
  return (
    <details className="panel timer-sound">
      <summary>
        {quiet ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
        <span>
          {L('Sound and screen', 'आवाज़ और स्क्रीन')}
          <small>
            {quiet ? L('No sound', 'कोई आवाज़ नहीं') : `${TONE_NAMES[sound.tone][language]}, ${sound.volume}%`}
          </small>
        </span>
      </summary>
      <div className="timer-sound-row">
        <label className="field">
          <span>{L('Sound', 'आवाज़')}</span>
          <select
            className="text-input"
            value={sound.tone}
            onChange={(event) => {
              const tone = event.target.value as Tone
              set({ tone })
              if (tone !== 'none') void hear()
            }}
          >
            {TONES.map((tone) => (
              <option key={tone} value={tone}>
                {TONE_NAMES[tone][language]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" disabled={quiet} onClick={() => void hear()}>
          {L('Hear it', 'सुनें')}
        </button>
      </div>
      {sound.tone === 'none' ? null : (
        <NumberSlider
          label={L('Volume', 'आवाज़ का स्तर')}
          value={sound.volume}
          min={0}
          max={100}
          step={5}
          suffix="%"
          onChange={(volume) => set({ volume: Math.max(0, volume) })}
        />
      )}
      <label className="timer-check">
        <input type="checkbox" checked={sound.repeat} onChange={(event) => set({ repeat: event.target.checked })} />
        <span>
          {L('Keep ringing until I press Stop', 'जब तक मैं बंद न करूँ, बजता रहे')}
          <small>{L('It goes quiet by itself after 10 minutes.', '10 मिनट बाद यह अपने आप चुप हो जाता है।')}</small>
        </span>
      </label>
      {canStayAwake() ? (
        <label className="timer-check">
          <input type="checkbox" checked={sound.awake} onChange={(event) => set({ awake: event.target.checked })} />
          <span>{L('Keep the screen on while a timer runs', 'टाइमर चलने तक स्क्रीन चालू रखें')}</span>
        </label>
      ) : null}
      {canNotify() ? (
        <label className="timer-check">
          <input
            type="checkbox"
            checked={sound.notify && Notification.permission === 'granted'}
            onChange={(event) => void askToNotify(event.target.checked)}
          />
          <span>
            {L('Also show a message from the browser', 'ब्राउज़र की सूचना भी दिखाएँ')}
            <small>
              {L(
                'For when you are in another program. The browser asks you first.',
                'जब आप किसी दूसरे प्रोग्राम में हों। ब्राउज़र पहले आपसे पूछता है।',
              )}
            </small>
          </span>
        </label>
      ) : null}
      <ErrorText>{problem}</ErrorText>
      <p className="hint">
        {L(
          'An iPhone or iPad in silent mode stays quiet, whatever is chosen here.',
          'साइलेंट मोड वाला iPhone या iPad चुप रहता है, यहाँ कुछ भी चुना हो।',
        )}
      </p>
    </details>
  )
}
