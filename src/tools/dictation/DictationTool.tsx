import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Copy, Download, Eraser, Mic, Square } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { useHandoff } from '../../lib/useHandoff'
import { handoffText } from '../../lib/handoff'
import { useDraft } from '../../lib/drafts'
import { useUnsavedWork } from '../../lib/unsaved'
import { useRemoval } from '../../lib/useRemoval'
import { useWakeLock } from '../../lib/wakeLock'
import { useCopied } from '../../lib/useCopied'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { showNumber } from '../../lib/numberStyle'
import {
  addHeard,
  canDictate,
  dictationLanguage,
  DICTATION_LANGUAGES,
  INDIAN_DICTATION,
  listensHere,
  OTHER_DICTATION,
  startDictation,
  type Dictation,
  type ListenProblem,
} from '../../lib/speechListen'
import { writtenIn } from '../../lib/speech'
import './dictation.css'

const DEFAULTS = { lang: '', known: false }
const RULES: SettingRules<typeof DEFAULTS> = { lang: ['', ...DICTATION_LANGUAGES] }

const PROBLEMS: Record<ListenProblem, { en: string; hi: string }> = {
  blocked: {
    en: 'The microphone is blocked for this page. Allow it in the browser’s site settings, then press the microphone again.',
    hi: 'इस पेज के लिए माइक्रोफ़ोन बंद है। ब्राउज़र की साइट सेटिंग में अनुमति दें, फिर माइक्रोफ़ोन दोबारा दबाएँ।',
  },
  'no-service': {
    en: 'This browser has its speech service turned off. Try Chrome, Edge or Safari.',
    hi: 'इस ब्राउज़र में बोली पहचानने की सेवा बंद है। Chrome, Edge या Safari आज़माएँ।',
  },
  'no-microphone': {
    en: 'No microphone was found. Connect one, or check that another app is not using it.',
    hi: 'कोई माइक्रोफ़ोन नहीं मिला। माइक्रोफ़ोन जोड़ें, या देखें कि कोई दूसरा ऐप उसे इस्तेमाल तो नहीं कर रहा।',
  },
  network: {
    en: 'The browser could not reach its speech service. Check your connection, then press the microphone again.',
    hi: 'ब्राउज़र अपनी बोली सेवा तक नहीं पहुँच सका। इंटरनेट देखें, फिर माइक्रोफ़ोन दोबारा दबाएँ।',
  },
  language: {
    en: 'This browser cannot listen in that language. Pick another one.',
    hi: 'यह ब्राउज़र उस भाषा में नहीं सुन सकता। दूसरी भाषा चुनें।',
  },
  stopped: {
    en: 'The browser keeps stopping the microphone. Close other apps that use it, then try again.',
    hi: 'ब्राउज़र माइक्रोफ़ोन को बार-बार रोक रहा है। उसे इस्तेमाल कर रहे दूसरे ऐप बंद करें, फिर कोशिश करें।',
  },
}

/** "Hindi (India)", in the language of the page. */
function languageNames(codes: string[], page: 'en' | 'hi') {
  let names: Intl.DisplayNames | null = null
  try {
    names = new Intl.DisplayNames([page], { type: 'language', languageDisplay: 'standard' })
  } catch {
    /* an old browser; the code itself is shown */
  }
  return codes.map((code) => {
    // Without the script, "Punjabi (Gurmukhi, India)" reads like the rest.
    const plain = code.replace('-Guru', '')
    return { code, name: names?.of(plain) ?? code }
  })
}

type Phase = 'off' | 'on' | 'ending'

