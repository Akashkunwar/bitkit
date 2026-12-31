import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Download, Film, Trash2, X } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { HexInput } from '../../components/HexInput'
import { JobProgress } from '../../components/JobProgress'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { SortableGrid } from '../../components/SortableGrid'
import { StatusText } from '../../components/StatusText'
import { WholeInput } from '../../components/WholeInput'
import { ANIM_KINDS, sizeFromSample, type AnimJob, type AnimKind } from '../../lib/animEncode'
import { mayMove, openAnimation } from '../../lib/animFrames'
import { canMakeWebp, makeAnimation } from '../../lib/animJobs'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import {
  animationBeats,
  GIF_MAX_EDGE,
  gifOutputSize,
  PLAY_ORDERS,
  playsLabel,
  sampleBeats,
  type Beat,
  type Caption,
  type GifFit,
  type GifShape,
  type Size,
} from '../../lib/gifMaker'
import { useI18n } from '../../lib/i18n'
import { useImageList } from '../../lib/image/useImageList'
import { isColour, oneOf, useToolSettings, type SettingRules } from '../../lib/prefs'
import { useUnsavedWork } from '../../lib/unsaved'
import { Captions } from './Captions'
import { GifPreview } from './GifPreview'
import { painter, type Picture } from './paint'

const DEFAULTS = {
  delayMs: 500,
  timing: 'same' as 'same' | 'each',
  plays: 0,
  order: 'forward' as (typeof PLAY_ORDERS)[number],
  fadeMs: 0,
  width: 480,
  shape: 'first' as GifShape,
  fit: 'fit' as GifFit,
  background: '#ffffff',
  transparent: false,
  colors: 256,
  dither: true,
  format: 'gif' as AnimKind,
  lossy: 0,
  quality: 80,
  captionSize: 10,
  captionColor: '#ffffff',
  captionEdge: true,
}

const SHORTEST_MS = 20
const LONGEST_MS = 60_000
const RULES: SettingRules<typeof DEFAULTS> = {
  delayMs: { min: SHORTEST_MS, max: LONGEST_MS },
  timing: ['same', 'each'],
  plays: { min: 0, max: 65_535 },
  order: PLAY_ORDERS,
  fadeMs: { min: 0, max: 2000 },
  width: { min: 16, max: GIF_MAX_EDGE },
  shape: oneOf<GifShape>({ first: 1, '1:1': 1, '4:3': 1, '3:4': 1, '16:9': 1, '9:16': 1 }),
  fit: oneOf<GifFit>({ fit: 1, fill: 1 }),
  background: isColour,
  colors: { min: 2, max: 256 },
  format: ANIM_KINDS,
  lossy: { min: 0, max: 100 },
  quality: { min: 10, max: 100 },
  captionSize: { min: 3, max: 30 },
  captionColor: isColour,
}

const FILES: Record<AnimKind, { name: string; ending: string; type: string }> = {
  gif: { name: 'GIF', ending: 'gif', type: 'image/gif' },
  webp: { name: 'WebP', ending: 'webp', type: 'image/webp' },
  apng: { name: 'PNG', ending: 'png', type: 'image/png' },
}

type Result = { file: File; url: string; frames: number; size: Size; kind: AnimKind }

const MAX_FRAMES = 300
/** Frames shown before "Show all": on a phone the page cannot be scrolled by a finger that lands on one. */
const SHOWN_FRAMES = 12

type Props = { incoming: { files: File[]; id: number } | null; onTaken: () => void }

