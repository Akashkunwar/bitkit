import {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, Copy, FilePlus2, RotateCw, Trash2 } from 'lucide-react'
import { announce } from '../../lib/announce'
import type { PageState } from '../../lib/pdfEdit'
import { useI18n } from '../../lib/i18n'
import { useTouch } from '../../lib/useMedia'
import { Mark } from './Mark'
import { PageCanvas } from './PageCanvas'
import type { PageSource } from './types'
import { stripAxis, usePageDrag, type PageDrag } from './usePageDrag'
import { usePageView } from './usePageView'

const THUMB = 92
/** A long file fills the strip this many pages at a time, so that opening it never holds up the screen. */
const BATCH = 40

type ThumbProps = { page: PageState; source: PageSource }

function Thumb({ page, source, shape, onShape }: ThumbProps & { shape: number; onShape: (shape: number) => void }) {
  const view = usePageView(source, page.rotation)
  const [shown, setShown] = useState(view)
  useEffect(() => {
    if (!view) return
    setShown(view)
    onShape(view.viewport.height / view.viewport.width)
  }, [view, onShape])
  if (!shown) return <span className="pdf-thumb-page" style={{ width: THUMB, height: THUMB * shape }} />
  const { width, height } = shown.viewport
  return (
    <span className="pdf-thumb-page" style={{ width: THUMB, height: (THUMB * height) / width }}>
      <PageCanvas view={shown} width={THUMB} once />
      {view && page.annotations.length ? (
        <svg viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
          {page.annotations.map((ann) => (
            <Mark key={ann.id} ann={ann} />
          ))}
        </svg>
      ) : null}
    </span>
  )
}

/**
 * Drawn only while it is near, or a long file would draw hundreds of pages at
 * once, and a phone would run out of memory after scrolling through them.
 */
function LazyThumb({ page, source, list }: ThumbProps & { list: RefObject<HTMLElement | null> }) {
  const [near, setNear] = useState(false)
  const [shape, setShape] = useState(1.41)
  const place = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const node = place.current
    if (!node) return
    let wait = 0
    const observer = new IntersectionObserver(
      (entries) => {
        const inside = entries[entries.length - 1].isIntersecting
        window.clearTimeout(wait)
        // Pages that only fly past while someone scrolls are not worth drawing.
        if (inside) wait = window.setTimeout(() => setNear(true), 60)
        else setNear(false)
      },
      { root: list.current, rootMargin: '500px' },
    )
    observer.observe(node)
    return () => {
      window.clearTimeout(wait)
      observer.disconnect()
    }
  }, [list])
  return (
    <span ref={place}>
      {near ? (
        <Thumb page={page} source={source} shape={shape} onShape={setShape} />
      ) : (
        <span className="pdf-thumb-page" style={{ width: THUMB, height: THUMB * shape }} />
      )}
    </span>
  )
}

/** The page under the finger or the mouse while it is carried. */
function Carried({ drag, label }: { drag: PageDrag; label: string }) {
  const { picture } = drag
  return createPortal(
    <div
      className="pdf-carried"
      data-bin={drag.onBin || undefined}
      style={{ transform: `translate(${drag.x}px, ${drag.y}px)` }}
      aria-hidden="true"
    >
      {picture ? (
        <canvas
          width={picture.width}
          height={picture.height}
          ref={(node) => {
            if (node && picture.width) node.getContext('2d')?.drawImage(picture, 0, 0)
          }}
        />
      ) : null}
      <span>{label}</span>
    </div>,
    document.body,
  )
}

type StripPageProps = {
  page: PageState
  index: number
  /** Where to draw it from. Two plain values, so that a page nobody touched is not drawn again. */
  doc: PageSource['doc'] | undefined
  from: number | undefined
  active: boolean
  dragging: boolean
  axis: 'x' | 'y'
  drop: 'before' | 'after' | undefined
  list: RefObject<HTMLElement | null>
  onSelect: (id: string) => void
  onPointerDown: (event: PointerEvent<HTMLElement>, id: string) => void
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, id: string, index: number) => void
}

