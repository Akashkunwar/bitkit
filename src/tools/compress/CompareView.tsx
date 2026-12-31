import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { Dialog } from '../../components/Dialog'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { formatBytes } from '../../lib/format'
import type { CompressResult } from '../../lib/image/compress'
import type { DrawRect } from '../../lib/image/size'
import { usePreviewUrl } from '../../lib/image/usePreviewUrl'
import { useI18n } from '../../lib/i18n'

type Zoom = 'fit' | '1' | '2' | '4'

/** Where the whole original goes so that the part that was used lies exactly under the result, in percent. */
function originalPlace(rect: DrawRect, source: { width: number; height: number }): CSSProperties {
  const across = rect.dw / rect.sw / rect.width
  const down = rect.dh / rect.sh / rect.height
  return {
    left: `${(rect.dx / rect.width - rect.sx * across) * 100}%`,
    top: `${(rect.dy / rect.height - rect.sy * down) * 100}%`,
    width: `${source.width * across * 100}%`,
    height: `${source.height * down * 100}%`,
  }
}

/** Both pictures in one place, at one zoom, with a line to pull between them. */
export function CompareView({
  file,
  result,
  onClose,
}: {
  file: File
  result: CompressResult & { url: string }
  onClose: () => void
}) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { url, failed } = usePreviewUrl(file)
  const [zoom, setZoom] = useState<Zoom>('fit')
  const [cut, setCut] = useState(50)
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  /** The spot in the middle, kept there while the zoom changes. */
  const middle = useRef({ x: 0.5, y: 0.5 })
  const pulling = useRef(false)

  // The line belongs to the window and the pictures scroll under it, so the edge moves with the scroll.
  const place = useCallback(() => {
    const [view, sheet] = [box.current, stage.current]
    if (!view || !sheet) return
    const line = view.scrollLeft + (view.clientWidth * cut) / 100 - sheet.offsetLeft
    sheet.style.setProperty('--cmp-edge', `${Math.max(0, line)}px`)
  }, [cut])

  useLayoutEffect(place)

  useLayoutEffect(() => {
    const view = box.current
    if (!view) return
    view.scrollLeft = middle.current.x * view.scrollWidth - view.clientWidth / 2
    view.scrollTop = middle.current.y * view.scrollHeight - view.clientHeight / 2
  }, [zoom])

  useEffect(() => {
    const view = box.current
    if (!view || typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(place)
    watch.observe(view)
    return () => watch.disconnect()
  }, [place])

  const onScroll = () => {
    const view = box.current!
    middle.current = {
      x: (view.scrollLeft + view.clientWidth / 2) / view.scrollWidth,
      y: (view.scrollTop + view.clientHeight / 2) / view.scrollHeight,
    }
    place()
  }

  const pull = (x: number) => {
    const area = box.current!.getBoundingClientRect()
    setCut(Math.round(Math.max(0, Math.min(1, (x - area.left) / area.width)) * 100))
  }

  // The picture used for the screen can be smaller than the photo, but its shape is the same.
  const rect = result.rect
  const whole = natural && rect ? { width: rect.sx * 2 + rect.sw, height: rect.sy * 2 + rect.sh } : natural
  const pixels = zoom === 'fit' ? undefined : result.width * Number(zoom)

  return (
    <Dialog title={L('Before and after', 'पहले और बाद में')} onClose={onClose} className="cmp-dialog">
      {failed ? (
        <ErrorText>
          {L('The original cannot be shown in this browser.', 'यह ब्राउज़र मूल तस्वीर नहीं दिखा सकता।')}
        </ErrorText>
      ) : null}
      <div className="cmp-sides">
        <p>
          <strong>{L('Before', 'पहले')}</strong> {formatBytes(file.size)}
          {whole ? ` · ${Math.round(whole.width)} × ${Math.round(whole.height)}` : ''}
        </p>
        <p>
          <strong>{L('After', 'बाद में')}</strong> {formatBytes(result.blob.size)} · {result.width} × {result.height}
        </p>
      </div>
      <div className="cmp-frame">
        <div
          ref={box}
          className="cmp-scroll"
          data-fit={zoom === 'fit'}
          onScroll={onScroll}
          tabIndex={zoom === 'fit' ? undefined : 0}
          role="group"
          aria-label={L('The two pictures', 'दोनों तस्वीरें')}
        >
          <div
            ref={stage}
            className="cmp-stage"
            data-sharp={zoom === '2' || zoom === '4'}
            style={{
              aspectRatio: `${result.width} / ${result.height}`,
              width: pixels ? `${pixels}px` : undefined,
              ['--cmp-ratio' as string]: result.width / result.height,
            }}
          >
            {url ? (
              <img
                className="cmp-before"
                src={url}
                alt={L('Before', 'पहले')}
                style={rect && whole ? originalPlace(rect, whole) : { inset: 0, width: '100%', height: '100%' }}
                onLoad={({ currentTarget: image }) =>
                  setNatural({ width: image.naturalWidth, height: image.naturalHeight })
                }
              />
            ) : null}
            <img className="cmp-after" src={result.url} alt={L('After', 'बाद में')} />
          </div>
        </div>
        <div
          className="cmp-line"
          style={{ left: `${cut}%` }}
          aria-hidden="true"
          onPointerDown={(event) => {
            pulling.current = true
            event.currentTarget.setPointerCapture(event.pointerId)
          }}
          onPointerMove={(event) => pulling.current && pull(event.clientX)}
          onPointerUp={() => (pulling.current = false)}
          onPointerCancel={() => (pulling.current = false)}
        >
          <span />
        </div>
      </div>
      <label className="cmp-range">
        <span className="visually-hidden">{L('Move the line', 'लाइन खिसकाएँ')}</span>
        <input
          type="range"
          min={0}
          max={100}
          value={cut}
          data-autofocus
          aria-valuetext={L(`${cut}% before`, `${cut}% पहले वाली`)}
          onChange={(event) => setCut(Number(event.target.value))}
        />
      </label>
      <Segmented
        className="cmp-four"
        label={L('Zoom', 'ज़ूम')}
        value={zoom}
        block
        options={[
          { value: 'fit', label: L('Fit', 'पूरी') },
          { value: '1', label: '100%' },
          { value: '2', label: '200%' },
          { value: '4', label: '400%' },
        ]}
        onChange={setZoom}
      />
    </Dialog>
  )
}
