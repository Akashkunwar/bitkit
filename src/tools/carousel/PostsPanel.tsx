import { useMemo, useRef, useState } from 'react'
import { Download, RotateCcw } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { HexInput } from '../../components/HexInput'
import { JobProgress } from '../../components/JobProgress'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendMade } from '../../components/SendMade'
import { StatusText } from '../../components/StatusText'
import {
  CAROUSEL_PRESETS,
  GRID_COLUMNS,
  GRID_SHAPES,
  MOST_PANELS,
  MOST_ROWS,
  drawTile,
  enlargement,
  planSplit,
  postingOrder,
  suggestPanels,
  suggestRows,
  type SplitTile,
} from '../../lib/carousel'
import type { FitMode } from '../../lib/deviceMock'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import type { OpenPicture } from '../../lib/image/useOpenPicture'
import { blobBytes, encodeCanvas, nextFrame, zipBlob } from '../../lib/imagePixels'
import { isColour } from '../../lib/prefs'
import { within } from '../../lib/shareLink'
import { useRemembered } from '../../lib/useRemembered'
import { SplitPreview } from './SplitPreview'

const clamp = (n: number) => Math.max(-100, Math.min(100, n))

/** A carousel to swipe through, or a grid of posts across a profile. */
export function PostsPanel({ kind, picture }: { kind: 'grid' | 'carousel'; picture: OpenPicture }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const grid = kind === 'grid'
  const shapes = grid ? GRID_SHAPES : CAROUSEL_PRESETS
  const [shapeId, setShapeId] = useState(shapes[0].id)
  const shape = shapes.find((item) => item.id === shapeId) ?? shapes[0]
  /** Null follows the shape of the picture. */
  const [chosen, setChosen] = useState<number | null>(null)
  const [overlap, setOverlap] = useState(0)
  const [fit, setFit] = useState<FitMode>('cover')
  const [posX, setPosX] = useState(0)
  const [posY, setPosY] = useState(0)
  const [zoom, setZoom] = useState(100)
  const [background, setBackground] = useState('#ffffff')
  const [numbered, setNumbered] = useState(false)
  const [format, setFormat] = useState<'jpeg' | 'png'>('jpeg')
  const [at, setAt] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const stopped = useRef(false)

  const suggested = grid
    ? suggestRows(picture.width, picture.height, shape)
    : Math.max(2, suggestPanels(picture.width, picture.height, shape))
  const count = chosen ?? suggested

  useRemembered(`carousel:${kind}`, {
    shape: [shapeId, setShapeId, shapes.map((item) => item.id)],
    overlap: [overlap, setOverlap, within(0, 200)],
    fit: [fit, setFit, ['cover', 'contain']],
    background: [background, setBackground, isColour],
    numbered: [numbered, setNumbered],
    format: [format, setFormat, ['jpeg', 'png']],
  })

  const plan = useMemo(
    () =>
      planSplit(picture, {
        cols: grid ? GRID_COLUMNS : count,
        rows: grid ? count : 1,
        shape,
        overlap: grid ? 0 : overlap,
        fit,
        posX: posX / 100,
        posY: posY / 100,
        zoom: zoom / 100,
      }),
    [picture, grid, count, shape, overlap, fit, posX, posY, zoom],
  )
  /** In the order they have to be posted. */
  const order = useMemo(() => (grid ? postingOrder(plan.tiles) : plan.tiles), [grid, plan])
  const marks = useMemo(() => {
    if (!grid) return undefined
    const list: number[] = []
    order.forEach((tile, index) => (list[tile.index] = index + 1))
    return list
  }, [grid, order])

  const mime = format === 'png' ? 'image/png' : 'image/jpeg'
  const total = order.length
  const nameOf = (place: number) =>
    `${picture.name}-${grid ? 'post' : 'slide'}-${String(place + 1).padStart(2, '0')}.${format === 'png' ? 'png' : 'jpg'}`

  const draw = async (tile: SplitTile, place: number): Promise<File> => {
    const canvas = document.createElement('canvas')
    const label = numbered && !grid ? `${place + 1}/${total}` : undefined
    drawTile(canvas, picture.canvas, plan, tile, background, label)
    return new File([await encodeCanvas(canvas, mime, 0.93)], nameOf(place), { type: mime })
  }

  const cut = async (): Promise<File[] | null> => {
    stopped.current = false
    const files: File[] = []
    try {
      for (const [place, tile] of order.entries()) {
        setAt(place)
        await nextFrame()
        if (stopped.current) return null
        files.push(await draw(tile, place))
      }
      return files
    } finally {
      setAt(null)
    }
  }

  const failed = () => setError(L('The pieces could not be made. Try again.', 'हिस्से नहीं बन सके। फिर कोशिश करें।'))

  const downloadAll = async () => {
    setError(null)
    setSaved(null)
    try {
      const files = await cut()
      if (!files) return
      const zip = zipBlob(
        await Promise.all(files.map(async (file) => ({ name: file.name, data: await blobBytes(file) }))),
      )
      const name = await downloadNamed(zip, `${picture.name}-${grid ? 'grid' : 'carousel'}.zip`)
      if (name)
        setSaved(
          L(
            `Saved ${files.length} pictures in ${name}, ${formatBytes(zip.size)}.`,
            `${name} में ${files.length} तस्वीरें सेव हुईं, ${formatBytes(zip.size)}।`,
          ),
        )
    } catch {
      failed()
    }
  }

  const downloadOne = async (place: number) => {
    setError(null)
    try {
      const file = await draw(order[place], place)
      await downloadNamed(file, file.name)
    } catch {
      failed()
    }
  }

  const larger = enlargement(plan, picture)
  const roomX = Math.abs(plan.image.w - plan.width) > 1
  const roomY = Math.abs(plan.image.h - plan.height) > 1
  const moved = posX || posY || zoom !== 100

  const buttons = (
    <button
      type="button"
      className="btn btn-primary btn-block"
      disabled={at !== null}
      onClick={() => void downloadAll()}
    >
      <Download size={16} aria-hidden="true" />
      {L(`Download all ${total} (ZIP)`, `सभी ${total} डाउनलोड करें (ZIP)`)}
    </button>
  )

  return (
    <>
      <div className="split">
        <section className="panel stack">
          <SplitPreview
            picture={picture.canvas}
            plan={plan}
            background={background}
            marks={marks}
            label={
              grid
                ? L(`The picture cut into ${total} posts`, `${total} पोस्ट में कटी तस्वीर`)
                : L(`The picture cut into ${total} slides`, `${total} स्लाइड में कटी तस्वीर`)
            }
            onPull={(dx, dy) => {
              setPosX((x) => clamp(x + dx * 100))
              setPosY((y) => clamp(y + dy * 100))
            }}
          />
          <p className="hint">
            {grid
              ? L(
                  'Post them in the order of the numbers. Number 1 goes first, because each new post pushes the others along. The numbers are not in the files.',
                  'इन्हें नंबर के क्रम में पोस्ट करें। नंबर 1 सबसे पहले, क्योंकि हर नई पोस्ट बाकी को आगे खिसकाती है। नंबर फ़ाइलों में नहीं आते।',
                )
              : L('Add them to one post from left to right.', 'इन्हें बाएँ से दाएँ एक ही पोस्ट में जोड़ें।')}
          </p>
          {larger > 1.25 ? (
            <p className="banner warn">
              {L(
                `This picture is small for ${total} posts and is made ${larger.toFixed(1)} times larger, so it may look soft.`,
                `यह तस्वीर ${total} पोस्ट के लिए छोटी है और ${larger.toFixed(1)} गुना बड़ी की जाती है, इसलिए थोड़ी धुंधली दिख सकती है।`,
              )}
            </p>
          ) : null}
          <details>
            <summary>{L('Save them one at a time', 'एक-एक करके सेव करें')}</summary>
            <div className="split-one">
              {order.map((tile, place) => (
                <button key={tile.index} type="button" className="btn" onClick={() => void downloadOne(place)}>
                  <Download size={15} aria-hidden="true" />
                  <span className="visually-hidden">
                    {grid ? L('Download post', 'डाउनलोड करें: पोस्ट') : L('Download slide', 'डाउनलोड करें: स्लाइड')}
                  </span>
                  {place + 1}
                </button>
              ))}
            </div>
          </details>
        </section>
        <aside className="panel stack">
          <label className="field">
            <span>
              {grid ? L('Shape of each post', 'हर पोस्ट का आकार') : L('Shape of each slide', 'हर स्लाइड का आकार')}
            </span>
            <select className="text-input" value={shape.id} onChange={(event) => setShapeId(event.target.value)}>
              {shapes.map((item) => (
                <option key={item.id} value={item.id}>
                  {L(item.en, item.hi)} · {item.width} × {item.height}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              {grid
                ? L(`Rows of three · ${count} (${total} posts)`, `तीन-तीन की पंक्तियाँ · ${count} (${total} पोस्ट)`)
                : L(`Slides · ${count}`, `स्लाइड · ${count}`)}
            </span>
            <input
              type="range"
              min={grid ? 1 : 2}
              max={grid ? MOST_ROWS : MOST_PANELS}
              value={count}
              onChange={(event) => setChosen(Number(event.target.value))}
            />
          </label>
          <Segmented
            label={L('Picture', 'तस्वीर')}
            value={fit}
            onChange={setFit}
            block
            options={[
              { value: 'cover', label: L('Fill', 'पूरा भरें') },
              { value: 'contain', label: L('Show all of it', 'पूरी दिखाएँ') },
            ]}
          />
          <label className="field">
            <span>
              {L('Zoom', 'ज़ूम')} · {zoom}%
            </span>
            <input
              type="range"
              min={100}
              max={300}
              step={5}
              value={zoom}
              onChange={(event) => setZoom(Number(event.target.value))}
            />
          </label>
          {roomX ? (
            <label className="field">
              <span>{L('Move left or right', 'बाएँ या दाएँ खिसकाएँ')}</span>
              <input
                type="range"
                min={-100}
                max={100}
                value={Math.round(posX)}
                onChange={(event) => setPosX(Number(event.target.value))}
              />
            </label>
          ) : null}
          {roomY ? (
            <label className="field">
              <span>{L('Move up or down', 'ऊपर या नीचे खिसकाएँ')}</span>
              <input
                type="range"
                min={-100}
                max={100}
                value={Math.round(posY)}
                onChange={(event) => setPosY(Number(event.target.value))}
              />
            </label>
          ) : null}
          {moved ? (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setPosX(0)
                setPosY(0)
                setZoom(100)
              }}
            >
              <RotateCcw size={15} aria-hidden="true" />
              {L('Back to the middle', 'वापस बीच में')}
            </button>
          ) : null}
          {fit === 'contain' ? (
            <HexInput label={L('Colour around it', 'आसपास का रंग')} value={background} onChange={setBackground} />
          ) : null}
          {grid ? null : (
            <>
              <label className="field">
                <span>{L(`Shared edge · ${overlap}px`, `साझा किनारा · ${overlap}px`)}</span>
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={5}
                  value={overlap}
                  onChange={(event) => setOverlap(Number(event.target.value))}
                />
                <span className="hint">
                  {L('Neighbouring slides both show this strip.', 'पास की दोनों स्लाइड में यह पट्टी दिखती है।')}
                </span>
              </label>
              <label className="split-check">
                <input type="checkbox" checked={numbered} onChange={(event) => setNumbered(event.target.checked)} />
                {L(`Write 1/${total} on each slide`, `हर स्लाइड पर 1/${total} लिखें`)}
              </label>
            </>
          )}
          <Segmented
            label={L('Save as', 'फ़ॉर्मैट')}
            value={format}
            onChange={setFormat}
            block
            options={[
              { value: 'jpeg', label: 'JPG' },
              { value: 'png', label: 'PNG' },
            ]}
          />
          {at !== null ? (
            <JobProgress
              label={L(`Cutting ${at + 1} of ${total}`, `${total} में से ${at + 1} कट रही है`)}
              value={at / total}
              onStop={() => (stopped.current = true)}
            />
          ) : null}
          <ErrorText>{error}</ErrorText>
          <StatusText>{saved}</StatusText>
          <SendMade from="carousel" name={nameOf(0)} type={mime} count={total} make={cut} />
          <SaveBar panel>{buttons}</SaveBar>
        </aside>
      </div>
      <SaveBar>{buttons}</SaveBar>
    </>
  )
}