/** One page in the strip. Each mark drawn on the big page changes one of these, not all of them. */
const StripPage = memo(function StripPage({
  page,
  index,
  doc,
  from,
  active,
  dragging,
  axis,
  drop,
  list,
  onSelect,
  onPointerDown,
  onKeyDown,
}: StripPageProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const count = page.annotations.length + (page.edits?.length ?? 0)
  return (
    <button
      type="button"
      className="pdf-thumb"
      data-active={active}
      data-dragging={dragging || undefined}
      data-axis={axis}
      data-drop={drop}
      aria-current={active ? 'page' : undefined}
      aria-label={
        L(`Page ${index + 1}`, `पेज ${index + 1}`) +
        (count ? L(`, ${count} change${count === 1 ? '' : 's'}`, `, ${count} बदलाव`) : '')
      }
      aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
      title={L(
        'Drag to change the order, or drop on the bin to delete. Alt and an arrow key move it too.',
        'क्रम बदलने के लिए खींचें, या हटाने के लिए कूड़ेदान पर छोड़ें। Alt और तीर वाली कुंजी से भी खिसकता है।',
      )}
      onClick={() => onSelect(page.id)}
      onPointerDown={(event) => onPointerDown(event, page.id)}
      onKeyDown={(event) => onKeyDown(event, page.id, index)}
    >
      <span className="pdf-grip" aria-hidden="true" />
      {doc && from !== undefined ? <LazyThumb page={page} source={{ doc, index: from }} list={list} /> : null}
      <span className="tool-index">
        {index + 1}
        {count ? <span className="pdf-thumb-count">{count}</span> : null}
      </span>
    </button>
  )
})

/** How many pages of the strip are on the screen's list so far. Always as far as the chosen one. */
function useBatches(total: number, needed: number): number {
  const [ready, setReady] = useState(BATCH)
  const shown = Math.min(total, Math.max(ready, needed))
  useEffect(() => {
    if (shown >= total) return
    // A timer and not a frame: a tab in the background gets no frames.
    const timer = window.setTimeout(() => setReady(shown + BATCH), 0)
    return () => window.clearTimeout(timer)
  }, [shown, total])
  return shown
}

type Props = {
  pages: PageState[]
  selectedId: string | null
  sourceOf: (page: PageState) => PageSource | null
  onSelect: (id: string) => void
  /** Puts the page before the one now at `index`. */
  onPlace: (id: string, index: number) => void
  onRemove: (id: string) => void
  onRotate: (id: string) => void
  onDuplicate: (id: string) => void
  /** Left out while the file is being saved. */
  onAdd?: () => void
}

