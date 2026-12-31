import { useEffect, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { CaptureError, openCapture, type Capture } from '../../lib/capture'
import { saveAs } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { extensionFor, formatClock, pickMimeType } from '../../lib/media'
import { useQueryMode } from '../../lib/useQueryMode'
import { useUnsavedWork } from '../../lib/unsaved'
import './record.css'

type Source = 'screen' | 'camera' | 'audio'
const SOURCES: Source[] = ['screen', 'camera', 'audio']

type Facing = 'user' | 'environment'

/** `asking` lasts while the browser waits for the visitor to allow or refuse something. */
type Phase = 'idle' | 'asking' | 'recording'

type Output = { blob: Blob; name: string; url: string; kind: 'audio' | 'video' }

type Failure = { en: string; hi: string; offerNoMic?: boolean }

const QUALITY = [
  { value: 4_000_000, en: 'High', hi: 'ऊँची' },
  { value: 2_000_000, en: 'Balanced', hi: 'संतुलित' },
  { value: 900_000, en: 'Small file', hi: 'छोटी फ़ाइल' },
]

// Phones and most tablets have no screen-capture API; only offer what the browser can do.
const canShareScreen = typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function'
const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches

const NOTHING_CAPTURED: Failure = {
  en: 'Nothing was captured, so there is no recording to save. Please try again.',
  hi: 'कुछ भी रिकॉर्ड नहीं हुआ, इसलिए सहेजने के लिए कुछ नहीं है। कृपया फिर से कोशिश करें।',
}

/** Says what went wrong, that everything is off again, and what to do next. */
function explain(err: unknown, source: Source): Failure {
  if (!(err instanceof CaptureError)) {
    return {
      en: 'The recording could not start, and everything has been switched off again. Please try again.',
      hi: 'रिकॉर्डिंग शुरू नहीं हो सकी और सब कुछ फिर से बंद कर दिया गया है। कृपया फिर से कोशिश करें।',
    }
  }
  if (err.device === 'screen') {
    // Chrome's wording when macOS itself blocks it: asking again would never help.
    if (err.problem === 'refused' && /by system/i.test(err.message)) {
      return {
        en: 'Your computer does not let this browser record the screen. Allow it under screen recording in your computer’s privacy settings, then try again.',
        hi: 'आपका कंप्यूटर इस ब्राउज़र को स्क्रीन रिकॉर्ड नहीं करने दे रहा। कंप्यूटर की प्राइवेसी सेटिंग में स्क्रीन रिकॉर्डिंग की अनुमति दें और फिर से कोशिश करें।',
      }
    }
    return err.problem === 'ended'
      ? {
          en: 'The screen share ended before recording began, so nothing was recorded.',
          hi: 'रिकॉर्डिंग शुरू होने से पहले ही स्क्रीन शेयर बंद हो गया, इसलिए कुछ रिकॉर्ड नहीं हुआ।',
        }
      : {
          en: 'The screen was not shared, so nothing was recorded. Press Start recording and choose what to share.',
          hi: 'स्क्रीन शेयर नहीं हुई, इसलिए कुछ रिकॉर्ड नहीं हुआ। “रिकॉर्डिंग शुरू करें” दबाएँ और चुनें कि क्या शेयर करना है।',
        }
  }

  const camera = err.device === 'camera'
  const name = camera ? { en: 'camera', hi: 'कैमरा' } : { en: 'microphone', hi: 'माइक्रोफ़ोन' }
  const why = {
    refused: { en: `The ${name.en} was not allowed`, hi: `${name.hi} की अनुमति नहीं मिली` },
    missing: { en: `No ${name.en} was found`, hi: `कोई ${name.hi} नहीं मिला` },
    busy: {
      en: `The ${name.en} could not be used, perhaps because another app is using it`,
      hi: `${name.hi} इस्तेमाल नहीं हो सका, शायद कोई दूसरा ऐप उसे इस्तेमाल कर रहा है`,
    },
    ended: {
      en: `The ${name.en} switched off before recording began`,
      hi: `रिकॉर्डिंग से पहले ही ${name.hi} बंद हो गया`,
    },
    failed: { en: `The ${name.en} could not be started`, hi: `${name.hi} चालू नहीं हो सका` },
  }[err.problem]
  const off =
    camera || source === 'audio'
      ? { en: 'so nothing was recorded.', hi: 'इसलिए कुछ रिकॉर्ड नहीं हुआ।' }
      : source === 'screen'
        ? {
            en: 'so nothing was recorded and your screen is no longer shared.',
            hi: 'इसलिए कुछ रिकॉर्ड नहीं हुआ और आपकी स्क्रीन अब शेयर नहीं हो रही है।',
          }
        : {
            en: 'so nothing was recorded and the camera is off again.',
            hi: 'इसलिए कुछ रिकॉर्ड नहीं हुआ और कैमरा फिर से बंद है।',
          }
  const next =
    err.problem === 'refused'
      ? {
          en: ` You can allow the ${name.en} for this site in your browser’s settings.`,
          hi: ` आप ब्राउज़र की सेटिंग में इस साइट के लिए ${name.hi} की अनुमति दे सकते हैं।`,
        }
      : { en: '', hi: '' }
  return {
    en: `${why.en}, ${off.en}${next.en}`,
    hi: `${why.hi}, ${off.hi}${next.hi}`,
    offerNoMic: !camera && source !== 'audio',
  }
}

export default function RecordTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [source, setSource] = useQueryMode<Source>(
    canShareScreen ? SOURCES : SOURCES.filter((entry) => entry !== 'screen'),
    canShareScreen ? 'screen' : 'camera',
  )
  const [facing, setFacing] = useState<Facing>('user')
  const [withMic, setWithMic] = useState(true)
  const [bitrate, setBitrate] = useState(2_000_000)
  const [phase, setPhase] = useState<Phase>('idle')
  const [elapsed, setElapsed] = useState(0)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [output, setOutput] = useState<Output | null>(null)
  useUnsavedWork(phase === 'recording' ? phase : output)

  const previewRef = useRef<HTMLVideoElement>(null)
  const recorderRef = useRef<MediaRecorder | null>(null)
  /** The attempt in progress, from the first question until the recording stops. */
  const runRef = useRef<AbortController | null>(null)
  const timerRef = useRef<number | undefined>(undefined)

  const recording = phase === 'recording'
  const idle = phase === 'idle'

  const supported =
    typeof navigator !== 'undefined' && typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices)

  useEffect(
    () => () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') recorderRef.current.stop()
      runRef.current?.abort()
      runRef.current = null
      window.clearInterval(timerRef.current)
    },
    [],
  )

  useEffect(
    () => () => {
      if (output) URL.revokeObjectURL(output.url)
    },
    [output],
  )

  const start = async (microphone = withMic) => {
    // A second press while the browser is still asking would open a second share.
    if (runRef.current) return
    const run = new AbortController()
    runRef.current = run
    setFailure(null)
    setPhase('asking')
    let capture: Capture | null = null

    const settle = () => {
      capture?.stop()
      window.clearInterval(timerRef.current)
      if (previewRef.current) previewRef.current.srcObject = null
      runRef.current = null
      setPhase('idle')
    }

    try {
      capture = await openCapture(
        {
          picture: source === 'audio' ? 'none' : source,
          microphone: microphone || source === 'audio',
          camera: isTouch ? { facingMode: facing } : undefined,
        },
        run.signal,
      )
      const { tracks } = capture
      const combined = new MediaStream(tracks)
      const kind = source === 'audio' ? 'audio' : 'video'
      const mime = pickMimeType(kind)
      const recorder = new MediaRecorder(combined, {
        ...(mime ? { mimeType: mime } : {}),
        ...(kind === 'video' ? { videoBitsPerSecond: bitrate } : { audioBitsPerSecond: 128_000 }),
      })
      const chunks: BlobPart[] = []
      recorder.ondataavailable = (event) => {
        if (event.data.size) chunks.push(event.data)
      }
      recorder.onstop = () => {
        if (run.signal.aborted) return
        settle()
        const type = recorder.mimeType || mime || 'video/webm'
        const blob = new Blob(chunks, { type })
        if (!blob.size) {
          setFailure(NOTHING_CAPTURED)
          return
        }
        setOutput({
          blob,
          name: `${source}-recording.${extensionFor(type)}`,
          url: URL.createObjectURL(blob),
          kind,
        })
      }

      // Ending the share from the browser's own bar must stop us too.
      for (const track of tracks) {
        track.addEventListener('ended', () => {
          if (recorder.state === 'recording') recorder.stop()
        })
      }

      recorder.start(1000)
      recorderRef.current = recorder
      // Kept until now, so a refused permission does not cost anyone their last recording.
      setOutput(null)
      setPhase('recording')
      setElapsed(0)
      const startedAt = Date.now()
      timerRef.current = window.setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 250)

      if (previewRef.current && kind === 'video') {
        previewRef.current.srcObject = combined
        previewRef.current.muted = true
        void previewRef.current.play().catch(() => undefined)
      }
    } catch (err) {
      // Cancelled or left the page: `cancel` has reset the screen, and a new attempt may be running.
      if (run.signal.aborted) return
      settle()
      setFailure(explain(err, source))
    }
  }

  const cancel = () => {
    runRef.current?.abort()
    runRef.current = null
    setPhase('idle')
  }

  const stop = () => {
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop()
  }

  const sources: { value: Source; label: string }[] = [
    ...(canShareScreen ? [{ value: 'screen' as const, label: L('Screen', 'स्क्रीन') }] : []),
    { value: 'camera', label: L('Camera', 'कैमरा') },
    { value: 'audio', label: L('Microphone', 'माइक्रोफ़ोन') },
  ]

  return (
    <ToolLayout title="Screen & camera recorder" lede="Record your screen, camera, or microphone and save the file.">
      {!supported ? (
        <ErrorText>
          {L(
            'This browser cannot record. Open this page in an up-to-date Chrome, Edge, Firefox or Safari.',
            'यह ब्राउज़र रिकॉर्ड नहीं कर सकता। यह पेज नए Chrome, Edge, Firefox या Safari में खोलें।',
          )}
        </ErrorText>
      ) : (
        <>
          <div className="record-options">
            <Segmented
              label={L('Source', 'क्या रिकॉर्ड करें')}
              value={source}
              options={sources}
              onChange={(next) => {
                if (!idle) return
                setSource(next)
                setFailure(null)
              }}
            />
            {source === 'camera' && isTouch ? (
              <Segmented
                label={L('Lens', 'लेंस')}
                value={facing}
                options={[
                  { value: 'user', label: L('Front', 'सामने का') },
                  { value: 'environment', label: L('Back', 'पीछे का') },
                ]}
                onChange={(next) => {
                  if (idle) setFacing(next)
                }}
              />
            ) : null}

            {source !== 'audio' ? (
              <label className="field record-quality">
                <span>{L('Quality', 'क्वालिटी')}</span>
                <select
                  className="text-input"
                  value={bitrate}
                  disabled={!idle}
                  onChange={(e) => setBitrate(Number(e.target.value))}
                >
                  {QUALITY.map((q) => (
                    <option key={q.value} value={q.value}>
                      {L(q.en, q.hi)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
          {!canShareScreen ? (
            <p className="hint">
              {L(
                'This browser cannot capture the screen, so camera and microphone are offered instead.',
                'यह ब्राउज़र स्क्रीन रिकॉर्ड नहीं कर सकता, इसलिए यहाँ कैमरा और माइक्रोफ़ोन दिए गए हैं।',
              )}
            </p>
          ) : null}
          <label className="row record-mic">
            <input
              type="checkbox"
              checked={withMic || source === 'audio'}
              disabled={source === 'audio' || !idle}
              onChange={(e) => setWithMic(e.target.checked)}
            />
            {L('Include microphone', 'माइक्रोफ़ोन भी रिकॉर्ड करें')}
          </label>

          <div className="record-controls">
            <div className="row record-actions">
              {recording ? (
                <button type="button" className="btn btn-primary" onClick={stop}>
                  {L('Stop', 'रोकें')} · {formatClock(elapsed)}
                </button>
              ) : (
                <button type="button" className="btn btn-primary" disabled={!idle} onClick={() => void start()}>
                  {idle
                    ? L('Start recording', 'रिकॉर्डिंग शुरू करें')
                    : L('Waiting for permission…', 'अनुमति का इंतज़ार…')}
                </button>
              )}
              {phase === 'asking' ? (
                <button type="button" className="btn" onClick={cancel}>
                  {L('Cancel', 'रद्द करें')}
                </button>
              ) : null}
              {output && idle ? (
                <button type="button" className="btn" onClick={() => void saveAs(output.blob, output.name)}>
                  {L('Save', 'सहेजें')} {formatBytes(output.blob.size)}
                </button>
              ) : null}
            </div>

            <div role="status">
              {phase === 'asking' ? (
                <p className="hint">
                  {L(
                    'Your browser is asking for permission. Recording starts once you allow it.',
                    'आपका ब्राउज़र अनुमति माँग रहा है। अनुमति देते ही रिकॉर्डिंग शुरू हो जाएगी।',
                  )}
                </p>
              ) : recording ? (
                <p className="hint">
                  {source === 'screen'
                    ? L(
                        'Recording… stop from here or from the browser’s sharing bar.',
                        'रिकॉर्डिंग चल रही है… यहाँ से या ब्राउज़र की शेयरिंग पट्टी से रोकें।',
                      )
                    : L('Recording…', 'रिकॉर्डिंग चल रही है…')}
                </p>
              ) : null}
            </div>
            {failure ? (
              <div role="alert">
                <ErrorText>{L(failure.en, failure.hi)}</ErrorText>
              </div>
            ) : null}
            {failure?.offerNoMic ? (
              <div className="row">
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setWithMic(false)
                    void start(false)
                  }}
                >
                  {L('Record without the microphone', 'माइक्रोफ़ोन के बिना रिकॉर्ड करें')}
                </button>
              </div>
            ) : null}
          </div>

          <video
            ref={previewRef}
            className="media-preview"
            style={{ display: recording && source !== 'audio' ? 'block' : 'none' }}
            aria-label={L('What is being recorded', 'जो रिकॉर्ड हो रहा है')}
            playsInline
            muted
          />

          {output && !recording ? (
            <div className="record-result">
              <p className="field-label">{L('Result', 'नतीजा')}</p>
              {output.kind === 'audio' ? (
                <audio
                  className="media-preview"
                  src={output.url}
                  aria-label={L('Your recording', 'आपकी रिकॉर्डिंग')}
                  controls
                />
              ) : (
                <video
                  className="media-preview"
                  src={output.url}
                  aria-label={L('Your recording', 'आपकी रिकॉर्डिंग')}
                  controls
                  playsInline
                />
              )}
              <SendTo from="record" files={[new File([output.blob], output.name, { type: output.blob.type })]} />
            </div>
          ) : null}
        </>
      )}
    </ToolLayout>
  )
}