export function GifMake({ incoming, onTaken }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { items, add, remove, clear, move } = useImageList()
  useUnsavedWork(items.length > 1 ? items : null)
  const { settings, update } = useToolSettings('gif', DEFAULTS, RULES)
  /** Delays that were typed, by item. */
  const [delays, setDelays] = useState<Record<string, number>>({})
  /** Delays that came with an animation, by its frame. */
  const own = useRef(new WeakMap<File, number>())
  const [captions, setCaptions] = useState<Caption[]>([])
  const [opening, setOpening] = useState<{ name: string; done: number } | null>(null)
  const openRun = useRef<AbortController | null>(null)
  const [making, setMaking] = useState<number | null>(null)
  const makeRun = useRef<AbortController | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [estimate, setEstimate] = useState<number | null>(null)
  const [showAll, setShowAll] = useState(false)
  const small = useRef(new Map<string, Picture>())
  const [ready, setReady] = useState(0)
  const [webp] = useState(canMakeWebp)

  /** Pictures in the list, also those added since the last time the page was drawn. */
  const held = useRef(0)
  held.current = items.length
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      openRun.current?.abort()
      makeRun.current?.abort()
    }
  }, [])

  // Files dropped while others are still opening wait for their turn.
  const line = useRef<Promise<void>>(Promise.resolve())
  const addFiles = (files: File[]) => {
    line.current = line.current.then(() => (alive.current ? openFiles(files) : undefined))
  }
  const openFiles = async (files: File[]) => {
    const run = (openRun.current = new AbortController())
    setError(null)
    setNote(null)
    const found: File[] = []
    let room = MAX_FRAMES - held.current
    let cutOff = false
    try {
      for (const file of files) {
        if (room <= 0) {
          cutOff = true
          break
        }
        if (!mayMove(file)) {
          found.push(file)
          room -= 1
          continue
        }
        setOpening({ name: file.name, done: 0 })
        const opened = await openAnimation(file, room, run.signal, (done) =>
          setOpening({ name: file.name, done }),
        ).catch((problem: unknown) => {
          if (run.signal.aborted) throw problem
          // A still picture is read again as one. A GIF that cannot be read says so there.
          return null
        })
        if (run.signal.aborted) return
        if (!opened) {
          found.push(file)
          room -= 1
          continue
        }
        opened.files.forEach((frame, at) =>
          own.current.set(frame, Math.max(SHORTEST_MS, Math.min(LONGEST_MS, Math.round(opened.delays[at])))),
        )
        if (!held.current && !found.length)
          update({
            timing: 'each',
            plays: opened.plays,
            shape: 'first',
            width: Math.max(16, Math.min(GIF_MAX_EDGE, opened.width)),
            transparent: opened.seeThrough,
          })
        else update({ timing: 'each' })
        found.push(...opened.files)
        room -= opened.files.length
        cutOff ||= opened.total > opened.files.length
      }
    } catch {
      return
    } finally {
      if (openRun.current === run) setOpening(null)
    }
    const count = add(found)
    held.current += count
    if (!count && found.length) setError(L('Those files are not pictures.', 'ये फ़ाइलें तस्वीरें नहीं हैं।'))
    if (cutOff)
      setNote(
        count
          ? L(`Only the first ${MAX_FRAMES} frames were taken.`, `सिर्फ़ पहले ${MAX_FRAMES} फ़्रेम लिए गए।`)
          : L(
              `There are ${MAX_FRAMES} frames already, which is the most. Remove some to add others.`,
              `पहले से ${MAX_FRAMES} फ़्रेम हैं, इससे ज़्यादा नहीं आते। और जोड़ने के लिए कुछ हटाएँ।`,
            ),
      )
  }

  useEffect(() => {
    if (!incoming) return
    addFiles(incoming.files)
    onTaken()
    // Only new arrivals matter; addFiles and onTaken are stable enough for this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming])

  // The preview plays the small pictures of the list. The files are opened again to make the animation.
  useEffect(() => {
    const kept = small.current
    const ids = new Set(items.map((item) => item.id))
    for (const id of kept.keys()) if (!ids.has(id)) kept.delete(id)
    for (const { id, thumbUrl, width, height } of items) {
      if (!thumbUrl || !width || kept.has(id)) continue
      const image = new Image()
      kept.set(id, { image, width, height })
      image.onload = () => setReady((n) => n + 1)
      image.src = thumbUrl
    }
  }, [items])

  const delayOf = useCallback(
    (item: { id: string; file: File }) =>
      settings.timing === 'each'
        ? (delays[item.id] ?? own.current.get(item.file) ?? settings.delayMs)
        : settings.delayMs,
    [delays, settings.timing, settings.delayMs],
  )
  const frames = useMemo(
    () =>
      items.flatMap((item) => {
        const picture = small.current.get(item.id)
        const loaded = picture && (picture.image as HTMLImageElement).complete
        return loaded && !item.error ? [{ id: item.id, file: item.file, picture, ms: delayOf(item) }] : []
      }),
    // `ready` changes whenever a small picture has loaded into the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, ready, delayOf],
  )
  const waiting = items.some((item) => !item.error) && frames.length < items.filter((item) => !item.error).length
  const pictures = useMemo(() => frames.map((frame) => frame.picture), [frames])
  const beats = useMemo(
    () =>
      animationBeats(
        frames.map((frame) => frame.ms),
        { order: settings.order, fadeMs: settings.fadeMs, repeats: settings.plays !== 1 },
      ),
    [frames, settings.order, settings.fadeMs, settings.plays],
  )
  const first = frames[0]?.picture
  const size = useMemo(
    () => (first ? gifOutputSize(first, settings.width, settings.shape) : null),
    [first, settings.width, settings.shape],
  )
  const totalMs = beats.reduce((sum, beat) => sum + beat.ms, 0)
  const kind = settings.format
  const canMake = kind !== 'webp' || webp

  const jobFor = useCallback(
    (moments: Beat[], at: Size): AnimJob => ({
      kind: settings.format,
      ...at,
      delays: moments.map((beat) => beat.ms),
      plays: settings.plays,
      colors: settings.colors,
      dither: settings.dither,
      transparent: settings.transparent,
      lossy: settings.lossy,
      quality: settings.quality / 100,
    }),
    [settings],
  )

  // Any change makes the last file and the last guess old, and so what is being made right now.
  useEffect(() => {
    makeRun.current?.abort()
    setResult(null)
    setEstimate(null)
  }, [beats, settings, captions])
  useEffect(() => {
    if (result) return () => URL.revokeObjectURL(result.url)
  }, [result])

  // A guess at the size: a few frames are made for real.
  const idle = making === null && !result && !waiting
  useEffect(() => {
    if (!size || !beats.length || !idle || !canMake) return
    const run = new AbortController()
    const timer = window.setTimeout(async () => {
      const picks = sampleBeats(beats.length).map((at) => beats[at])
      const draw = painter(
        frames.map((frame) => frame.file),
        size,
        settings,
        captions,
      )
      try {
        const made = await makeAnimation(jobFor(picks, size), (at) => draw.draw(picks[at]), run.signal)
        if (!run.signal.aborted) setEstimate(sizeFromSample(made.sizes, beats.length))
      } catch {
        /* No guess, then. Making it says what is wrong. */
      } finally {
        draw.close()
      }
    }, 700)
    return () => {
      window.clearTimeout(timer)
      run.abort()
    }
  }, [beats, frames, size, settings, captions, idle, canMake, jobFor])

  const make = async () => {
    if (!size || !beats.length) return
    const run = (makeRun.current = new AbortController())
    setMaking(0)
    setError(null)
    setResult(null)
    const draw = painter(
      frames.map((frame) => frame.file),
      size,
      settings,
      captions,
    )
    try {
      const made = await makeAnimation(jobFor(beats, size), (at) => draw.draw(beats[at]), run.signal, setMaking)
      const { ending, type } = FILES[kind]
      const file = new File([made.bytes as BlobPart], `animation.${ending}`, { type })
      setResult({ file, url: URL.createObjectURL(file), frames: made.frames, size, kind })
    } catch (problem) {
      if (run.signal.aborted) return
      setError(
        problem instanceof Error && problem.message
          ? problem.message
          : L(
              'The animation did not fit in memory. Make it smaller, or use fewer frames.',
              'एनिमेशन मेमोरी में नहीं समाया। इसे छोटा करें या कम फ़्रेम रखें।',
            ),
      )
    } finally {
      draw.close()
      setMaking(null)
    }
  }

  const unread = items.filter((item) => item.error)
  const messages = (
    <>
      {opening ? (
        <JobProgress
          label={L(`Opening ${opening.name}`, `${opening.name} खुल रही है`)}
          value={opening.done}
          onStop={() => openRun.current?.abort()}
        />
      ) : null}
      <ErrorText>{error}</ErrorText>
      {unread.length ? (
        <ErrorText>
          {L(
            `Could not open ${unread.map((item) => item.name).join(', ')}. It is left out.`,
            `${unread.map((item) => item.name).join(', ')} नहीं खुली। इसे छोड़ दिया गया है।`,
          )}
        </ErrorText>
      ) : null}
      {note ? (
        <p className="hint" role="status">
          {note}
        </p>
      ) : null}
    </>
  )

  if (!items.length) {
    return (
      <>
        <DropZone
          multiple
          accept="image/*"
          label={L(
            'Drop the pictures, or a moving GIF, WebP or PNG.',
            'तस्वीरें, या चलती GIF, WebP या PNG यहाँ छोड़ें।',
          )}
          hint={L(
            'A moving picture opens with all its frames and their timing. Up to 300 frames.',
            'चलती तस्वीर अपने सारे फ़्रेम और उनके समय के साथ खुलती है। 300 फ़्रेम तक।',
          )}
          buttonLabel={L('Choose pictures', 'तस्वीरें चुनें')}
          onFiles={(files) => addFiles(files)}
        />
        {messages}
      </>
    )
  }

  const { name } = FILES[kind]
  const actions = result ? (
    <button type="button" className="btn btn-primary" onClick={() => void downloadNamed(result.file, result.file.name)}>
      <Download size={16} aria-hidden="true" />
      {L(
        `Download ${FILES[result.kind].name} · ${formatBytes(result.file.size)}`,
        `${FILES[result.kind].name} डाउनलोड करें · ${formatBytes(result.file.size)}`,
      )}
    </button>
  ) : making !== null ? (
    <JobProgress
      label={L(`Making the ${name}`, `${name} बन रही है`)}
      value={making}
      onStop={() => makeRun.current?.abort()}
    />
  ) : (
    <button
      type="button"
      className="btn btn-primary"
      disabled={!frames.length || waiting || !!opening || !canMake}
      onClick={() => void make()}
    >
      <Film size={16} aria-hidden="true" />
      {L(`Make ${name}`, `${name} बनाएँ`)}
    </button>
  )
  const shown = showAll ? items : items.slice(0, SHOWN_FRAMES)
  const playChoices = [...new Set([0, 1, 2, 3, 5, 10, settings.plays])].sort((a, b) => a - b)

  return (
    <>
      <div className="split">
        <section className="panel gifm-make" data-each={settings.timing === 'each' || undefined}>
          <div className="toolbar">
            <div className="toolbar-group">
              <strong>
                {L(`${items.length} ${items.length === 1 ? 'frame' : 'frames'}`, `${items.length} फ़्रेम`)}
              </strong>
              {size ? (
                <span className="muted">
                  · {size.width}×{size.height} px · {(totalMs / 1000).toFixed(2)} {L('s', 'से.')}
                </span>
              ) : null}
            </div>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => {
                const before = captions
                setCaptions([])
                clear(() => setCaptions(before))
              }}
              disabled={making !== null}
            >
              <Trash2 size={15} aria-hidden="true" />
              {L('Clear', 'साफ़ करें')}
            </button>
          </div>
          {result ? (
            <div className="gifm-result">
              <h2 className="gifm-title">{L('Ready', 'तैयार')}</h2>
              <div className="preview-frame">
                <img src={result.url} alt={L('The finished animation', 'तैयार एनिमेशन')} />
              </div>
              <p className="hint">
                {result.size.width}×{result.size.height} px ·{' '}
                {L(`${result.frames} ${result.frames === 1 ? 'frame' : 'frames'}`, `${result.frames} फ़्रेम`)} ·{' '}
                {formatBytes(result.file.size)} · {playsLabel(settings.plays, language)}
              </p>
              <SendTo from="gif" files={[result.file]} />
            </div>
          ) : (
            <>
              <h2 className="gifm-title">{L('Preview', 'झलक')}</h2>
              {size && frames.length ? (
                <GifPreview beats={beats} pictures={pictures} size={size} look={settings} captions={captions} />
              ) : (
                <div className="preview-frame gifm-stage">
                  {unread.length < items.length ? (
                    <span
                      className="spinner"
                      role="img"
                      aria-label={L('Opening the pictures', 'तस्वीरें खुल रही हैं')}
                    />
                  ) : null}
                </div>
              )}
            </>
          )}
          <StatusText>
            {result
              ? L(
                  `The ${FILES[result.kind].name} is ready, ${formatBytes(result.file.size)}.`,
                  `${FILES[result.kind].name} तैयार है, ${formatBytes(result.file.size)}।`,
                )
              : null}
          </StatusText>
          {messages}

          <h2 className="gifm-title">{L('Frames', 'फ़्रेम')}</h2>
          <SortableGrid
            ariaLabel={L('Frame order', 'फ़्रेम का क्रम')}
            items={shown}
            getKey={(item) => item.id}
            getLabel={(item) => item.name}
            onMove={move}
            renderMedia={(item) => (item.thumbUrl ? <img src={item.thumbUrl} alt="" draggable={false} /> : null)}
            renderActions={(item, index) => (
              <>
                {settings.timing === 'each' ? (
                  <WholeInput
                    className="gifm-delay"
                    label={
                      <span className="visually-hidden">
                        {L(`Time for frame ${index + 1}, in milliseconds`, `फ़्रेम ${index + 1} का समय, मिलीसेकंड में`)}
                      </span>
                    }
                    value={delayOf(item)}
                    min={SHORTEST_MS}
                    max={LONGEST_MS}
                    onChange={(ms) => setDelays((now) => ({ ...now, [item.id]: ms }))}
                  />
                ) : (
                  <span className="muted">{index + 1}</span>
                )}
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={L(`Remove ${item.name}`, `${item.name} हटाएँ`)}
                  disabled={making !== null}
                  onClick={() => remove(item.id)}
                >
                  <X size={15} aria-hidden="true" />
                </button>
              </>
            )}
          />
          {items.length > SHOWN_FRAMES ? (
            <button type="button" className="btn gifm-all" onClick={() => setShowAll(!showAll)}>
              {showAll ? L('Show fewer', 'कम दिखाएँ') : L(`Show all ${items.length}`, `सभी ${items.length} दिखाएँ`)}
            </button>
          ) : null}
          <div className="gifm-more">
            <DropZone
              compact
              multiple
              accept="image/*"
              label={L('Add more frames', 'और फ़्रेम जोड़ें')}
              buttonLabel={L('Add', 'जोड़ें')}
              onFiles={(files) => addFiles(files)}
            />
          </div>
        </section>

        <aside className="panel stack pf-stack">
          <h2>{L('File', 'फ़ाइल')}</h2>
          <Segmented
            label={L('File type', 'फ़ाइल का प्रकार')}
            value={kind}
            onChange={(format) => update({ format })}
            block
            options={ANIM_KINDS.map((value) => ({ value, label: FILES[value].name }))}
          />
          {canMake ? (
            <p className="hint">
              {kind === 'gif'
                ? L(
                    'GIF plays everywhere, with up to 256 colours a frame.',
                    'GIF हर जगह चलती है, हर फ़्रेम में 256 रंग तक।',
                  )
                : kind === 'webp'
                  ? L(
                      'WebP is much smaller, with full colour. Newer apps and browsers play it.',
                      'WebP काफ़ी छोटी और पूरे रंगों वाली होती है। नए ऐप और ब्राउज़र इसे चलाते हैं।',
                    )
                  : L(
                      'A moving PNG keeps every colour exactly, and is often the largest file.',
                      'चलती PNG हर रंग हूबहू रखती है, पर फ़ाइल अक्सर सबसे बड़ी होती है।',
                    )}
            </p>
          ) : (
            <ErrorText report={false}>
              {L(
                'This browser cannot make WebP pictures. Choose GIF or PNG, or open this page in Chrome, Edge or Firefox.',
                'यह ब्राउज़र WebP तस्वीरें नहीं बना सकता। GIF या PNG चुनें, या यह पेज Chrome, Edge या Firefox में खोलें।',
              )}
            </ErrorText>
          )}
          {kind === 'webp' ? (
            <label className="field">
              <span>
                {L('Quality', 'गुणवत्ता')} · {settings.quality}%
              </span>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={settings.quality}
                onChange={(event) => update({ quality: Number(event.target.value) })}
              />
            </label>
          ) : null}
          {kind === 'gif' ? (
            <>
              <label className="field">
                <span>
                  {L('Smaller file, less detail', 'छोटी फ़ाइल, कम बारीकी')} · {settings.lossy}%
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={settings.lossy}
                  onChange={(event) => update({ lossy: Number(event.target.value) })}
                />
              </label>
              <label className="field">
                <span>{L('Colours', 'रंग')}</span>
                <select value={settings.colors} onChange={(event) => update({ colors: Number(event.target.value) })}>
                  {[256, 128, 64, 32, 16].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label className="row gifm-tick">
                <input
                  type="checkbox"
                  checked={settings.dither}
                  onChange={(event) => update({ dither: event.target.checked })}
                />
                <span>{L('Smoother shades (larger file)', 'रंगों का नरम मेल (बड़ी फ़ाइल)')}</span>
              </label>
            </>
          ) : null}

          <h2>{L('Movement', 'चाल')}</h2>
          <Segmented
            label={L('Direction', 'दिशा')}
            value={settings.order}
            onChange={(order) => update({ order })}
            block
            options={[
              { value: 'forward', label: L('Forwards', 'सीधा') },
              { value: 'backward', label: L('Backwards', 'उल्टा') },
              { value: 'both', label: L('There and back', 'आना-जाना') },
            ]}
          />
          <Segmented
            label={L('Time for each frame', 'हर फ़्रेम का समय')}
            value={settings.timing}
            onChange={(timing) => update({ timing })}
            block
            options={[
              { value: 'same', label: L('Same for all', 'सबका एक सा') },
              { value: 'each', label: L('Its own', 'अपना-अपना') },
            ]}
          />
          {settings.timing === 'each' ? (
            <p className="hint">{L('Type the time under each picture.', 'हर तस्वीर के नीचे उसका समय लिखें।')}</p>
          ) : (
            <WholeInput
              label={L('Milliseconds (1000 is one second)', 'मिलीसेकंड (1000 यानी एक सेकंड)')}
              value={settings.delayMs}
              min={SHORTEST_MS}
              max={LONGEST_MS}
              onChange={(delayMs) => update({ delayMs })}
            />
          )}
          <label className="field">
            <span>
              {L('Fade into the next picture', 'अगली तस्वीर में धीरे-धीरे बदले')} ·{' '}
              {settings.fadeMs ? `${(settings.fadeMs / 1000).toFixed(1)} ${L('s', 'से.')}` : L('off', 'बंद')}
            </span>
            <input
              type="range"
              min={0}
              max={2000}
              step={100}
              value={settings.fadeMs}
              onChange={(event) => update({ fadeMs: Number(event.target.value) })}
            />
          </label>
          {settings.fadeMs && kind === 'gif' ? (
            <p className="hint">
              {L(
                'A fade makes a GIF much larger. WebP copes better.',
                'इससे GIF बहुत बड़ी हो जाती है। WebP में कम फ़र्क पड़ता है।',
              )}
            </p>
          ) : null}
          <label className="field">
            <span>{L('Repeat', 'दोहराना')}</span>
            <select value={settings.plays} onChange={(event) => update({ plays: Number(event.target.value) })}>
              {playChoices.map((n) => (
                <option key={n} value={n}>
                  {playsLabel(n, language)}
                </option>
              ))}
            </select>
          </label>

          <Captions
            captions={captions}
            onChange={setCaptions}
            count={Math.max(1, items.length)}
            most={MAX_FRAMES}
            look={settings}
            onLook={update}
          />

          <h2>{L('Size', 'आकार')}</h2>
          <div className="gifm-pair">
            <WholeInput
              label={L('Width in pixels', 'चौड़ाई, पिक्सेल में')}
              value={settings.width}
              min={16}
              max={GIF_MAX_EDGE}
              onChange={(width) => update({ width })}
            />
            <label className="field">
              <span>{L('Shape', 'आकृति')}</span>
              <select value={settings.shape} onChange={(event) => update({ shape: event.target.value as GifShape })}>
                <option value="first">{L('Like the first picture', 'पहली तस्वीर जैसी')}</option>
                <option value="1:1">{L('Square', 'चौकोर')}</option>
                <option value="4:3">4 : 3</option>
                <option value="3:4">3 : 4</option>
                <option value="16:9">16 : 9</option>
                <option value="9:16">9 : 16</option>
              </select>
            </label>
          </div>
          <Segmented
            label={L('Pictures of another shape', 'दूसरी आकृति की तस्वीरें')}
            value={settings.fit}
            onChange={(fit) => update({ fit })}
            block
            options={[
              { value: 'fit', label: L('Show whole', 'पूरी दिखे') },
              { value: 'fill', label: L('Fill and crop', 'भरें और काटें') },
            ]}
          />
          <label className="row gifm-tick">
            <input
              type="checkbox"
              checked={settings.transparent}
              onChange={(event) => update({ transparent: event.target.checked })}
            />
            <span>{L('Keep see-through parts', 'पारदर्शी हिस्से वैसे ही रहें')}</span>
          </label>
          {settings.transparent ? (
            kind === 'gif' ? (
              <p className="hint">
                {L(
                  'In a GIF a pixel is either see-through or solid, so soft edges turn hard.',
                  'GIF में हर बिंदु या तो पारदर्शी होता है या ठोस, इसलिए नरम किनारे कड़े हो जाते हैं।',
                )}
              </p>
            ) : null
          ) : (
            <HexInput
              label={L('Background', 'पृष्ठभूमि')}
              value={settings.background}
              onChange={(background) => update({ background })}
            />
          )}
          {estimate !== null && making === null ? (
            <p className="hint" role="status">
              {L(`About ${formatBytes(estimate)}`, `लगभग ${formatBytes(estimate)}`)}
            </p>
          ) : null}
          <SaveBar panel>{actions}</SaveBar>
        </aside>
      </div>
      <SaveBar>{actions}</SaveBar>
    </>
  )
}
