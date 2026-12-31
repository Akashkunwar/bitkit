import { useEffect, useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { NumberSlider } from '../../components/NumberSlider'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendMade } from '../../components/SendMade'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import type { OpenPicture } from '../../lib/image/useOpenPicture'
import { blobBytes, encodeCanvas, nextFrame, zipBlob } from '../../lib/imagePixels'
import { gridTiles, tileName, type GridSpec, type Tile } from '../../lib/sheets'

const PREVIEW_MAX = 900
const TILE_LIMIT = 1000

/** Cuts a picture into tiles of its own pixels: so many rows and columns, or tiles of one size. */
export function TilesPanel({ picture }: { picture: OpenPicture }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [by, setBy] = useState<'count' | 'tile'>('count')
  const [rows, setRows] = useState(3)
  const [cols, setCols] = useState(3)
  const [tileW, setTileW] = useState(512)
  const [tileH, setTileH] = useState(512)
  const [overlap, setOverlap] = useState(0)
  const [format, setFormat] = useState<'png' | 'jpeg'>('png')
  const [at, setAt] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const stopped = useRef(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  const spec = useMemo<GridSpec>(
    () => (by === 'count' ? { mode: 'count', rows, cols } : { mode: 'tile', tileW, tileH }),
    [by, rows, cols, tileW, tileH],
  )
  const tiles = useMemo(() => gridTiles(picture.width, picture.height, spec, overlap), [picture, spec, overlap])
  const tooMany = tiles.length > TILE_LIMIT

  useEffect(() => {
    setSaved(null)
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    const scale = Math.min(1, PREVIEW_MAX / Math.max(picture.width, picture.height))
    canvas.width = Math.max(1, Math.round(picture.width * scale))
    canvas.height = Math.max(1, Math.round(picture.height * scale))
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(picture.canvas, 0, 0, canvas.width, canvas.height)
    if (tooMany) return
    // Cut lines without overlap, so the grid itself is clear.
    const lines = gridTiles(picture.width, picture.height, spec, 0)
    ctx.lineWidth = Math.max(1, Math.round(canvas.width / 500))
    for (const pass of [
      { color: 'rgba(0,0,0,0.65)', dash: [] as number[] },
      { color: 'rgba(255,255,255,0.95)', dash: [6, 6] },
    ]) {
      ctx.strokeStyle = pass.color
      ctx.setLineDash(pass.dash)
      ctx.beginPath()
      for (const tile of lines) {
        if (tile.col > 1) {
          ctx.moveTo(tile.x * scale, tile.y * scale)
          ctx.lineTo(tile.x * scale, (tile.y + tile.h) * scale)
        }
        if (tile.row > 1) {
          ctx.moveTo(tile.x * scale, tile.y * scale)
          ctx.lineTo((tile.x + tile.w) * scale, tile.y * scale)
        }
      }
      ctx.stroke()
    }
    ctx.setLineDash([])
    if (overlap <= 0) return
    ctx.fillStyle = 'rgba(255,170,0,0.18)'
    for (const tile of tiles) {
      if (tile.col > 1) ctx.fillRect(tile.x * scale, tile.y * scale, overlap * 2 * scale, tile.h * scale)
      if (tile.row > 1) ctx.fillRect(tile.x * scale, tile.y * scale, tile.w * scale, overlap * 2 * scale)
    }
  }, [picture, spec, tiles, tooMany, overlap])

  const mime = format === 'png' ? 'image/png' : 'image/jpeg'
  const nameOf = (tile: Tile) => tileName(`${picture.name}.x`, tile.row, tile.col, format === 'png' ? 'png' : 'jpg')

  const cut = async (): Promise<File[] | null> => {
    if (tooMany) return null
    stopped.current = false
    const files: File[] = []
    const canvas = document.createElement('canvas')
    try {
      for (const [index, tile] of tiles.entries()) {
        if (index % 4 === 0) {
          setAt(index)
          await nextFrame()
        }
        if (stopped.current) return null
        canvas.width = tile.w
        canvas.height = tile.h
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas is unavailable in this browser.')
        ctx.drawImage(picture.canvas, tile.x, tile.y, tile.w, tile.h, 0, 0, tile.w, tile.h)
        files.push(new File([await encodeCanvas(canvas, mime, 0.92)], nameOf(tile), { type: mime }))
      }
      return files
    } finally {
      setAt(null)
    }
  }

  const download = async () => {
    setError(null)
    setSaved(null)
    try {
      const files = await cut()
      if (!files) return
      const zip = zipBlob(
        await Promise.all(files.map(async (file) => ({ name: file.name, data: await blobBytes(file) }))),
      )
      const name = await downloadNamed(zip, `${picture.name}-tiles.zip`)
      if (name)
        setSaved(
          L(
            `Saved ${files.length} tiles in ${name}, ${formatBytes(zip.size)}.`,
            `${name} में ${files.length} टुकड़े सेव हुए, ${formatBytes(zip.size)}।`,
          ),
        )
    } catch {
      setError(L('The tiles could not be made. Try again.', 'टुकड़े नहीं बन सके। फिर कोशिश करें।'))
    }
  }

  const first = tiles[0]
  const buttons = (
    <button
      type="button"
      className="btn btn-primary btn-block"
      disabled={tooMany || at !== null}
      onClick={() => void download()}
    >
      <Download size={16} aria-hidden="true" />
      {L('Download tiles (ZIP)', 'टुकड़े डाउनलोड करें (ZIP)')}
    </button>
  )

  return (
    <>
      <div className="split">
        <section className="panel stack">
          <div className="preview-frame sht-stage">
            <canvas
              ref={canvasRef}
              role="img"
              aria-label={L(
                `The picture with lines for ${tiles.length} tiles`,
                `${tiles.length} टुकड़ों की लकीरों वाली तस्वीर`,
              )}
            />
          </div>
        </section>
        <aside className="panel stack">
          <Segmented
            label={L('Cut by', 'कैसे काटें')}
            value={by}
            onChange={setBy}
            block
            options={[
              { value: 'count', label: L('Rows and columns', 'पंक्तियाँ और कॉलम') },
              { value: 'tile', label: L('Tile size', 'टुकड़े का आकार') },
            ]}
          />
          {by === 'count' ? (
            <>
              <NumberSlider
                label={L('Rows', 'पंक्तियाँ')}
                value={rows}
                min={1}
                max={20}
                typedMax={100}
                onChange={(value) => setRows(Math.max(1, value))}
              />
              <NumberSlider
                label={L('Columns', 'कॉलम')}
                value={cols}
                min={1}
                max={20}
                typedMax={100}
                onChange={(value) => setCols(Math.max(1, value))}
              />
            </>
          ) : (
            <>
              <NumberSlider
                label={L('Tile width', 'टुकड़े की चौड़ाई')}
                value={tileW}
                min={16}
                max={Math.max(16, picture.width)}
                suffix="px"
                onChange={(value) => setTileW(Math.max(1, value))}
              />
              <NumberSlider
                label={L('Tile height', 'टुकड़े की ऊँचाई')}
                value={tileH}
                min={16}
                max={Math.max(16, picture.height)}
                suffix="px"
                onChange={(value) => setTileH(Math.max(1, value))}
              />
            </>
          )}
          <NumberSlider
            label={L('Overlap', 'ओवरलैप')}
            value={overlap}
            min={0}
            max={200}
            suffix="px"
            onChange={(value) => setOverlap(Math.max(0, value))}
          />
          <p className="hint">
            {L(
              `${tiles.length} tiles, the first ${first.w} × ${first.h}px. Named by row and column, like `,
              `${tiles.length} टुकड़े, पहला ${first.w} × ${first.h}px। नाम पंक्ति और कॉलम से, जैसे `,
            )}
            <code>{nameOf(first)}</code>.
            {overlap > 0
              ? L(
                  ' Overlap repeats that many pixels from each neighbour.',
                  ' ओवरलैप में हर पड़ोसी टुकड़े से इतने पिक्सेल दोहराए जाते हैं।',
                )
              : ''}
          </p>
          {tooMany ? (
            <ErrorText report={false}>
              {L(
                `That is more than ${TILE_LIMIT} tiles. Use bigger tiles.`,
                `यह ${TILE_LIMIT} से ज़्यादा टुकड़े हैं। बड़े टुकड़े चुनें।`,
              )}
            </ErrorText>
          ) : null}
          <Segmented
            label={L('Save as', 'फ़ॉर्मैट')}
            value={format}
            onChange={setFormat}
            block
            options={[
              { value: 'png', label: 'PNG' },
              { value: 'jpeg', label: 'JPG' },
            ]}
          />
          {at !== null ? (
            <JobProgress
              label={L(`Cutting ${at + 1} of ${tiles.length}`, `${tiles.length} में से ${at + 1} कट रहा है`)}
              value={at / tiles.length}
              onStop={() => (stopped.current = true)}
            />
          ) : null}
          <ErrorText>{error}</ErrorText>
          <StatusText>{saved}</StatusText>
          <SendMade from="carousel" name={nameOf(first)} type={mime} count={tiles.length} make={tooMany ? null : cut} />
          <SaveBar panel>{buttons}</SaveBar>
        </aside>
      </div>
      <SaveBar>{buttons}</SaveBar>
    </>
  )
}
