import { useEffect, useMemo, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import { DropZone } from '../../components/DropZone'
import { Segmented } from '../../components/Segmented'
import { NumberSlider } from '../../components/NumberSlider'
import { triggerDownload } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { CAPPED_HINT } from '../../lib/image/safeCanvas'
import { blobBytes, decodeToCanvas, encodeCanvas, nextFrame, zipBlob, type Decoded } from '../../lib/imagePixels'
import { gridTiles, tileName, type GridSpec } from '../../lib/sheets'

const PREVIEW_MAX = 900
const TILE_LIMIT = 1000

export function GridSplitPanel({ file, onFile }: { file: File | null; onFile: (file: File) => void }) {
  const [source, setSource] = useState<Decoded | null>(null)
  const [by, setBy] = useState<'count' | 'tile'>('count')
  const [rows, setRows] = useState(3)
  const [cols, setCols] = useState(3)
  const [tileW, setTileW] = useState(512)
  const [tileH, setTileH] = useState(512)
  const [overlap, setOverlap] = useState(0)
  const [format, setFormat] = useState<'png' | 'jpeg'>('png')
  const [busy, setBusy] = useState<string | null>(null)
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    if (!file) return
    let live = true
    setError(null)
    setSaved(null)
    decodeToCanvas(file)
      .then((d) => {
        if (!live) return
        setSource(d)
        setTileW((w) => Math.min(w, d.width))
        setTileH((h) => Math.min(h, d.height))
      })
      .catch((err: unknown) => {
        if (live) setError(err instanceof Error ? err.message : 'Could not read this image.')
      })
    return () => {
      live = false
    }
  }, [file])

  const spec = useMemo<GridSpec>(
    () => (by === 'count' ? { mode: 'count', rows, cols } : { mode: 'tile', tileW, tileH }),
    [by, rows, cols, tileW, tileH],
  )
  const tiles = useMemo(
    () => (source ? gridTiles(source.width, source.height, spec, overlap) : []),
    [source, spec, overlap],
  )
  const tooMany = tiles.length > TILE_LIMIT

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !source) return
    const scale = Math.min(1, PREVIEW_MAX / Math.max(source.width, source.height))
    canvas.width = Math.max(1, Math.round(source.width * scale))
    canvas.height = Math.max(1, Math.round(source.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source.canvas, 0, 0, canvas.width, canvas.height)
    if (tooMany) return
    // Cut lines without overlap, so the grid itself is clear.
    const lines = gridTiles(source.width, source.height, spec, 0)
    ctx.lineWidth = Math.max(1, Math.round(canvas.width / 500))
    for (const pass of [
      { color: 'rgba(0,0,0,0.65)', dash: [] as number[] },
      { color: 'rgba(255,255,255,0.95)', dash: [6, 6] },
    ]) {
      ctx.strokeStyle = pass.color
      ctx.setLineDash(pass.dash)
      ctx.beginPath()
      for (const t of lines) {
        if (t.col > 1) {
          ctx.moveTo(t.x * scale, t.y * scale)
          ctx.lineTo(t.x * scale, (t.y + t.h) * scale)
        }
        if (t.row > 1) {
          ctx.moveTo(t.x * scale, t.y * scale)
          ctx.lineTo((t.x + t.w) * scale, t.y * scale)
        }
      }
      ctx.stroke()
    }
    ctx.setLineDash([])
    if (overlap > 0) {
      ctx.fillStyle = 'rgba(255,170,0,0.18)'
      for (const t of tiles) {
        if (t.col > 1) ctx.fillRect(t.x * scale, t.y * scale, overlap * 2 * scale, t.h * scale)
        if (t.row > 1) ctx.fillRect(t.x * scale, t.y * scale, t.w * scale, overlap * 2 * scale)
      }
    }
    setSaved(null)
  }, [source, spec, tiles, tooMany, overlap])

  const download = async () => {
    if (!source || !file || tooMany) return
    setError(null)
    const mime = format === 'png' ? 'image/png' : 'image/jpeg'
    const ext = format === 'png' ? 'png' : 'jpg'
    try {
      const entries: { name: string; data: Uint8Array }[] = []
      const canvas = document.createElement('canvas')
      for (let i = 0; i < tiles.length; i += 1) {
        const t = tiles[i]
        setBusy(`Tile ${i + 1} of ${tiles.length}`)
        setProgress(i / tiles.length)
        canvas.width = t.w
        canvas.height = t.h
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Canvas is unavailable in this browser.')
        ctx.clearRect(0, 0, t.w, t.h)
        ctx.drawImage(source.canvas, t.x, t.y, t.w, t.h, 0, 0, t.w, t.h)
        const blob = await encodeCanvas(canvas, mime, 0.92)
        entries.push({ name: tileName(file.name, t.row, t.col, ext), data: await blobBytes(blob) })
        if (i % 4 === 3) await nextFrame()
      }
      setProgress(1)
      const zip = zipBlob(entries)
      const name = `${file.name.replace(/\.[^.]+$/, '') || 'image'}_tiles.zip`
      triggerDownload(zip, name)
      setSaved(`${name} · ${tiles.length} tiles · ${formatBytes(zip.size)}`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not cut the tiles.')
    } finally {
      setBusy(null)
    }
  }

  if (!file) {
    return (
      <DropZone
        accept="image/*"
        label="Drop one image to cut into a grid."
        hint="For a puzzle feed, a poster to print on several sheets, or tiles for a map."
        onFiles={(files) => files[0] && onFile(files[0])}
      />
    )
  }

  const first = tiles[0]

  return (
    <div className="split">
      <section className="panel">
        <div className="toolbar">
          <div className="toolbar-group">
            <strong>{file.name}</strong>
            {source ? (
              <span className="muted">
                · {source.width} × {source.height}px
              </span>
            ) : null}
          </div>
        </div>
        <div className="preview-frame sht-stage">
          {source ? (
            <canvas ref={canvasRef} role="img" aria-label={`Image with ${tiles.length} cut lines drawn`} />
          ) : (
            <span className="spinner" aria-label="Loading image" />
          )}
        </div>
        {source?.capped ? <p className="hint">{CAPPED_HINT}</p> : null}
        <div className="sht-more">
          <DropZone
            compact
            accept="image/*"
            label="Use another image"
            buttonLabel="Choose"
            onFiles={(f) => f[0] && onFile(f[0])}
          />
        </div>
      </section>
      <aside className="panel">
        <Segmented
          label="Cut by"
          value={by}
          onChange={setBy}
          block
          options={[
            { value: 'count', label: 'Rows × columns' },
            { value: 'tile', label: 'Tile size' },
          ]}
        />
        {by === 'count' ? (
          <>
            <NumberSlider
              label="Rows"
              value={rows}
              min={1}
              max={20}
              typedMax={100}
              onChange={(v) => setRows(Math.max(1, v))}
            />
            <NumberSlider
              label="Columns"
              value={cols}
              min={1}
              max={20}
              typedMax={100}
              onChange={(v) => setCols(Math.max(1, v))}
            />
          </>
        ) : (
          <>
            <NumberSlider
              label="Tile width"
              value={tileW}
              min={16}
              max={Math.max(16, source?.width ?? 2048)}
              suffix="px"
              onChange={(v) => setTileW(Math.max(1, v))}
            />
            <NumberSlider
              label="Tile height"
              value={tileH}
              min={16}
              max={Math.max(16, source?.height ?? 2048)}
              suffix="px"
              onChange={(v) => setTileH(Math.max(1, v))}
            />
          </>
        )}
        <NumberSlider
          label="Overlap"
          value={overlap}
          min={0}
          max={200}
          suffix="px"
          onChange={(v) => setOverlap(Math.max(0, v))}
        />
        <p className="hint">
          {tiles.length} tiles
          {first ? `, the first ${first.w} × ${first.h}px` : ''}. Named row by row, like{' '}
          <code>{tileName(file.name, 1, 1, format === 'png' ? 'png' : 'jpg')}</code>.
          {overlap > 0 ? ' Overlap repeats that many pixels from each neighbour.' : ''}
        </p>
        {tooMany ? <p className="status-bad">That is more than {TILE_LIMIT} tiles. Use bigger tiles.</p> : null}
        <Segmented
          label="Save tiles as"
          value={format}
          onChange={setFormat}
          block
          options={[
            { value: 'png', label: 'PNG' },
            { value: 'jpeg', label: 'JPEG' },
          ]}
        />
        <button
          type="button"
          className="btn btn-primary btn-block"
          disabled={!source || tooMany || !!busy}
          onClick={() => void download()}
        >
          <Download size={16} aria-hidden="true" />
          Download tiles (ZIP)
        </button>
        {busy ? (
          <div className="sht-progress" role="status">
            <span>{busy}</span>
            <div className="progress">
              <span style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        ) : null}
        {error ? (
          <p className="status-bad" role="alert">
            {error}
          </p>
        ) : null}
        {saved ? <p className="hint">{saved}</p> : null}
      </aside>
    </div>
  )
}
