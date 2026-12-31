import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { Mic, Pause, Play, Square } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { BITRATES, FORMAT_ORDER, type ExportSettings } from '../../lib/audioExport'
import { hasEngineConsent, grantEngineConsent } from '../../lib/cdnConsent'
import { getPref, updatePref } from '../../lib/db'
import { useDraft } from '../../lib/drafts'
import { handoffText } from '../../lib/handoff'
import { useI18n } from '../../lib/i18n'
import { isNaturalVoice, languageForVoice, NATURAL_VOICES } from '../../lib/naturalSpeech/voices'
import type { VoiceStep } from '../../lib/naturalSpeech/engine'
import { showNumber } from '../../lib/numberStyle'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { findPlace, keepPlace, PLACES_KEY, type Book, type BookPart, type ReadingPlace } from '../../lib/readAloudFile'
import { needsYes, pickVoice, readsScript, writtenIn } from '../../lib/speech'
import { giveVoiceYes, hasVoiceYes, takeVoiceYes } from '../../lib/voiceConsent'
import { useHandoff } from '../../lib/useHandoff'
import { useWakeLock } from '../../lib/wakeLock'
import { BookPanel } from './BookPanel'
import { OpenFile } from './OpenFile'
import { SaveSpeech } from './SaveSpeech'
import { useReader, type ReaderProblem, type ReaderVoice } from './useReader'
import { voiceProblem, voiceStep } from './voiceMessages'
import { VoicePanel } from './VoicePanel'
import './speech.css'

const DEFAULTS = {
  voice: '',
  lang: '',
  rate: 1,
  pitch: 1,
  volume: 1,
  engine: 'natural' as 'natural' | 'device',
  /** Empty follows the text: a Hindi voice for Hindi, or else an English one. */
  naturalVoice: '',
  format: 'mp3' as ExportSettings['format'],
  kbps: 96,
  depth: 16 as ExportSettings['depth'],
}

const RULES: SettingRules<typeof DEFAULTS> = {
  rate: { min: 0.5, max: 2 },
  pitch: { min: 0.5, max: 1.5 },
  volume: { min: 0, max: 1 },
  engine: ['natural', 'device'],
  naturalVoice: ['', ...NATURAL_VOICES.map((voice) => voice.id)],
  format: FORMAT_ORDER,
  kbps: BITRATES,
  depth: [16, 24, 32],
}

export type SpeechSettings = typeof DEFAULTS

const SAMPLE = {
  en: 'BitKit reads this aloud on your own device. Paste an article, a draft email, or notes you want to hear back, or open a book and carry on where you stopped.',
  hi: 'BitKit यह टेक्स्ट आपके अपने डिवाइस पर पढ़कर सुनाता है। कोई लेख, ईमेल या अपने नोट्स चिपकाएँ, या कोई किताब खोलें और जहाँ रुके थे वहीं से सुनें।',
}

export default function SpeechTool() {
  const [params] = useSearchParams()
  // Dictation used to be a tab here, and links to it are still around.
  if (params.get('mode') === 'listen') return <Navigate to="/dictation" replace />
  return <ReadAloud />
}

