import { useMemo } from 'react'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { languageForVoice, NATURAL_VOICES, type NaturalVoiceId } from '../../lib/naturalSpeech/voices'
import { readsScript } from '../../lib/speech'
import type { SpeechSettings } from './SpeechTool'

type Props = {
  settings: SpeechSettings
  update: (patch: Partial<SpeechSettings>) => void
  voices: SpeechSynthesisVoice[]
  hasDeviceVoices: boolean
  deviceVoice: SpeechSynthesisVoice | undefined
  naturalId: NaturalVoiceId
  /** What the text is written in, from `writtenIn`. */
  script: string | null
  readsThis: boolean
  allowed: boolean
  onAllow: () => void
  /** This online voice was given a yes earlier. */
  agreedOnline: boolean
  onTakeBack: () => void
  onVolume: (volume: number) => void
}

const VOICE_WORDS: Record<string, { en: string; hi: string }> = {
  'en-us': { en: 'American English', hi: 'अमेरिकी अंग्रेज़ी' },
  'en-gb': { en: 'British English', hi: 'ब्रिटिश अंग्रेज़ी' },
  hi: { en: 'Hindi', hi: 'हिंदी' },
  fr: { en: 'French', hi: 'फ़्रेंच' },
  es: { en: 'Spanish', hi: 'स्पैनिश' },
}

const base = (lang: string) => lang.split(/[-_]/)[0]