export default function DictationTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const supported = canDictate()
  const { settings, update } = useToolSettings('dictation', DEFAULTS, RULES)
  const [text, setText] = useState('')
  const [interim, setInterim] = useState('')
  const [phase, setPhase] = useState<Phase>('off')
  const [problem, setProblem] = useState<ListenProblem | null>(null)
  const [local, setLocal] = useState(false)
  const session = useRef<Dictation | null>(null)
  const box = useRef<HTMLTextAreaElement | null>(null)
  const { copied, copy } = useCopied()
  const takeOut = useRemoval()

  useDraft('dictation', text, setText)
  useUnsavedWork(text)
  useWakeLock(phase !== 'off')
  useHandoff((payload) => {
    void handoffText(payload).then((arrived) => {
      if (arrived) setText(arrived)
    })
  })

  const lang = settings.lang || dictationLanguage(language, navigator.languages ?? [navigator.language])

  /** Goes up with every start and stop, so that a start which is still being prepared can tell it is no longer wanted. */
  const turn = useRef(0)
  useEffect(
    () => () => {
      turn.current += 1
      session.current?.cancel()
    },
    [],
  )

  // New words are at the end, so keep the end in view.
  useEffect(() => {
    const area = box.current
    if (area && phase === 'on') area.scrollTop = area.scrollHeight
  }, [text, phase])

  const begin = async (code: string) => {
    turn.current += 1
    const mine = turn.current
    session.current?.cancel()
    session.current = null
    setProblem(null)
    setInterim('')
    setPhase('on')
    // Asked only now, not when the page opens: the question alone crashes the tab in some builds of Chromium.
    const here = await listensHere(code)
    if (turn.current !== mine) return
    setLocal(here)
    session.current = startDictation({
      lang: code,
      local: here,
      onText: (words, final) => {
        if (final) setText((current) => addHeard(current, words))
        // Kept words are no longer on the way, or a change of language would add them again.
        setInterim(final ? '' : words.trim())
      },
      onError: setProblem,
      onEnd: () => {
        session.current = null
        setInterim('')
        setPhase('off')
      },
    })
  }

  const press = () => {
    if (phase === 'on') {
      if (session.current) {
        setPhase('ending')
        session.current.stop()
      } else {
        turn.current += 1
        setPhase('off')
      }
      return
    }
    if (phase === 'ending') return
    void begin(lang)
    if (!settings.known) update({ known: true })
  }

  const choose = (code: string) => {
    update({ lang: code })
    setLocal(false)
    if (phase !== 'on') return
    // Words said so far belong to the old language. The new one starts at once.
    if (interim) setText((current) => addHeard(current, interim))
    void begin(code)
  }

  const menu = useMemo(() => {
    const sort = (list: { code: string; name: string }[]) =>
      [...list].sort((a, b) => a.name.localeCompare(b.name, language))
    return { indian: languageNames(INDIAN_DICTATION, language), other: sort(languageNames(OTHER_DICTATION, language)) }
  }, [language])

  // Chinese, Japanese and Thai have no spaces to count words by.
  const spaced = !['zh', 'ja', 'th'].includes(writtenIn(text) ?? '')
  const count = spaced ? (text.match(/\S+/g)?.length ?? 0) : [...text.replace(/\s/g, '')].length
  const micName =
    phase === 'on'
      ? L('Stop', 'रोकें')
      : phase === 'ending'
        ? L('Finishing', 'पूरा हो रहा है')
        : L('Start speaking', 'बोलना शुरू करें')

  return (
    <ToolLayout
      title="Dictation"
      lede="Speak, and your words are typed for you. Pauses are fine: it listens until you press Stop."
    >
      {supported ? null : (
        <p className="banner warn">
          {L(
            'This browser cannot turn speech into text. Chrome, Edge and Safari can. For a recording you already have, use ',
            'यह ब्राउज़र बोली को टेक्स्ट में नहीं बदल सकता। Chrome, Edge और Safari बदल सकते हैं। पहले से मौजूद रिकॉर्डिंग के लिए यह इस्तेमाल करें: ',
          )}
          <Link to="/transcribe">{L('Transcribe', 'ट्रांसक्राइब')}</Link>
          {L('.', '।')}
        </p>
      )}
      <div className="split dictation-split">
        <section className="panel dictation-mic-panel">
          <label className="field">
            <span>{L('Language you will speak', 'आप किस भाषा में बोलेंगे')}</span>
            <select value={lang} onChange={(event) => choose(event.target.value)}>
              <optgroup label={L('Indian languages', 'भारतीय भाषाएँ')}>
                {menu.indian.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </optgroup>
              <optgroup label={L('Other languages', 'दूसरी भाषाएँ')}>
                {menu.other.map(({ code, name }) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <button
            type="button"
            className="dictation-mic"
            data-on={phase === 'on' || undefined}
            disabled={!supported || phase === 'ending'}
            onClick={press}
          >
            {phase === 'on' ? <Square size={34} aria-hidden="true" /> : <Mic size={40} aria-hidden="true" />}
            <span>{micName}</span>
          </button>
          <StatusText tone="quiet" className="dictation-state">
            {phase === 'on' ? L('Listening. Speak now.', 'सुन रहा है। अब बोलें।') : null}
          </StatusText>
          {phase === 'off' ? null : (
            // Beside the button, because on a phone the text itself is further down.
            <p className="dictation-interim" lang={lang} dir="auto" aria-hidden="true">
              {interim}
            </p>
          )}
          <ErrorText>{problem ? PROBLEMS[problem][language] : null}</ErrorText>
          {/* The page says the same at the top, so after the first time only the good news is repeated. */}
          {settings.known && !local ? null : (
            <p className={settings.known ? 'hint' : 'banner'}>
              {local
                ? L(
                    'Your browser has this language on the device, so your voice does not leave it.',
                    'आपके ब्राउज़र में यह भाषा डिवाइस पर ही है, इसलिए आपकी आवाज़ बाहर नहीं जाती।',
                  )
                : L(
                    'Your browser does the listening, and may send the sound to the company that makes it. BitKit gets only the words.',
                    'सुनने का काम आपका ब्राउज़र करता है, और वह आवाज़ अपनी कंपनी को भेज सकता है। BitKit को सिर्फ़ शब्द मिलते हैं।',
                  )}
            </p>
          )}
        </section>

        <section className="panel">
          <label className="field">
            <span>{L('Your words', 'आपके शब्द')}</span>
            <textarea
              ref={box}
              className="text-input dictation-text"
              rows={12}
              lang={lang}
              dir="auto"
              value={text}
              placeholder={L(
                'What you say appears here. You can also type and correct.',
                'आप जो बोलेंगे वह यहाँ दिखेगा। आप खुद भी लिख और सुधार सकते हैं।',
              )}
              onChange={(event) => setText(event.target.value)}
            />
          </label>
          <p className="hint">
            {spaced
              ? `${showNumber(count)} ${count === 1 ? L('word', 'शब्द') : L('words', 'शब्द')}`
              : L(`${showNumber(count)} letters`, `${showNumber(count)} अक्षर`)}
          </p>
          <div className="row dictation-actions">
            <button type="button" className="btn btn-primary" disabled={!text.trim()} onClick={() => void copy(text)}>
              <Copy size={16} aria-hidden="true" />
              {copied ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={!text.trim()}
              onClick={() =>
                void downloadNamed(new Blob([text], { type: 'text/plain;charset=utf-8' }), 'dictation.txt')
              }
            >
              <Download size={16} aria-hidden="true" />
              {L('Download text', 'टेक्स्ट डाउनलोड करें')}
            </button>
            <button type="button" className="btn" disabled={!text} onClick={() => takeOut(text, setText, '')}>
              <Eraser size={16} aria-hidden="true" />
              {L('Clear', 'साफ़ करें')}
            </button>
          </div>
          {text.trim() ? <SendTo from="dictation" text={text} /> : null}
        </section>
      </div>
    </ToolLayout>
  )
}