function ReadAloud() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const hasDeviceVoices = typeof window !== 'undefined' && 'speechSynthesis' in window
  const { settings, update } = useToolSettings('speech', DEFAULTS, RULES)
  const [typed, setTyped] = useState<string | null>(null)
  const [book, setBook] = useState<Book | null>(null)
  const [part, setPart] = useState(0)
  /** Letters into the text where Play picks up. */
  const [from, setFrom] = useState(0)
  /** This place was kept from another visit. */
  const [returned, setReturned] = useState(false)
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([])
  const [allowed, setAllowed] = useState(() => hasEngineConsent('natural-voice'))
  /** An online voice waits for an answer before it may have the text. */
  const [asking, setAsking] = useState(false)
  /** Where the reading begins if the answer is yes. */
  const askedAt = useRef(0)
  const [, setAnswers] = useState(0)
  const [step, setStep] = useState<VoiceStep | null>(null)
  const [problem, setProblem] = useState<ReaderProblem | null>(null)
  const area = useRef<HTMLTextAreaElement | null>(null)

  const text = book ? book.parts[part].text : (typed ?? SAMPLE[language])
  const script = useMemo(() => writtenIn(text), [text])
  const naturalId = settings.naturalVoice || (script === 'hi' ? 'hf_alpha' : 'af_heart')

  useEffect(() => {
    if (!hasDeviceVoices) return undefined
    const load = () => setVoices(window.speechSynthesis.getVoices())
    load()
    window.speechSynthesis.addEventListener('voiceschanged', load)
    return () => window.speechSynthesis.removeEventListener('voiceschanged', load)
  }, [hasDeviceVoices])

  const deviceVoice = useMemo(() => {
    const chosen = voices.find((voice) => voice.voiceURI === settings.voice)
    if (chosen) return chosen
    const offered = settings.lang ? voices.filter((voice) => voice.lang.split(/[-_]/)[0] === settings.lang) : voices
    // Nothing was chosen, so a voice that can read this writing comes first.
    const able = settings.lang ? offered : offered.filter((voice) => readsScript(voice.lang, script))
    return pickVoice(able.length ? able : offered)
  }, [voices, settings.voice, settings.lang, script])

  const voice: ReaderVoice | null =
    settings.engine === 'natural'
      ? { engine: 'natural', id: naturalId, rate: settings.rate, volume: settings.volume }
      : deviceVoice
        ? {
            engine: 'device',
            voice: deviceVoice,
            rate: settings.rate,
            pitch: settings.pitch,
            volume: settings.volume,
          }
        : null

  const mustAsk =
    settings.engine === 'device' && needsYes(deviceVoice, !!deviceVoice && hasVoiceYes(deviceVoice.voiceURI))

  const remember = (at: number, index = part) => {
    if (!book) return
    const place: ReadingPlace = { id: book.id, part: index, at, saved: Date.now() }
    // Losing the place is no reason to stop reading.
    updatePref<ReadingPlace[]>(PLACES_KEY, [], (list) => keepPlace(list, place)).catch(() => undefined)
  }

  /** Set while one part follows another, so that the next one starts by itself. */
  const goOn = useRef(false)
  const reader = useReader({
    onPlace: (at) => {
      setFrom(at)
      remember(at)
    },
    onDone: () => {
      const next = part + 1
      if (book && next < book.parts.length) {
        goOn.current = true
        setPart(next)
        setFrom(0)
        remember(0, next)
        return
      }
      setFrom(0)
      if (book) remember(0, 0)
    },
    onStep: setStep,
    onProblem: setProblem,
  })
  const { status, spoken } = reader
  useWakeLock(status === 'speaking' || status === 'preparing')

  const start = (at: number) => {
    if (!voice || !text.trim()) return
    setProblem(null)
    setReturned(false)
    if (voice.engine === 'natural' && !allowed) return
    if (mustAsk) {
      askedAt.current = at
      setAsking(true)
      return
    }
    setAsking(false)
    reader.play(text, at, voice)
  }

  const latest = useRef({ start, voice, mustAsk })
  latest.current = { start, voice, mustAsk }

  useEffect(() => {
    if (!goOn.current) return
    goOn.current = false
    latest.current.start(0)
  }, [part])

  // A new voice or speed takes over at the word being read. Paused, it does so at the next press.
  const sound = `${settings.engine} ${settings.engine === 'natural' ? naturalId : deviceVoice?.voiceURI} ${settings.rate} ${settings.pitch}`
  const heardWith = useRef(sound)
  useEffect(() => {
    if (heardWith.current === sound) return undefined
    heardWith.current = sound
    setProblem(null)
    setAsking(false)
    if (status === 'idle') return undefined
    const at = reader.place.current
    setFrom(at)
    reader.stop()
    if (status === 'paused' || latest.current.mustAsk) return undefined
    const timer = window.setTimeout(() => latest.current.start(at), 350)
    return () => window.clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sound])

  const press = () => {
    if (!voice) return
    if (status === 'speaking') {
      reader.pause(voice)
      setFrom(reader.place.current)
      return
    }
    if (status === 'paused' && reader.resume()) return
    start(status === 'paused' ? reader.place.current : from)
  }

  const reset = () => {
    reader.stop()
    setFrom(0)
    setReturned(false)
    setProblem(null)
  }

  useDraft('speech', typed ?? '', (kept) => {
    reset()
    setBook(null)
    setTyped(kept)
  })

  const edit = (value: string) => {
    if (status !== 'idle') reader.stop()
    setFrom(0)
    setReturned(false)
    setProblem(null)
    if (!book) return setTyped(value)
    // Changes last until the file is closed. The file itself is never written to.
    const parts = book.parts.map((item, i): BookPart => (i === part ? { ...item, text: value } : item))
    setBook({ ...book, parts })
  }

  const openBook = async (next: Book) => {
    reset()
    const places = await getPref<ReadingPlace[]>(PLACES_KEY, []).catch(() => [])
    const place = findPlace(Array.isArray(places) ? places : [], next)
    setBook(next)
    setPart(place?.part ?? 0)
    setFrom(place?.at ?? 0)
    setReturned(!!place)
  }

  const goToPart = (index: number) => {
    const reading = status === 'speaking' || status === 'preparing'
    reset()
    setPart(index)
    remember(0, index)
    if (reading) goOn.current = true
  }

  const [arrived, setArrived] = useState<File | null>(null)
  useHandoff((payload) => {
    if (payload.files?.[0]) setArrived(payload.files[0])
    else {
      void handoffText(payload).then((value) => {
        if (!value) return
        reset()
        setBook(null)
        setTyped(value)
      })
    }
  })

  const words = text.trim() ? text.trim().split(/\s+/).length : 0
  // Chinese, Japanese and Thai have no spaces to count words by, at about 5 letters a second.
  const spaced = script !== 'zh' && script !== 'ja' && script !== 'th'
  const minutes = (spaced ? words / 170 : text.length / 300) / settings.rate
  const length =
    minutes < 1
      ? L(`${Math.max(1, Math.round(minutes * 60))} seconds`, `${Math.max(1, Math.round(minutes * 60))} सेकंड`)
      : L(`${showNumber(Math.round(minutes))} min`, `${showNumber(Math.round(minutes))} मिनट`)

  const readsThis =
    settings.engine === 'natural'
      ? readsScript(languageForVoice(naturalId), script)
      : !deviceVoice || readsScript(deviceVoice.lang, script)

  return (
    <ToolLayout
      title="Text to speech"
      lede="Hear a text, a PDF, a Word document or an EPUB book read aloud, or save it as an MP3. Follow along word by word."
    >
      <div className="split">
        <section className="panel">
          <OpenFile onBook={(next) => void openBook(next)} arrived={arrived} compact={!!book} />
          {book ? (
            <BookPanel
              book={book}
              part={part}
              onPart={goToPart}
              onClose={() => {
                reset()
                setBook(null)
                setPart(0)
              }}
            />
          ) : null}
          <label className="field speech-text">
            <span>{book ? L('Text of this part', 'इस हिस्से का टेक्स्ट') : L('Text', 'टेक्स्ट')}</span>
            <textarea
              ref={area}
              className="text-input speech-input"
              rows={12}
              dir="auto"
              value={text}
              onChange={(event) => edit(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
                  event.preventDefault()
                  press()
                }
              }}
            />
          </label>
          <p className="hint">
            {spaced
              ? L(`${showNumber(words)} words`, `${showNumber(words)} शब्द`)
              : L(`${showNumber(text.length)} letters`, `${showNumber(text.length)} अक्षर`)}{' '}
            · {L(`about ${length} at this speed.`, `इस गति पर लगभग ${length}।`)}{' '}
            <span className="for-keys">{L('Ctrl + Enter to play.', 'चलाने के लिए Ctrl + Enter।')}</span>
          </p>
          {status !== 'idle' && spoken ? (
            <div className="speech-follow" aria-hidden="true" dir="auto">
              {text.slice(Math.max(0, spoken.start - 160), spoken.start)}
              <mark>{text.slice(spoken.start, spoken.end)}</mark>
              {text.slice(spoken.end, spoken.end + 200)}
            </div>
          ) : null}
        </section>

        <aside className="panel">
          <div className="speech-controls">
            <button
              type="button"
              className="btn btn-primary btn-lg"
              disabled={!text.trim() || status === 'preparing' || !voice || (settings.engine === 'natural' && !allowed)}
              onClick={press}
            >
              {status === 'speaking' ? <Pause size={18} aria-hidden="true" /> : <Play size={18} aria-hidden="true" />}
              {status === 'preparing'
                ? L('Preparing…', 'तैयार हो रहा है…')
                : status === 'speaking'
                  ? L('Pause', 'रोकें')
                  : status === 'paused' || from > 0
                    ? L('Carry on', 'आगे सुनें')
                    : L('Read aloud', 'पढ़कर सुनाएँ')}
            </button>
            <button
              type="button"
              className="btn btn-lg"
              disabled={status === 'idle'}
              onClick={() => {
                setFrom(reader.place.current)
                reader.stop()
              }}
            >
              <Square size={16} aria-hidden="true" />
              {L('Stop', 'बंद करें')}
            </button>
          </div>
          {status === 'idle' || status === 'paused' ? (
            <div className="row speech-from">
              {from > 0 ? (
                <button type="button" className="btn" disabled={!voice} onClick={() => start(0)}>
                  {L('From the start', 'शुरू से')}
                </button>
              ) : null}
              <button
                type="button"
                className="btn"
                disabled={!text.trim() || !voice || (settings.engine === 'natural' && !allowed)}
                onClick={() => {
                  // Back to the start of the word that the cursor is in.
                  const cursor = area.current?.selectionStart ?? 0
                  const at = cursor - (text.slice(0, cursor).match(/\S*$/)?.[0].length ?? 0)
                  // After the last word there is nothing left to read, so it begins again.
                  start(text.slice(at).trim() ? at : 0)
                }}
              >
                {L('From the cursor', 'कर्सर की जगह से')}
              </button>
            </div>
          ) : null}
          <StatusText tone="quiet">
            {step
              ? voiceStep(step, language)
              : returned && status === 'idle'
                ? L('Found the place where you stopped last time.', 'पिछली बार जहाँ रुके थे, वह जगह मिल गई।')
                : null}
          </StatusText>
          <ErrorText>
            {!problem
              ? null
              : problem.kind === 'natural'
                ? voiceProblem(problem.error, language)
                : problem.kind === 'silent'
                  ? L(
                      'This voice cannot read this text. Pick a voice for its language.',
                      'यह आवाज़ यह टेक्स्ट नहीं पढ़ सकती। इसकी भाषा की आवाज़ चुनें।',
                    )
                  : L(
                      'The browser could not speak with this voice. Pick another one.',
                      'ब्राउज़र इस आवाज़ में नहीं बोल सका। दूसरी आवाज़ चुनें।',
                    )}
          </ErrorText>

          {asking && deviceVoice ? (
            <div className="banner speech-ask" role="alertdialog" aria-labelledby="speech-ask">
              <p id="speech-ask">
                {L(
                  `“${deviceVoice.name}” works online. If you say yes, the text goes to the company that makes this voice, usually the maker of your browser.`,
                  `“${deviceVoice.name}” ऑनलाइन चलती है। हाँ कहने पर टेक्स्ट इस आवाज़ को बनाने वाली कंपनी को जाएगा, जो आम तौर पर आपके ब्राउज़र की कंपनी है।`,
                )}
              </p>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    giveVoiceYes(deviceVoice.voiceURI)
                    setAnswers((count) => count + 1)
                    setAsking(false)
                    // The answer is in, so this goes straight to the voice.
                    if (voice) reader.play(text, askedAt.current, voice)
                  }}
                >
                  {L('Yes, send the text', 'हाँ, टेक्स्ट भेजें')}
                </button>
                <button type="button" className="btn" onClick={() => setAsking(false)}>
                  {L('No', 'नहीं')}
                </button>
              </div>
            </div>
          ) : null}

          <VoicePanel
            settings={settings}
            update={update}
            voices={voices}
            hasDeviceVoices={hasDeviceVoices}
            deviceVoice={deviceVoice}
            naturalId={isNaturalVoice(naturalId) ? naturalId : 'af_heart'}
            script={script}
            readsThis={readsThis || !text.trim()}
            allowed={allowed}
            onAllow={() => {
              grantEngineConsent('natural-voice')
              setAllowed(true)
            }}
            agreedOnline={!!deviceVoice && !deviceVoice.localService && !mustAsk}
            onTakeBack={() => {
              if (!deviceVoice) return
              reader.stop()
              takeVoiceYes(deviceVoice.voiceURI)
              setAnswers((count) => count + 1)
            }}
            onVolume={reader.setVolume}
          />
          <SaveSpeech
            settings={settings}
            update={update}
            voice={naturalId}
            allowed={allowed}
            text={text}
            book={book}
            part={part}
          />
        </aside>
      </div>
      <p className="hint speech-link">
        <Mic size={16} aria-hidden="true" />{' '}
        <Link to="/dictation">{L('Speak and get text: Dictation', 'बोलें और टेक्स्ट पाएँ: बोलकर लिखें')}</Link>
      </p>
    </ToolLayout>
  )
}