export function VoicePanel(props: Props) {
  const { settings, update, voices, deviceVoice, naturalId, script, readsThis, allowed } = props
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const natural = settings.engine === 'natural'

  const languages = useMemo(() => {
    let names: Intl.DisplayNames | null = null
    try {
      names = new Intl.DisplayNames([language], { type: 'language' })
    } catch {
      /* an old browser; the code itself is shown */
    }
    const name = (code: string) => {
      try {
        return names?.of(code) ?? code
      } catch {
        return code
      }
    }
    return [...new Set(voices.map((voice) => base(voice.lang)).filter(Boolean))]
      .map((code) => ({ code, name: name(code) }))
      .sort((a, b) => a.name.localeCompare(b.name, language))
  }, [voices, language])

  const offered = settings.lang ? voices.filter((voice) => base(voice.lang) === settings.lang) : voices
  // One that runs on the device comes before one that sends the text away.
  const able = voices.filter((voice) => readsScript(voice.lang, script))
  const better = able.find((voice) => voice.localService) ?? able[0]
  const naturalFits = NATURAL_VOICES.find((voice) => readsScript(languageForVoice(voice.id), script))

  const mismatch = readsThis ? null : (
    <div className="banner warn">
      <p>
        {L('This voice is for another language than the text.', 'यह आवाज़ टेक्स्ट की भाषा के लिए नहीं है।')}{' '}
        {!naturalFits && !better
          ? L(
              'No voice here can read it. You can add one in the language settings of this device.',
              'यहाँ कोई आवाज़ इसे नहीं पढ़ सकती। डिवाइस की भाषा सेटिंग में नई आवाज़ जोड़ी जा सकती है।',
            )
          : null}
      </p>
      {naturalFits ? (
        <button
          type="button"
          className="btn"
          onClick={() => update({ engine: 'natural', naturalVoice: naturalFits.id })}
        >
          {L(
            `Use the natural ${VOICE_WORDS[languageForVoice(naturalFits.id)].en} voice`,
            `${VOICE_WORDS[languageForVoice(naturalFits.id)].hi} की प्राकृतिक आवाज़ चुनें`,
          )}
        </button>
      ) : better ? (
        <button
          type="button"
          className="btn"
          onClick={() => update({ engine: 'device', lang: base(better.lang), voice: better.voiceURI })}
        >
          {L(`Use ${better.name}`, `${better.name} चुनें`)}
          {better.localService ? '' : L(' (online)', ' (ऑनलाइन)')}
        </button>
      ) : null}
    </div>
  )

  return (
    <>
      <Segmented
        label={L('Kind of voice', 'किस तरह की आवाज़')}
        value={settings.engine}
        options={[
          { value: 'natural', label: L('Natural', 'प्राकृतिक') },
          { value: 'device', label: L('This device', 'इस डिवाइस की') },
        ]}
        onChange={(engine) => update({ engine })}
      />
      {natural && !allowed ? (
        <div className="banner speech-ask">
          <p>
            {L(
              'The natural voice needs a one-time download of about 30 MB: a speech model from huggingface.co (8 MB), pronunciation files from cdn.jsdelivr.net (2 MB, and 6 MB more for English) and an engine from this site (15 MB). After that it works offline. Your text is not sent.',
              'प्राकृतिक आवाज़ एक बार लगभग 30 MB डाउनलोड करती है: huggingface.co से आवाज़ का मॉडल (8 MB), cdn.jsdelivr.net से उच्चारण की फ़ाइलें (2 MB, अंग्रेज़ी के लिए 6 MB और), और इसी साइट से इंजन (15 MB)। इसके बाद यह ऑफ़लाइन चलती है। आपका टेक्स्ट कहीं नहीं भेजा जाता।',
            )}
          </p>
          <button type="button" className="btn btn-primary" onClick={props.onAllow}>
            {L('Allow voice download', 'आवाज़ डाउनलोड करने दें')}
          </button>
        </div>
      ) : null}
      {mismatch}
      {!natural && !voices.length ? (
        <p className="banner warn">
          {props.hasDeviceVoices
            ? L(
                'This browser offers no voices of its own right now. Use the natural voice instead.',
                'इस ब्राउज़र में अभी अपनी कोई आवाज़ नहीं है। प्राकृतिक आवाज़ चुनें।',
              )
            : L(
                'This browser cannot speak by itself. Use the natural voice instead.',
                'यह ब्राउज़र खुद नहीं बोल सकता। प्राकृतिक आवाज़ चुनें।',
              )}
        </p>
      ) : null}
      {natural ? (
        <label className="field">
          <span>{L('Voice', 'आवाज़')}</span>
          <select value={naturalId} onChange={(event) => update({ naturalVoice: event.target.value })}>
            {NATURAL_VOICES.map((voice) => (
              <option key={voice.id} value={voice.id}>
                {voice.label} · {VOICE_WORDS[languageForVoice(voice.id)][language]} ·{' '}
                {voice.id[1] === 'f' ? L('female', 'महिला') : L('male', 'पुरुष')}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <>
          <label className="field">
            <span>{L('Language', 'भाषा')}</span>
            <select value={settings.lang} onChange={(event) => update({ lang: event.target.value, voice: '' })}>
              <option value="">
                {L(`All languages (${voices.length} voices)`, `सभी भाषाएँ (${voices.length} आवाज़ें)`)}
              </option>
              {languages.map((item) => (
                <option key={item.code} value={item.code}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>{L('Voice', 'आवाज़')}</span>
            <select value={deviceVoice?.voiceURI ?? ''} onChange={(event) => update({ voice: event.target.value })}>
              {offered.length ? null : <option value="">{L('No voices installed', 'कोई आवाज़ नहीं है')}</option>}
              {offered.map((voice) => (
                <option key={voice.voiceURI} value={voice.voiceURI}>
                  {voice.name} · {voice.lang}
                  {voice.localService ? '' : L(' (online)', ' (ऑनलाइन)')}
                </option>
              ))}
            </select>
          </label>
          {deviceVoice && !deviceVoice.localService ? (
            <div className="hint speech-online">
              <span>
                {props.agreedOnline
                  ? L(
                      'You said yes to this online voice, so the text goes to its maker.',
                      'आपने इस ऑनलाइन आवाज़ को हाँ कहा है, इसलिए टेक्स्ट इसे बनाने वाली कंपनी को जाता है।',
                    )
                  : L(
                      'This voice works online. BitKit asks before it sends the text.',
                      'यह आवाज़ ऑनलाइन चलती है। टेक्स्ट भेजने से पहले BitKit पूछेगा।',
                    )}
              </span>
              {props.agreedOnline ? (
                <button type="button" className="btn" onClick={props.onTakeBack}>
                  {L('Ask me again', 'मुझसे दोबारा पूछें')}
                </button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
      <label className="field">
        <span>
          {L('Speed', 'गति')} · {settings.rate.toFixed(1)}×
        </span>
        <input
          type="range"
          min={0.5}
          max={2}
          step={0.1}
          value={settings.rate}
          onChange={(event) => update({ rate: Number(event.target.value) })}
        />
      </label>
      {natural ? null : (
        <label className="field">
          <span>
            {L('Pitch', 'सुर')} · {settings.pitch.toFixed(1)}
          </span>
          <input
            type="range"
            min={0.5}
            max={1.5}
            step={0.1}
            value={settings.pitch}
            onChange={(event) => update({ pitch: Number(event.target.value) })}
          />
        </label>
      )}
      <label className="field">
        <span>
          {L('Volume', 'आवाज़ का स्तर')} · {Math.round(settings.volume * 100)}%
        </span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={settings.volume}
          onChange={(event) => {
            const volume = Number(event.target.value)
            update({ volume })
            props.onVolume(volume)
          }}
        />
      </label>
    </>
  )
}
