import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { AUDIO_ACCEPT, looksLikeMedia } from '../../lib/audioDecode'
import { audioFacts, readSound, type AudioFacts } from '../../lib/audioStream'
import { fitCues, formatSrt, parseClock, showClock } from '../../lib/captions'
import { grantEngineConsent, hasEngineConsent } from '../../lib/cdnConsent'
import { useDraft } from '../../lib/drafts'
import { formatBytes } from '../../lib/format'
import { setHandoff } from '../../lib/handoff'
import { useI18n } from '../../lib/i18n'
import { formatClock } from '../../lib/media'
import { DownloadError } from '../../lib/pinnedFile'
import {
  closeTranscriber,
  modelBytes,
  modelIsHere,
  removeModel,
  SPEECH_MODELS,
  suggestedModel,
  transcribeSound,
  type SpeechModelId,
  type TranscribeStep,
} from '../../lib/transcribe'
import { useUnsavedWork } from '../../lib/unsaved'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteMedia } from '../../lib/usePasteMedia'
import { usePlayer } from '../../lib/usePlayer'
import { useQueryMode } from '../../lib/useQueryMode'
import { WHISPER_LANGUAGES, WHISPER_RATE, type Segment } from '../../lib/whisper'
import { useRemoval } from '../../lib/useRemoval'
import { Busy } from '../audio/Busy'
import { audioProblem } from '../audio/messages'
import { CueList } from '../captions/CueList'
import { MediaPanel, type MediaFile } from '../captions/MediaPanel'
import { SavePanel } from '../captions/SavePanel'
import { useCueHistory } from '../captions/useCueHistory'
import '../captions/captions.css'
import './transcribe.css'

const MODES = ['same', 'english'] as const
/** Beyond this the 16 kHz sound alone needs over 900 MB. */
const LONGEST = 4 * 3600

type Step = { step: 'reading'; fraction: number } | TranscribeStep
type Finished = { name: string; language: string; model: SpeechModelId; stopped: boolean }

/** Whole megabytes read more easily than 39.94 MB. */
const megabytes = (bytes: number) => `${Math.round(bytes / 1048576)} MB`

const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'transcript'

