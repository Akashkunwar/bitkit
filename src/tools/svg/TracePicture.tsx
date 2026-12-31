import { useEffect, useMemo, useRef, useState } from 'react'
import { Download, RotateCcw } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { NumberSlider } from '../../components/NumberSlider'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { usePreviewUrl } from '../../lib/image/usePreviewUrl'
import { within } from '../../lib/shareLink'
import { readForTrace, tracePicture, type TraceSource } from '../../lib/traceJobs'
import type { TraceResult } from '../../lib/vectorTrace'
import { useCopied } from '../../lib/useCopied'
import { useRemembered } from '../../lib/useRemembered'
import { useUnsavedWork } from '../../lib/unsaved'
import { useSent } from './useSent'

const LOOKS = ['colour', 'black'] as const
const WAIT_MS = 350
/** More curves than this and the "SVG" is slower to open than the photo was. */
const MANY = 12_000

export function TracePicture({ sent }: { sent: File[] }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const [file, setFile] = useState<File | null>(null)
  const [source, setSource] = useState<TraceSource | null>(null)
  const [look, setLook] = useState<(typeof LOOKS)[number]>('colour')
  const [colours, setColours] = useState(8)
  const [threshold, setThreshold] = useState(128)
  const [smoothing, setSmoothing] = useState(40)
  const [speckle, setSpeckle] = useState(8)
  const [dropBackground, setDropBackground] = useState(false)
  const [view, setView] = useState<'after' | 'before'>('after')
  const [result, setResult] = useState<TraceResult | null>(null)
  const [working, setWorking] = useState<number | null>(null)
  const [stopped, setStopped] = useState(false)
  const [again, setAgain] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const run = useRef<AbortController | null>(null)
  const before = usePreviewUrl(file)
  const reset = useRemembered('svg:trace', {
    look: [look, setLook, LOOKS],
    colours: [colours, setColours, within(2, 32)],
    threshold: [threshold, setThreshold, within(1, 254)],
    smoothing: [smoothing, setSmoothing, within(0, 100)],
    speckle: [speckle, setSpeckle, within(0, 400)],
    dropBackground: [dropBackground, setDropBackground],
  })
  useUnsavedWork(!!result)

  const opening = useRef(0)
  const open = async (next: File | undefined) => {
    if (!next) return
    const mine = (opening.current += 1)
    run.current?.abort()
    setError(null)
    setResult(null)
    setSource(null)
    setFile(next)
    try {
      const read = await readForTrace(next)
      if (opening.current === mine) setSource(read)
    } catch (problem) {
      if (opening.current !== mine) return
      setFile(null)
      setError(
        problem instanceof Error ? problem.message : L('This picture could not be opened.', 'यह तस्वीर नहीं खुली।'),
      )
    }
  }
  useSent(sent, (files) => void open(files[0]))

  const failed = useRef('')
  failed.current = L(
    'This picture could not be traced. Try fewer colours, or remove larger specks.',
    'इस तस्वीर की आकृतियाँ नहीं बनीं। कम रंग चुनें या बड़े धब्बे हटाएँ।',
  )
  useEffect(() => {
    if (!source) return undefined
    const job = (run.current = new AbortController())
    setWorking(0)
    setStopped(false)
    const timer = window.setTimeout(() => {
      tracePicture(
        source,
        { colours, threshold: look === 'black' ? threshold : null, smoothing, speckle, dropBackground },
        job.signal,
        setWorking,
      )
        .then(
          (made) => {
            setResult(made)
            setError(null)
          },
          () => {
            if (!job.signal.aborted) setError(failed.current)
          },
        )
        .finally(() => {
          if (!job.signal.aborted) setWorking(null)
        })
    }, WAIT_MS)
    return () => {
      window.clearTimeout(timer)
      job.abort()
    }
  }, [source, look, colours, threshold, smoothing, speckle, dropBackground, again])

  const name = `${file?.name.replace(/\.[^.]+$/, '') || 'picture'}.svg`
  const made = useMemo(() => (result ? new File([result.svg], name, { type: 'image/svg+xml' }) : null), [result, name])
  const files = useMemo(() => (made ? [made] : []), [made])
  const [after, setAfter] = useState<string | null>(null)
  useEffect(() => {
    if (!made) return setAfter(null)
    const url = URL.createObjectURL(made)
    setAfter(url)
    return () => URL.revokeObjectURL(url)
  }, [made])

  const box = (compact: boolean) => (
    <DropZone
      accept="image/*"
      compact={compact}
      label={
        compact
          ? L('Another picture', 'दूसरी तस्वीर')
          : L('Drop a logo, icon or drawing', 'लोगो, आइकन या चित्र यहाँ छोड़ें')
      }
      hint={
        compact
          ? undefined
          : L('Works best with flat colours and clear edges.', 'साफ़ किनारों और सपाट रंगों पर सबसे अच्छा काम करता है।')
      }
      onFiles={(list) => void open(list[0])}
    />
  )
  if (!file)
    return (
      <section className="panel stack">
        {box(false)}
        <ErrorText>{error}</ErrorText>
      </section>
    )

  const empty = result && !result.shapes
  const actions = (
    <>
      <button
        type="button"
        className="btn btn-primary"
        disabled={!made || !!empty || working !== null}
        onClick={() => made && void downloadNamed(made, name)}
      >
        <Download size={16} aria-hidden="true" />
        {L('Download SVG', 'SVG डाउनलोड करें')}
      </button>
      <button
        type="button"
        className="btn"
        disabled={!result || !!empty || working !== null}
        onClick={() => result && void copy(result.svg, 'svg')}
      >
        {copied === 'svg' ? L('Copied', 'कॉपी हो गया') : L('Copy code', 'कोड कॉपी करें')}
      </button>
    </>
  )

  return (
    <>
      <div className="split">
        <section className="panel stack">
          <Segmented
            label={L('Show', 'दिखाएँ')}
            value={view}
            onChange={setView}
            options={[
              { value: 'after', label: L('Shapes', 'आकृतियाँ') },
              { value: 'before', label: L('Your picture', 'आपकी तस्वीर') },
            ]}
          />
          <div className="svg-stage" data-busy={working !== null || undefined}>
            {view === 'before' ? (
              before.url ? (
                <img src={before.url} alt={L('Your picture', 'आपकी तस्वीर')} />
              ) : null
            ) : after ? (
              <img src={after} alt={L('The picture as shapes', 'आकृतियों से बनी तस्वीर')} />
            ) : null}
          </div>
          {working !== null ? (
            <JobProgress
              label={L('Finding the shapes', 'आकृतियाँ ढूँढ रहे हैं')}
              value={working}
              onStop={() => {
                run.current?.abort()
                setWorking(null)
                setStopped(true)
              }}
            />
          ) : null}
          {stopped ? (
            <button type="button" className="btn" onClick={() => setAgain((n) => n + 1)}>
              {L('Start again', 'फिर से शुरू करें')}
            </button>
          ) : null}
          <StatusText>
            {result && made && working === null
              ? empty
                ? L('No shapes found. Try other settings.', 'कोई आकृति नहीं मिली। सेटिंग बदलकर देखें।')
                : L(
                    `${result.shapes} ${result.shapes === 1 ? 'shape' : 'shapes'}, ${result.points} lines and curves, ${formatBytes(made.size)}`,
                    `${result.shapes} आकृतियाँ, ${result.points} रेखाएँ और वक्र, ${formatBytes(made.size)}`,
                  )
              : null}
          </StatusText>
          {result && result.points > MANY && working === null ? (
            <p className="hint">
              {L(
                'This is a lot of detail, as photos have. Fewer colours and larger specks make a lighter file.',
                'इसमें बहुत बारीकी है, जैसी फ़ोटो में होती है। कम रंग और बड़े धब्बे चुनने से फ़ाइल हल्की होगी।',
              )}
            </p>
          ) : null}
          {result?.colours.length ? (
            <ul className="svg-colours" aria-label={L('Colours used', 'इस्तेमाल हुए रंग')}>
              {result.colours.map((hex) => (
                <li key={hex}>
                  <i style={{ background: hex }} />
                  {hex}
                </li>
              ))}
            </ul>
          ) : null}
          <ErrorText>{error}</ErrorText>
          {box(true)}
        </section>
        <aside className="panel stack pf-stack">
          <Segmented
            label={L('Look', 'रूप')}
            value={look}
            onChange={setLook}
            options={[
              { value: 'colour', label: L('In colour', 'रंगीन') },
              { value: 'black', label: L('Black only', 'सिर्फ़ काला') },
            ]}
          />
          {look === 'colour' ? (
            <NumberSlider
              label={L('Most colours', 'ज़्यादा से ज़्यादा रंग')}
              value={colours}
              min={2}
              max={32}
              onChange={(value) => setColours(Math.max(2, Math.round(value)))}
            />
          ) : (
            <NumberSlider
              label={L('What counts as black', 'कितना गहरा काला माना जाए')}
              value={threshold}
              min={1}
              max={254}
              onChange={(value) => setThreshold(Math.max(1, Math.round(value)))}
            />
          )}
          <NumberSlider
            label={L('Smooth curves', 'वक्र कितने नरम')}
            value={smoothing}
            min={0}
            max={100}
            onChange={(value) => setSmoothing(Math.max(0, value))}
          />
          <NumberSlider
            label={L('Remove specks up to', 'इतने छोटे धब्बे हटाएँ')}
            suffix="px²"
            value={speckle}
            min={0}
            max={400}
            onChange={(value) => setSpeckle(Math.max(0, Math.round(value)))}
          />
          {look === 'colour' ? (
            <label className="row svg-check">
              <input
                type="checkbox"
                checked={dropBackground}
                onChange={(event) => setDropBackground(event.target.checked)}
              />
              {L('Leave out the background', 'पृष्ठभूमि हटा दें')}
            </label>
          ) : null}
          <button type="button" className="btn" onClick={reset}>
            <RotateCcw size={16} aria-hidden="true" />
            {L('Usual settings', 'सामान्य सेटिंग')}
          </button>
          <SaveBar panel>{actions}</SaveBar>
          {empty ? null : <SendTo from="svg" files={files} />}
        </aside>
      </div>
      <SaveBar>{actions}</SaveBar>
    </>
  )
}