/** The strip of pages: pick, reorder, turn, copy and delete. */
export function PageList({
  pages,
  selectedId,
  sourceOf,
  onSelect,
  onPlace,
  onRemove,
  onRotate,
  onDuplicate,
  onAdd,
}: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const touch = useTouch()
  const listRef = useRef<HTMLDivElement>(null)
  const binRef = useRef<HTMLButtonElement>(null)
  const at = pages.findIndex((page) => page.id === selectedId)
  const selected = pages[at]
  const shown = useBatches(pages.length, at + 1)

  // Turning pages in the bar above the page can move past the end of the strip.
  useEffect(() => {
    const list = listRef.current
    const thumb = list?.querySelector<HTMLElement>('[data-active="true"]')
    if (!list || !thumb) return
    const [outer, inner] = [list.getBoundingClientRect(), thumb.getBoundingClientRect()]
    if (inner.left < outer.left) list.scrollLeft -= outer.left - inner.left + 8
    else if (inner.right > outer.right) list.scrollLeft += inner.right - outer.right + 8
    if (inner.top < outer.top) list.scrollTop -= outer.top - inner.top + 8
    else if (inner.bottom > outer.bottom) list.scrollTop += inner.bottom - outer.bottom + 8
  }, [selectedId, at])

  /** Puts a page before the one now at `index`, and says where it went. */
  const place = (id: string, index: number) => {
    const from = pages.findIndex((page) => page.id === id)
    const to = Math.max(0, Math.min(index > from ? index - 1 : index, pages.length - 1))
    if (from < 0 || to === from) return
    onPlace(id, index)
    announce(L(`Page ${from + 1} is now page ${to + 1}`, `पेज ${from + 1} अब पेज ${to + 1} है`))
  }
  const { drag, onPointerDown } = usePageDrag({
    list: listRef,
    bin: binRef,
    canRemove: pages.length > 1,
    onStart: onSelect,
    onPlace: place,
    onRemove,
  })
  const axis = drag && listRef.current ? stripAxis(listRef.current) : 'y'

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, id: string, index: number) => {
    if (!event.altKey || event.ctrlKey || event.metaKey) return
    const goal = {
      ArrowLeft: index - 1,
      ArrowUp: index - 1,
      ArrowRight: index + 2,
      ArrowDown: index + 2,
      Home: 0,
      End: pages.length,
    }[event.key]
    if (goal === undefined) return
    event.preventDefault()
    const thumb = event.currentTarget
    onSelect(id)
    if (goal >= 0) place(id, goal)
    // Moving it in the page takes the keyboard away from it.
    window.requestAnimationFrame(() => thumb.focus())
  }

  // The same two functions for as long as the strip is there, or every page in it would be drawn again each time.
  const latest = useRef({ onSelect, onKeyDown })
  latest.current = { onSelect, onKeyDown }
  const select = useCallback((id: string) => latest.current.onSelect(id), [])
  const pressKey = useCallback<StripPageProps['onKeyDown']>(
    (event, id, index) => latest.current.onKeyDown(event, id, index),
    [],
  )
  const places = useMemo(
    () =>
      Array.from({ length: pages.length }, (_, index) => (
        <option key={index} value={index}>
          {index + 1}
        </option>
      )),
    [pages.length],
  )

  return (
    <aside className="panel pdf-pages" aria-label={L('Pages', 'पेज')}>
      <span className="field-label">{L('Pages', 'पेज')}</span>
      <div className="pdf-thumb-list" ref={listRef}>
        {pages.slice(0, shown).map((page, index) => {
          const source = sourceOf(page)
          return (
            <StripPage
              key={page.id}
              page={page}
              index={index}
              doc={source?.doc}
              from={source?.index}
              active={page.id === selectedId}
              dragging={drag?.id === page.id}
              axis={axis}
              drop={
                drag?.index === index
                  ? 'before'
                  : drag?.index === pages.length && index === pages.length - 1
                    ? 'after'
                    : undefined
              }
              list={listRef}
              onSelect={select}
              onPointerDown={onPointerDown}
              onKeyDown={pressKey}
            />
          )
        })}
      </div>
      <div className="row pdf-page-actions">
        <button
          type="button"
          className="icon-btn"
          disabled={at <= 0}
          onClick={() => selected && place(selected.id, at - 1)}
          title={L('Move page up', 'पेज ऊपर ले जाएँ')}
          aria-label={L('Move page up', 'पेज ऊपर ले जाएँ')}
        >
          <ArrowUp size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={at < 0 || at >= pages.length - 1}
          onClick={() => selected && place(selected.id, at + 2)}
          title={L('Move page down', 'पेज नीचे ले जाएँ')}
          aria-label={L('Move page down', 'पेज नीचे ले जाएँ')}
        >
          <ArrowDown size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={!selected}
          title={L('Turn the page right', 'पेज दाईं ओर घुमाएँ')}
          aria-label={L('Rotate page', 'पेज घुमाएँ')}
          onClick={() => selected && onRotate(selected.id)}
        >
          <RotateCw size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={!selected}
          title={L('Duplicate page', 'पेज की कॉपी बनाएँ')}
          aria-label={L('Duplicate page', 'पेज की कॉपी बनाएँ')}
          onClick={() => selected && onDuplicate(selected.id)}
        >
          <Copy size={17} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="icon-btn"
          disabled={pages.length <= 1 || !selected}
          title={L('Delete page, or drop a page here', 'पेज हटाएँ, या पेज को यहाँ छोड़ें')}
          aria-label={L('Delete page', 'पेज हटाएँ')}
          ref={binRef}
          data-hot={drag?.onBin || undefined}
          onClick={() => selected && onRemove(selected.id)}
        >
          <Trash2 size={17} aria-hidden="true" />
        </button>
        {selected && pages.length > 1 ? (
          <label className="pdf-place">
            <span>{L('Place', 'जगह')}</span>
            <select
              className="text-input"
              value={at}
              aria-label={L(`Move page ${at + 1} to place`, `पेज ${at + 1} को इस जगह ले जाएँ`)}
              onChange={(event) => {
                const to = Number(event.target.value)
                place(selected.id, to > at ? to + 1 : to)
              }}
            >
              {places}
            </select>
          </label>
        ) : null}
      </div>
      <button type="button" className="btn pdf-add-pages" disabled={!onAdd} onClick={onAdd}>
        <FilePlus2 size={16} aria-hidden="true" /> {L('Add pages', 'पेज जोड़ें')}
      </button>
      {pages.length > 1 ? (
        <p className="hint pdf-drag-hint">
          {touch
            ? L(
                'Hold a page for a moment, then drag it to its place or onto the bin.',
                'पेज को थोड़ी देर दबाए रखें, फिर खींचकर उसकी जगह या कूड़ेदान पर छोड़ें।',
              )
            : L(
                'Drag a page to move it, or drop it on the bin.',
                'पेज को खींचकर जगह बदलें, या हटाने के लिए उसे कूड़ेदान पर छोड़ें।',
              )}
        </p>
      ) : null}
      {drag ? (
        <Carried
          drag={drag}
          label={L(
            `Page ${pages.findIndex((page) => page.id === drag.id) + 1}`,
            `पेज ${pages.findIndex((page) => page.id === drag.id) + 1}`,
          )}
        />
      ) : null}
    </aside>
  )
}