export default function TranscribeTool() {
  const takeOut = useRemoval()
  const { language: ui } = useI18n()
  const L = (en: string, hi: string) => (ui === 'hi' ? hi : en)
  const navigate = useNavigate()
  const [output, setOutput] = useQueryMode(MODES, 'same')
  const [file, setFile] = useState<File | null>(null)
  const [facts, setFacts] = useState<AudioFacts | null>(null)
  const [media, setMedia] = useState<MediaFile | null>(null)
  const [language, setLanguage] = useState<string | null>(ui === 'hi' ? 'hi' : null)
  const [model, setModel] = useState<SpeechModelId>(suggestedModel(ui === 'hi' ? 'hi' : null))
  const [here, setHere] = useState<Record<SpeechModelId, boolean>>({ quick: false, better: false, best: false })
  const [asking, setAsking] = useState(false)
  const [part, setPart] = useState<{ on: boolean; from: string; to: string }>({ on: false, from: '0:00', to: '' })
  const [step, setStep] = useState<Step | null>(null)
  const [live, setLive] = useState<Segment[]>([])
  const [finished, setFinished] = useState<Finished | null>(null)
  /** The text already made, while the settings are open again. It stays until a new one is ready. */
  const [shelved, setShelved] = useState<Finished | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const history = useCueHistory()
  const { rows, reset } = history
  const player = usePlayer()
  const run = useRef<AbortController | null>(null)
  const heard = useRef<Segment[]>([])
  const began = useRef(0)

  const names = useMemo(() => {
    let show: Intl.DisplayNames | null = null
    try {
      show = new Intl.DisplayNames([ui], { type: 'language' })
    } catch {
      // Very old browsers show the short code instead.
    }
    return (code: string) => show?.of(code === 'jw' ? 'jv' : code) ?? code
  }, [ui])
  const others = useMemo(
    () =>
      WHISPER_LANGUAGES.filter((code) => code !== 'en' && code !== 'hi').sort((a, b) =>
        names(a).localeCompare(names(b), ui),
      ),
    [names, ui],
  )

  const look = useCallback(async () => {
    const found = await Promise.all(SPEECH_MODELS.map(modelIsHere))
    setHere(Object.fromEntries(SPEECH_MODELS.map((id, i) => [id, found[i]])) as Record<SpeechModelId, boolean>)
  }, [])
  useEffect(() => void look(), [look])

  useEffect(
    () => () => {
      run.current?.abort()
      run.current = null
      closeTranscriber()
    },
    [],
  )
  const mediaUrl = media?.url
  useEffect(() => () => void (mediaUrl && URL.revokeObjectURL(mediaUrl)), [mediaUrl])

  // A phone that locks its screen stops the page, and the work with it.
  const busy = step !== null
  useEffect(() => {
    if (!busy) return
    let lock: WakeLockSentinel | null = null
    let over = false
    navigator.wakeLock
      ?.request('screen')
      .then((value) => {
        if (over) void value.release()
        else lock = value
      })
      .catch(() => undefined)
    return () => {
      over = true
      void lock?.release().catch(() => undefined)
    }
  }, [busy])

  const made = finished ?? shelved
  useDraft<{ name: string; language: string; cues: Segment[] } | null>(
    'transcribe',
    made && rows.length
      ? {
          name: made.name,
          language: made.language,
          cues: rows.map(({ start, end, text }) => ({ start, end, text })),
        }
      : null,
    (saved) => {
      reset(saved?.cues ?? [])
      setShelved(null)
      setFinished(saved ? { name: saved.name, language: saved.language, model: 'better', stopped: false } : null)
    },
  )
  useUnsavedWork(made && rows.length ? rows : null)

  const take = (files: File[]) => {
    const next = files.find(looksLikeMedia)
    if (!next) {
      setError(L('That is not an audio or video file.', 'यह ऑडियो या वीडियो फ़ाइल नहीं है।'))
      return
    }
    run.current?.abort()
    // The work in hand belongs to the old file, so its lines are not wanted.
    run.current = null
    setStep(null)
    setError(null)
    setFile(next)
    setFacts(null)
    setFinished(null)
    setShelved(null)
    setLive([])
    setSelected(null)
    setAsking(false)
    reset([])
    const video = next.type.startsWith('video/') || /\.(mp4|mov|mkv|webm|m4v)$/i.test(next.name)
    setMedia({ name: next.name, url: URL.createObjectURL(next), kind: video ? 'video' : 'audio' })
    audioFacts(next)
      .then(setFacts)
      .catch((problem) => setError(audioProblem(problem, L)))
  }
  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files)
  })
  usePasteMedia(take)

  const from = part.on ? parseClock(part.from) : 0
  const to = part.on && part.to.trim() ? parseClock(part.to) : (facts?.duration ?? null)
  const badPart =
    part.on &&
    (from === null ||
      (part.to.trim() !== '' && parseClock(part.to) === null) ||
      (to !== null && from !== null && to <= from))
  const length = to !== null && from !== null ? to - from : 0
  const tooLong = length > LONGEST

  const finish = (segments: Segment[], code: string, id: SpeechModelId, stopped: boolean) => {
    const offset = from ?? 0
    // Whisper's own pieces can be long; subtitles need two short rows.
    const cues = fitCues(segments.map((s) => ({ start: s.start + offset, end: s.end + offset, text: s.text.trim() })))
    reset(cues)
    setLive([])
    setShelved(null)
    setSelected(null)
    setFinished({ name: baseName(file?.name ?? ''), language: code, model: id, stopped })
  }

  const write = async (id: SpeechModelId = model) => {
    if (!file) return
    setModel(id)
    if (!here[id] && !hasEngineConsent(`transcribe-${id}`)) {
      setAsking(true)
      return
    }
    setAsking(false)
    setError(null)
    setLive([])
    heard.current = []
    player.pause()
    const controller = new AbortController()
    run.current = controller
    let code = language ?? ''
    try {
      setStep({ step: 'reading', fraction: 0 })
      const sound = await readSound(
        file,
        { sampleRate: WHISPER_RATE, channels: 1, start: from ?? 0, ...(part.on && to !== null ? { end: to } : {}) },
        (fraction) => setStep({ step: 'reading', fraction }),
        controller.signal,
      )
      // A copy of exactly these samples, since the array is handed over to the worker.
      const samples = sound.channels[0].slice()
      const result = await transcribeSound(
        samples,
        id,
        { language, translate: output === 'english' },
        (next) => {
          if (controller.signal.aborted) return
          if (next.step === 'writing') {
            if (!heard.current.length && !next.done) began.current = performance.now()
            heard.current = next.segments
            code = next.language
            setLive(next.segments)
          }
          setStep(next)
        },
        controller.signal,
      )
      finish(result.segments, result.language, id, false)
    } catch (problem) {
      if (controller.signal.aborted) {
        // Closing the page also stops the work, and then there is nothing to show it on.
        if (heard.current.length && run.current === controller) finish(heard.current, code, id, true)
      } else if (problem instanceof DownloadError) {
        setError(
          L(
            `The model could not be downloaded. Check your connection and try again. (${problem.message})`,
            `मॉडल डाउनलोड नहीं हो सका। इंटरनेट देखकर फिर कोशिश करें। (${problem.message})`,
          ),
        )
      } else setError(audioProblem(problem, L))
    } finally {
      if (run.current === controller) {
        run.current = null
        setStep(null)
      }
      void look()
    }
  }

  const about: Record<SpeechModelId, { name: string; text: string }> = {
    quick: {
      name: L('Quick', 'जल्दी वाला'),
      text: L('Clear English. Makes more mistakes.', 'साफ़ अंग्रेज़ी के लिए। गलतियाँ ज़्यादा।'),
    },
    better: { name: L('Better', 'बेहतर'), text: L('Good for English.', 'अंग्रेज़ी के लिए अच्छा।') },
    best: {
      name: L('Best', 'सबसे अच्छा'),
      text: L(
        'For Hindi and other languages. Slow, and needs about 1 GB of free memory: an older phone may not manage it.',
        'हिंदी और दूसरी भाषाओं के लिए। धीमा है और लगभग 1 GB खाली मेमरी चाहिए: पुराना फ़ोन शायद न सँभाल पाए।',
      ),
    },
  }

  const describe = (now: Step): { label: string; fraction?: number } => {
    if (now.step === 'reading') return { label: L('Reading the sound', 'आवाज़ पढ़ रहे हैं'), fraction: now.fraction }
    if (now.step === 'download') {
      return {
        label: L(
          `Getting the model: ${megabytes(now.loaded)} of ${megabytes(now.total)}`,
          `मॉडल आ रहा है: ${megabytes(now.total)} में से ${megabytes(now.loaded)}`,
        ),
        fraction: now.loaded / now.total,
      }
    }
    if (now.step === 'engine') return { label: L('Starting the engine', 'इंजन शुरू हो रहा है') }
    const fraction = length ? now.done / length : undefined
    const spent = (performance.now() - began.current) / 1000
    const left = fraction && fraction > 0.02 && spent > 5 ? (spent / fraction) * (1 - fraction) : null
    const wait =
      left === null
        ? ''
        : left < 90
          ? L(', about a minute left', ', लगभग एक मिनट बाकी')
          : L(`, about ${Math.round(left / 60)} minutes left`, `, लगभग ${Math.round(left / 60)} मिनट बाकी`)
    return { label: L('Writing it down', 'लिख रहे हैं') + wait, fraction }
  }

  const openSettings = () => {
    setShelved(finished)
    setFinished(null)
  }

  const openInCaptions = () => {
    const srt = new File([formatSrt(rows)], `${finished?.name || 'transcript'}.srt`, { type: 'application/x-subrip' })
    setHandoff({ files: file ? [srt, file] : [srt], from: 'transcribe' })
    navigate('/captions', { state: { handoff: Date.now() } })
  }

  const weakForThis = language !== null && language !== 'en' && model !== 'best' && output === 'same'
  const languageLine = finished?.language
    ? L(`Heard ${names(finished.language)}.`, `भाषा: ${names(finished.language)}।`)
    : ''

  return (
    <ToolLayout
      title="Transcribe audio & video"
      lede="Turn speech into text with times, in Hindi, English and 97 more languages."
    >
      <DropZone
        accept={AUDIO_ACCEPT}
        compact={Boolean(file)}
        sample={false}
        label={
          file
            ? L('Use another file.', 'दूसरी फ़ाइल लें।')
            : L('Drop a recording or a video.', 'रिकॉर्डिंग या वीडियो यहाँ डालें।')
        }
        hint={
          file
            ? undefined
            : L('A voice note, a lecture, a meeting or a clip.', 'वॉइस नोट, लेक्चर, मीटिंग या कोई क्लिप।')
        }
        buttonLabel={L('Choose file', 'फ़ाइल चुनें')}
        onFiles={take}
      />
      <ErrorText>{error}</ErrorText>

      {file && !finished ? (
        <section className="panel scribe-setup" aria-labelledby="scribe-file">
          <h2 id="scribe-file" className="scribe-file">
            {file.name}
            <span className="hint">
              {[facts?.duration ? formatClock(facts.duration) : null, formatBytes(file.size)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </h2>
          {step ? (
            <>
              <Busy {...describe(step)} onCancel={() => run.current?.abort()} />
              {step.step === 'writing' ? (
                <p className="hint">
                  {L(
                    'Keep this page open. If you cancel, what is written so far is kept.',
                    'यह पेज खुला रखें। बीच में रोकने पर अब तक का लिखा रहेगा।',
                  )}
                </p>
              ) : null}
              {live.length ? (
                <LiveLines lines={live} offset={from ?? 0} label={L('Written so far', 'अब तक का लिखा')} />
              ) : null}
            </>
          ) : (
            <>
              <div className="scribe-pair">
                <label className="field">
                  <span>{L('Language spoken', 'बोली गई भाषा')}</span>
                  <select
                    value={language ?? ''}
                    onChange={(e) => {
                      const next = e.target.value || null
                      setLanguage(next)
                      setModel(suggestedModel(next))
                      setAsking(false)
                    }}
                  >
                    <option value="">{L('Work it out', 'खुद पहचानें')}</option>
                    <option value="hi">{names('hi')}</option>
                    <option value="en">{names('en')}</option>
                    <optgroup label={L('More languages', 'और भाषाएँ')}>
                      {others.map((code) => (
                        <option key={code} value={code}>
                          {names(code)}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
                <Segmented
                  label={L('Write it in', 'किसमें लिखें')}
                  value={output}
                  onChange={setOutput}
                  options={[
                    { value: 'same', label: L('Same language', 'उसी भाषा में') },
                    { value: 'english', label: L('English', 'अंग्रेज़ी में') },
                  ]}
                />
              </div>

              <fieldset className="scribe-models">
                <legend>{L('Model', 'मॉडल')}</legend>
                {SPEECH_MODELS.map((id) => (
                  <label key={id} className="scribe-model" data-on={model === id}>
                    <input
                      type="radio"
                      name="scribe-model"
                      checked={model === id}
                      onChange={() => {
                        setModel(id)
                        setAsking(false)
                      }}
                    />
                    <span>
                      <strong>{about[id].name}</strong>
                      <span className="hint">{about[id].text}</span>
                      <span className="hint">
                        {here[id]
                          ? L('Already in this browser', 'इस ब्राउज़र में मौजूद')
                          : L(`${megabytes(modelBytes(id))} once`, `एक बार ${megabytes(modelBytes(id))}`)}
                      </span>
                    </span>
                  </label>
                ))}
              </fieldset>
              {weakForThis ? (
                <p className="banner warn">
                  {L(
                    `This model often gets ${names(language)} wrong. Choose Best for it.`,
                    `यह मॉडल ${names(language)} में अक्सर गलती करता है। इसके लिए “सबसे अच्छा” चुनें।`,
                  )}
                </p>
              ) : null}

              <label className="switch">
                <input type="checkbox" checked={part.on} onChange={(e) => setPart({ ...part, on: e.target.checked })} />
                {L('Only a part of it', 'सिर्फ़ एक हिस्सा')}
              </label>
              {part.on ? (
                <div className="scribe-part">
                  <label className="field">
                    <span>{L('From', 'कहाँ से')}</span>
                    <input
                      value={part.from}
                      autoComplete="off"
                      onChange={(e) => setPart({ ...part, from: e.target.value })}
                    />
                  </label>
                  <label className="field">
                    <span>{L('To', 'कहाँ तक')}</span>
                    <input
                      value={part.to}
                      autoComplete="off"
                      placeholder={facts?.duration ? showClock(facts.duration, 0) : ''}
                      onChange={(e) => setPart({ ...part, to: e.target.value })}
                    />
                  </label>
                </div>
              ) : null}
              <ErrorText>
                {badPart
                  ? L(
                      'Write times like 1:30, with the end after the start.',
                      'समय ऐसे लिखें: 1:30, और अंत शुरुआत के बाद हो।',
                    )
                  : tooLong
                    ? L(
                        'That is over four hours. Turn on “Only a part of it” and do it in pieces.',
                        'यह चार घंटे से ज़्यादा है। “सिर्फ़ एक हिस्सा” चालू करके टुकड़ों में करें।',
                      )
                    : null}
              </ErrorText>

              {asking ? (
                <div
                  className="banner scribe-ask"
                  role="group"
                  aria-label={L('Download the model?', 'मॉडल डाउनलोड करें?')}
                >
                  <p>
                    {L(
                      `This needs a one-time download of ${megabytes(modelBytes(model))} from huggingface.co: OpenAI’s Whisper speech model, plus an engine of about 15 MB from this site. They stay in this browser.`,
                      `इसके लिए huggingface.co से एक बार ${megabytes(modelBytes(model))} डाउनलोड होगा: OpenAI का Whisper मॉडल। साथ में इसी साइट से लगभग 15 MB का इंजन। दोनों इसी ब्राउज़र में रहेंगे।`,
                    )}
                  </p>
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        grantEngineConsent(`transcribe-${model}`)
                        void navigator.storage?.persist?.().catch(() => false)
                        setHere((old) => ({ ...old }))
                        void write()
                      }}
                    >
                      {L('Download and start', 'डाउनलोड करके शुरू करें')}
                    </button>
                    <button type="button" className="btn" onClick={() => setAsking(false)}>
                      {L('Not now', 'अभी नहीं')}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="row scribe-go">
                  <button
                    type="button"
                    className="btn btn-primary btn-lg"
                    disabled={badPart || tooLong}
                    onClick={() => void write()}
                  >
                    {L('Write it down', 'लिख दो')}
                  </button>
                  {shelved && rows.length ? (
                    <button
                      type="button"
                      className="btn btn-lg"
                      onClick={() => {
                        setFinished(shelved)
                        setShelved(null)
                      }}
                    >
                      {L('Back to the text', 'लिखे हुए पर लौटें')}
                    </button>
                  ) : null}
                </div>
              )}
            </>
          )}
        </section>
      ) : null}

      {finished ? (
        <>
          <p className="banner cap-notice" role="status">
            {rows.length
              ? finished.stopped
                ? L('Stopped. Here is what was written so far.', 'रोक दिया। अब तक का लिखा यह है।')
                : L(
                    `Done. ${languageLine} Names and numbers are worth checking: tap a line to hear it and fix it.`,
                    `हो गया। ${languageLine} नाम और अंक एक बार जाँच लें: लाइन पर टैप करके सुनें और ठीक करें।`,
                  )
              : L('No speech was found in this recording.', 'इस रिकॉर्डिंग में कोई बोली नहीं मिली।')}
          </p>
          {file && output === 'same' && finished.model !== 'best' && !['', 'en'].includes(finished.language) ? (
            <div className="banner warn scribe-ask">
              <p>
                {L(
                  `The Best model writes ${names(finished.language)} much more accurately.`,
                  `“सबसे अच्छा” मॉडल ${names(finished.language)} कहीं ज़्यादा सही लिखता है।`,
                )}
              </p>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setLanguage(finished.language)
                  openSettings()
                  void write('best')
                }}
              >
                {L('Do it again with Best', '“सबसे अच्छा” से दोबारा करें')}
              </button>
            </div>
          ) : null}
          <div className="cap-work">
            {media && file ? (
              <MediaPanel
                media={media}
                cues={rows}
                player={player}
                onFile={take}
                onRemove={() =>
                  media &&
                  takeOut(media, setMedia, null, {
                    name: media.name,
                    restore: () => file && setMedia({ ...media, url: URL.createObjectURL(file) }),
                  })
                }
                L={L}
              />
            ) : null}
            <div className="cap-main">
              {rows.length ? (
                <CueList history={history} player={player} selected={selected} onSelect={setSelected} L={L} />
              ) : null}
              <div className="row">
                {rows.length ? (
                  <>
                    <button type="button" className="btn" disabled={!history.canUndo} onClick={history.undo}>
                      {L('Undo', 'पीछे लें')}
                    </button>
                    <button type="button" className="btn" onClick={openInCaptions}>
                      {L('Open in Subtitle editor', 'सबटाइटल एडिटर में खोलें')}
                    </button>
                  </>
                ) : null}
                {file ? (
                  <button type="button" className="btn" onClick={openSettings}>
                    {L('Change settings', 'सेटिंग बदलें')}
                  </button>
                ) : null}
              </div>
            </div>
            {rows.length ? (
              <div className="cap-side">
                <SavePanel from="transcribe" cues={rows} title={finished.name} L={L} />
              </div>
            ) : null}
          </div>
        </>
      ) : null}

      {!busy && SPEECH_MODELS.some((id) => here[id]) ? (
        <details className="scribe-kept">
          <summary>{L('Models kept in this browser', 'इस ब्राउज़र में रखे मॉडल')}</summary>
          <ul>
            {SPEECH_MODELS.filter((id) => here[id]).map((id) => (
              <li key={id}>
                <span>
                  {about[id].name}, {megabytes(modelBytes(id))}
                </span>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    closeTranscriber()
                    void removeModel(id).then(look)
                  }}
                >
                  {L('Remove', 'हटाएँ')}
                  <span className="visually-hidden"> {about[id].name}</span>
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </ToolLayout>
  )
}

/** The last lines, growing while the engine writes. */
function LiveLines({ lines, offset, label }: { lines: Segment[]; offset: number; label: string }) {
  const box = useRef<HTMLOListElement>(null)
  useEffect(() => {
    const list = box.current
    if (list) list.scrollTop = list.scrollHeight
  }, [lines])
  const first = Math.max(0, lines.length - 40)
  return (
    <ol className="scribe-live" ref={box} aria-label={label} tabIndex={0}>
      {lines.slice(first).map((line, i) => (
        <li key={first + i}>
          <span className="cap-time">{showClock(line.start + offset, 0)}</span> {line.text}
        </li>
      ))}
    </ol>
  )
}
