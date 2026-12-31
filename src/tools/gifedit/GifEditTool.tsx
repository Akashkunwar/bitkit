import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, RotateCcw } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { NumberSlider } from '../../components/NumberSlider'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { effectiveDelayMs, playsFromLoopCount, type ParsedGif } from '../../lib/gifDecode'
import { DIRECTIONS, editedSize, MAX_OUTPUT_EDGE, type GifEdit, type GifJob } from '../../lib/gifEdit'
import { makeGif, openGif } from '../../lib/gifJobs'
import { useI18n } from '../../lib/i18n'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useUnsavedWork } from '../../lib/unsaved'
import { CropView } from './CropView'
import { FrameStill } from './FrameStill'
import './gifedit.css'

type Loaded = { name: string; bytes: ArrayBuffer; url: string; gif: ParsedGif; delays: number[] }
type Made = GifJob & { url: string; file: File }
const LEVELS = ['best', 'smaller', 'smallest', 'own'] as const
type Level = (typeof LEVELS)[number]
type Saving = Pick<GifEdit, 'colors' | 'tolerance' | 'keepEvery' | 'dither'>

const SAVING: Record<Exclude<Level, 'own'>, Saving> = {
  best: { colors: 256, tolerance: 0, keepEvery: 1, dither: false },
  smaller: { colors: 128, tolerance: 7, keepEvery: 1, dither: false },
  smallest: { colors: 48, tolerance: 14, keepEvery: 2, dither: false },
}
const SPEEDS = [0.5, 1, 1.5, 2]
const WAIT_MS = 450
const isGif = (file: File) => file.type === 'image/gif' || /\.gif$/i.test(file.name)

const freshEdit = (gif: ParsedGif): GifEdit => ({
  start: 0,
  end: gif.frames.length - 1,
  crop: null,
  width: Math.min(MAX_OUTPUT_EDGE, gif.width),
  speed: 1,
  direction: 'forward',
  hardEdges: false,
  plays: playsFromLoopCount(gif.loopCount),
  ...SAVING.best,
})
const levelOf = (edit: GifEdit): Level =>
  LEVELS.find(
    (level) =>
      level !== 'own' && Object.entries(SAVING[level]).every(([key, value]) => edit[key as keyof Saving] === value),
  ) ?? 'own'

export default function GifEditTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [edit, setEdit] = useState<GifEdit | null>(null)
  const [made, setMade] = useState<Made | null>(null)
  const [opening, setOpening] = useState(false)
  const [working, setWorking] = useState<number | null>(null)
  const [stopped, setStopped] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<'result' | 'before' | 'crop'>('result')
  const [ownSaving, setOwnSaving] = useState(false)
  const openRun = useRef<AbortController | null>(null)
  const makeRun = useRef<AbortController | null>(null)

  useEffect(
    () => () => {
      openRun.current?.abort()
      makeRun.current?.abort()
    },
    [],
  )
  useEffect(() => () => void (loaded && URL.revokeObjectURL(loaded.url)), [loaded])
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made])

  const open = async (file: File) => {
    openRun.current?.abort()
    makeRun.current?.abort()
    const run = (openRun.current = new AbortController())
    setError(null)
    setOpening(true)
    try {
      const bytes = await file.arrayBuffer()
      const gif = await openGif(bytes, run.signal)
      setMade(null)
      setLoaded({
        name: file.name.replace(/\.[^.]+$/, '') || 'animation',
        bytes,
        url: URL.createObjectURL(new Blob([bytes], { type: 'image/gif' })),
        gif,
        delays: gif.frames.map((frame) => effectiveDelayMs(frame.delayCs)),
      })
      setEdit(freshEdit(gif))
      setView('result')
      setOwnSaving(false)
      setStopped(false)
    } catch (problem) {
      if (run.signal.aborted) return
      setError(
        problem instanceof Error && problem.message
          ? problem.message
          : L(
              'This GIF is too large to open in the browser. Try a shorter or smaller one.',
              'यह GIF ब्राउज़र में खुलने के लिए बहुत बड़ा है। छोटा GIF आज़माएँ।',
            ),
      )
    } finally {
      if (openRun.current === run) setOpening(false)
    }
  }
  const take = (files: File[]) => {
    const gif = files.find(isGif)
    if (gif) void open(gif)
    else if (files.length) setError(L('That is not a GIF. Choose a .gif file.', 'यह GIF नहीं है। .gif फ़ाइल चुनें।'))
  }
  useHandoff((payload) => {
    if (payload.files?.length) take(payload.files)
  })
  usePasteFiles(take)

  const problemText = useRef('')
  problemText.current = L(
    'The new GIF did not fit in memory. Make it smaller, or keep fewer frames.',
    'नया GIF मेमोरी में नहीं समाया। इसे छोटा करें या कम फ़्रेम रखें।',
  )
  // Any change draws the GIF again, a moment after the last one. What you see is the file you get.
  const [again, setAgain] = useState(0)
  useEffect(() => {
    if (!loaded || !edit) return undefined
    makeRun.current?.abort()
    const run = (makeRun.current = new AbortController())
    setWorking(0)
    setStopped(false)
    const timer = window.setTimeout(() => {
      makeGif(loaded.bytes, edit, run.signal, setWorking).then(
        (job) => {
          const file = new File([job.bytes.slice().buffer as ArrayBuffer], `${loaded.name}-edited.gif`, {
            type: 'image/gif',
          })
          setMade({ ...job, file, url: URL.createObjectURL(file) })
          setError(null)
          setWorking(null)
        },
        (problem: unknown) => {
          if (run.signal.aborted) return
          setError((problem instanceof Error && problem.message) || problemText.current)
          setWorking(null)
        },
      )
    }, WAIT_MS)
    return () => {
      window.clearTimeout(timer)
      run.abort()
    }
  }, [loaded, edit, again])

  const change = useCallback((part: Partial<GifEdit>) => setEdit((now) => (now ? { ...now, ...part } : now)), [])
  const changed = useMemo(
    () => !!loaded && !!edit && JSON.stringify(edit) !== JSON.stringify(freshEdit(loaded.gif)),
    [loaded, edit],
  )
  const sent = useMemo(() => (made ? [made.file] : []), [made])
  useUnsavedWork(changed && made ? made : null)

  const gif = loaded?.gif
  const last = gif ? gif.frames.length - 1 : 0
  const size = gif && edit ? editedSize(gif, edit) : null
  const beforeMs = loaded ? loaded.delays.reduce((sum, ms) => sum + ms, 0) : 0
  const level = edit ? (ownSaving ? 'own' : levelOf(edit)) : 'best'
  const share = made && loaded ? made.bytes.length / loaded.bytes.byteLength : 1
  const seconds = (ms: number) => `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)}\u00a0${L('s', 'सेकंड')}`
  const frameWords = (count: number) => L(`${count} ${count === 1 ? 'frame' : 'frames'}`, `${count} फ़्रेम`)

  const buttons = (
    <>
      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={!made || working !== null}
        onClick={() => {
          if (made) void downloadNamed(made.file, made.file.name)
        }}
      >
        <Download size={16} aria-hidden="true" />
        {working !== null
          ? L('Making the GIF…', 'GIF बन रहा है…')
          : made
            ? L(
                `Download GIF, ${formatBytes(made.bytes.length)}`,
                `GIF डाउनलोड करें, ${formatBytes(made.bytes.length)}`,
              )
            : L('Download GIF', 'GIF डाउनलोड करें')}
      </button>
    </>
  )

  return (
    <ToolLayout title="GIF editor" lede="Trim, crop, resize, speed up or reverse a GIF, and make the file smaller.">
      <DropZone
        accept="image/gif,.gif"
        label={loaded ? L('Open another GIF', 'दूसरा GIF खोलें') : L('Drop a GIF here', 'GIF यहाँ छोड़ें')}
        compact={!!loaded}
        onFiles={take}
      />
      {opening ? <JobProgress label={L('Opening the GIF', 'GIF खुल रहा है')} /> : null}
      <ErrorText>{error}</ErrorText>

      {loaded && gif && edit && size ? (
        <>
          <div className="split">
            <div className="stack">
              <Segmented
                label={L('Show', 'दिखाएँ')}
                value={view}
                onChange={setView}
                options={[
                  { value: 'result', label: L('Result', 'नतीजा') },
                  { value: 'before', label: L('Original', 'मूल') },
                  { value: 'crop', label: L('Crop', 'काटें') },
                ]}
              />
              {view === 'crop' ? (
                <CropView
                  gif={gif}
                  frame={edit.start}
                  crop={edit.crop}
                  onCrop={(crop) => {
                    // The scale stays the same, so a smaller part gives a smaller GIF.
                    const scale = edit.width / (edit.crop?.width ?? gif.width)
                    change({ crop, width: Math.max(1, Math.round((crop?.width ?? gif.width) * scale)) })
                  }}
                />
              ) : (
                <div className="gifedit-stage" data-busy={(view === 'result' && working !== null) || undefined}>
                  {view === 'before' || !made ? (
                    <img src={loaded.url} alt={L('The GIF as it was, playing', 'मूल GIF, चलता हुआ')} />
                  ) : (
                    <img src={made.url} alt={L('The new GIF, playing', 'नया GIF, चलता हुआ')} />
                  )}
                </div>
              )}
              {working !== null ? (
                <JobProgress
                  label={L('Making the GIF', 'GIF बन रहा है')}
                  value={working}
                  onStop={() => {
                    makeRun.current?.abort()
                    setWorking(null)
                    setStopped(true)
                  }}
                />
              ) : stopped ? (
                <p className="row" role="status">
                  {L('Stopped.', 'रोक दिया।')}
                  <button type="button" className="btn btn-sm" onClick={() => setAgain((count) => count + 1)}>
                    {L('Make it again', 'फिर से बनाएँ')}
                  </button>
                </p>
              ) : null}
              <dl className="gifedit-facts">
                <div>
                  <dt>{L('Before', 'पहले')}</dt>
                  <dd>
                    <strong>{formatBytes(loaded.bytes.byteLength)}</strong> · {gif.width} × {gif.height} ·{' '}
                    {frameWords(gif.frames.length)} · {seconds(beforeMs)}
                  </dd>
                </div>
                {made && working === null ? (
                  <div role="status">
                    <dt>{L('After', 'बाद में')}</dt>
                    <dd>
                      <strong>{formatBytes(made.bytes.length)}</strong>
                      {Math.abs(1 - share) >= 0.01
                        ? ` (${
                            share < 1
                              ? L(`${Math.round((1 - share) * 100)}% smaller`, `${Math.round((1 - share) * 100)}% छोटा`)
                              : L(`${Math.round((share - 1) * 100)}% larger`, `${Math.round((share - 1) * 100)}% बड़ा`)
                          })`
                        : ''}{' '}
                      · {made.width} × {made.height} · {frameWords(made.frames)} · {seconds(made.ms)}
                    </dd>
                  </div>
                ) : null}
              </dl>
              {gif.truncated ? (
                <p className="hint">
                  {L(
                    'The file ends early, so the last frame may be incomplete.',
                    'फ़ाइल बीच में खत्म होती है, इसलिए आखिरी फ़्रेम अधूरा हो सकता है।',
                  )}
                </p>
              ) : null}
            </div>

            <aside className="panel stack pf-stack">
              <h2>{L('Size', 'आकार')}</h2>
              <NumberSlider
                label={L('Width', 'चौड़ाई')}
                value={edit.width}
                min={16}
                max={Math.min(MAX_OUTPUT_EDGE, Math.max(200, (edit.crop?.width ?? gif.width) * 2))}
                typedMax={MAX_OUTPUT_EDGE}
                suffix="px"
                onChange={(width) => change({ width: Math.max(1, Math.round(width) || 1) })}
              />
              <div className="gifedit-chips">
                {[100, 75, 50, 25].map((percent) => {
                  const width = Math.max(1, Math.round(((edit.crop?.width ?? gif.width) * percent) / 100))
                  return (
                    <button
                      key={percent}
                      type="button"
                      className="btn btn-sm"
                      aria-pressed={edit.width === width}
                      onClick={() => change({ width })}
                    >
                      {percent}%
                    </button>
                  )
                })}
              </div>
              <p className="hint">
                {size.width} × {size.height} px
              </p>
              {size.width > (edit.crop?.width ?? gif.width) ? (
                <label className="row gifedit-check">
                  <input
                    type="checkbox"
                    checked={edit.hardEdges}
                    onChange={(event) => change({ hardEdges: event.target.checked })}
                  />
                  <span>{L('Keep hard edges, for pixel art', 'किनारे साफ़ रखें, पिक्सेल आर्ट के लिए')}</span>
                </label>
              ) : null}
              <button type="button" className="btn btn-block" onClick={() => setView('crop')}>
                {edit.crop ? L('Change the crop', 'क्रॉप बदलें') : L('Crop the picture', 'तस्वीर काटें')}
              </button>
              {edit.crop ? (
                <button
                  type="button"
                  className="btn btn-block"
                  onClick={() =>
                    change({ crop: null, width: Math.round((edit.width / (edit.crop?.width ?? 1)) * gif.width) })
                  }
                >
                  {L('Remove the crop', 'क्रॉप हटाएँ')}
                </button>
              ) : null}

              <h2>{L('Time', 'समय')}</h2>
              <Segmented
                className="gifedit-four"
                label={L('Speed', 'गति')}
                value={SPEEDS.includes(edit.speed) ? String(edit.speed) : ''}
                onChange={(speed) => change({ speed: Number(speed) })}
                block
                options={SPEEDS.map((speed) => ({ value: String(speed), label: `${speed}×` }))}
              />
              <NumberSlider
                label={L('Exact speed', 'सही गति')}
                value={Math.round(edit.speed * 100)}
                min={25}
                max={400}
                step={5}
                typedMax={1000}
                suffix="%"
                onChange={(percent) => change({ speed: Math.max(10, percent || 100) / 100 })}
              />
              <Segmented
                label={L('Direction', 'दिशा')}
                value={edit.direction}
                onChange={(direction) => change({ direction })}
                block
                options={DIRECTIONS.map((value) => ({
                  value,
                  label: {
                    forward: L('Forwards', 'सीधा'),
                    backward: L('Reversed', 'उल्टा'),
                    both: L('There and back', 'आगे-पीछे'),
                  }[value],
                }))}
              />
              {last > 0 ? (
                <div className="gifedit-trim">
                  <div>
                    <FrameStill gif={gif} index={edit.start} label={L('First frame', 'पहला फ़्रेम')} />
                    <NumberSlider
                      label={L('First frame', 'पहला फ़्रेम')}
                      value={edit.start + 1}
                      min={1}
                      max={last + 1}
                      onChange={(value) => {
                        const start = Math.min(last, Math.max(0, Math.round(value || 1) - 1))
                        change({ start, end: Math.max(start, edit.end) })
                      }}
                    />
                  </div>
                  <div>
                    <FrameStill gif={gif} index={edit.end} label={L('Last frame', 'आखिरी फ़्रेम')} />
                    <NumberSlider
                      label={L('Last frame', 'आखिरी फ़्रेम')}
                      value={edit.end + 1}
                      min={1}
                      max={last + 1}
                      onChange={(value) => {
                        const end = Math.min(last, Math.max(0, Math.round(value || 1) - 1))
                        change({ end, start: Math.min(end, edit.start) })
                      }}
                    />
                  </div>
                </div>
              ) : null}
              <label className="field">
                <span>{L('Play', 'चलाएँ')}</span>
                <select value={edit.plays} onChange={(event) => change({ plays: Number(event.target.value) })}>
                  <option value={0}>{L('Again and again', 'बार-बार')}</option>
                  <option value={1}>{L('Once', 'एक बार')}</option>
                  {[2, 3, 5, 10].concat([0, 1, 2, 3, 5, 10].includes(edit.plays) ? [] : [edit.plays]).map((plays) => (
                    <option key={plays} value={plays}>
                      {L(`${plays} times`, `${plays} बार`)}
                    </option>
                  ))}
                </select>
              </label>

              <h2>{L('File size', 'फ़ाइल का आकार')}</h2>
              <Segmented
                className="gifedit-two"
                label={L('Make it', 'बनाएँ')}
                value={level}
                onChange={(next) => {
                  setOwnSaving(next === 'own')
                  if (next !== 'own') change(SAVING[next])
                }}
                block
                options={[
                  { value: 'best', label: L('Best picture', 'सबसे साफ़') },
                  { value: 'smaller', label: L('Smaller', 'छोटा') },
                  { value: 'smallest', label: L('Smallest', 'सबसे छोटा') },
                  { value: 'own', label: L('Choose', 'खुद चुनें') },
                ]}
              />
              {level === 'own' ? (
                <>
                  <NumberSlider
                    label={L('Colours', 'रंग')}
                    value={edit.colors}
                    min={4}
                    max={256}
                    onChange={(colors) => change({ colors: Math.max(4, Math.min(256, Math.round(colors) || 4)) })}
                  />
                  <NumberSlider
                    label={L('Ignore small changes', 'छोटे बदलाव छोड़ें')}
                    value={edit.tolerance}
                    min={0}
                    max={40}
                    onChange={(tolerance) => change({ tolerance: Math.max(0, Math.min(40, tolerance || 0)) })}
                  />
                  <Segmented
                    label={L('Keep', 'रखें')}
                    value={String(edit.keepEvery)}
                    onChange={(value) => change({ keepEvery: Number(value) })}
                    block
                    options={[
                      { value: '1', label: L('Every frame', 'हर फ़्रेम') },
                      { value: '2', label: L('Every 2nd', 'हर दूसरा') },
                      { value: '3', label: L('Every 3rd', 'हर तीसरा') },
                    ]}
                  />
                  <label className="row gifedit-check">
                    <input
                      type="checkbox"
                      checked={edit.dither}
                      onChange={(event) => change({ dither: event.target.checked })}
                    />
                    <span>{L('Smooth colour steps with dots', 'रंगों के बीच बिंदु मिलाएँ')}</span>
                  </label>
                </>
              ) : (
                <p className="hint">
                  {level === 'best'
                    ? L(
                        'Every colour stays. Still areas are stored once.',
                        'हर रंग वैसा ही। जो नहीं बदलता, वह एक बार सहेजा जाता है।',
                      )
                    : level === 'smaller'
                      ? L('128 colours, and tiny changes are left out.', '128 रंग, और बहुत छोटे बदलाव नहीं।')
                      : L('48 colours and half of the frames.', '48 रंग और आधे फ़्रेम।')}
                </p>
              )}

              <button
                type="button"
                className="btn btn-block"
                disabled={!changed}
                onClick={() => {
                  setEdit(freshEdit(gif))
                  setOwnSaving(false)
                }}
              >
                <RotateCcw size={16} aria-hidden="true" />
                {L('Undo all changes', 'सारे बदलाव हटाएँ')}
              </button>
              {working === null && made ? <SendTo from="gifedit" files={sent} share /> : null}
              <SaveBar panel>{buttons}</SaveBar>
            </aside>
          </div>
          <SaveBar>{buttons}</SaveBar>
        </>
      ) : null}
    </ToolLayout>
  )
}
