import {
  memo,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, Image as ImageIcon, MoveHorizontal, RotateCw, Scissors } from 'lucide-react'
import { Dialog } from '../../components/Dialog'
import '../../components/cardDrag.css'
import { announce } from '../../lib/announce'
import { plainDigits } from '../../lib/digits'
import { useI18n } from '../../lib/i18n'
import type { Share } from '../../lib/pdfPagePlace'
import { shownSize, type Sheet, type Source } from './sheets'
import type { Thumbs } from './useThumbs'
import { useTileDrag } from './useTileDrag'

/** A page with its turn, in a box of its own shape, so that nothing jumps when the picture arrives. */
export function PagePicture({
  sheet,
  source,
  thumbs,
  frame,
}: {
  sheet: Sheet
  source: Source
  thumbs: Thumbs
  /** What stays when the page is cropped. */
  frame?: Share | null
}) {
  const box = useRef<HTMLSpanElement>(null)
  const [url, setUrl] = useState<string | null>()
  const { id, page } = { id: sheet.source, page: sheet.page }
  useEffect(() => (box.current ? thumbs.watch(box.current, id, page, setUrl) : undefined), [thumbs, id, page])
  const { w, h } = shownSize(source, sheet)
  const lying = sheet.turn % 2 === 1
  const wide = Math.min(1, w / h)
  const picture: CSSProperties = {
    width: lying ? `${(h / w) * 100}%` : '100%',
    height: lying ? `${(w / h) * 100}%` : '100%',
    transform: `translate(-50%, -50%) rotate(${sheet.turn * 90}deg)`,
  }
  return (
    <span ref={box} className="pgt-paper" style={{ width: `${wide * 100}%`, aspectRatio: `${w} / ${h}` }}>
      {url ? (
        // The button around it says which page it is.
        <img src={url} alt="" draggable={false} style={picture} />
      ) : (
        <span className="pgt-blank" aria-hidden="true">
          {url === null ? sheet.page + 1 : null}
        </span>
      )}
      {frame ? (
        <span
          className="pgt-frame"
          style={{
            left: `${frame.x * 100}%`,
            top: `${frame.y * 100}%`,
            width: `${frame.w * 100}%`,
            height: `${frame.h * 100}%`,
          }}
        />
      ) : null}
    </span>
  )
}

export type Cut = { part: number; start: boolean }

type TileProps = {
  sheet: Sheet
  source: Source
  thumbs: Thumbs
  /** Which file it is from, when several are shown together. */
  badge?: number
  ticked: boolean
  /** Said instead of "ticked", such as "will be deleted". */
  crossed?: boolean
  cut?: Cut
  /** Ticks, sets a cut, or only shows. */
  press: 'tick' | 'cut' | 'none'
  frame?: Share | null
  movable: boolean
  carried: boolean
  landing: boolean
  onPress: (id: string, shift: boolean) => void
  onTurn: (id: string) => void
  onAskMove: (id: string) => void
  onNudge: (id: string, by: number) => void
  onGrab: (event: ReactPointerEvent<HTMLElement>, id: string) => void
}

const Tile = memo(function Tile({
  sheet,
  source,
  thumbs,
  badge,
  ticked,
  crossed,
  cut,
  press,
  frame,
  movable,
  carried,
  landing,
  onPress,
  onTurn,
  onAskMove,
  onNudge,
  onGrab,
}: TileProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { id, page } = sheet
  const name =
    source.kind === 'picture'
      ? source.file.name
      : L(`Page ${page + 1} of ${source.file.name}`, `${source.file.name} का पेज ${page + 1}`)
  const onKeyDown = (event: KeyboardEvent) => {
    if (!movable || !event.altKey) return
    const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key]
    if (!by) return
    event.preventDefault()
    onNudge(id, by)
  }
  const inside = (
    <>
      <PagePicture sheet={sheet} source={source} thumbs={thumbs} frame={frame} />
    </>
  )
  return (
    <li
      className="pgt"
      data-sheet={id}
      data-ticked={press === 'tick' ? ticked : undefined}
      data-crossed={(crossed && ticked) || undefined}
      data-part={cut ? (cut.part < 0 ? 'none' : cut.part % 2 ? 'odd' : 'even') : undefined}
      data-start={cut?.start || undefined}
      data-dragged={carried || undefined}
      data-landing={landing || undefined}
    >
      {press === 'none' ? (
        <span className="pgt-face" role="img" aria-label={name}>
          {inside}
        </span>
      ) : (
        <button
          type="button"
          className="pgt-face"
          data-tile={id}
          aria-pressed={press === 'tick' ? ticked : !!cut?.start}
          aria-label={
            press === 'cut' ? L(`Start a new file at page ${page + 1}`, `पेज ${page + 1} से नई फ़ाइल शुरू करें`) : name
          }
          aria-keyshortcuts={movable ? 'Alt+ArrowLeft Alt+ArrowRight' : undefined}
          onClick={(event) => onPress(id, event.shiftKey)}
          onKeyDown={onKeyDown}
          onPointerDown={movable ? (event) => onGrab(event, id) : undefined}
        >
          {inside}
          {press === 'tick' ? (
            <span className="pgt-tick" aria-hidden="true">
              {ticked ? <Check size={14} strokeWidth={3} /> : null}
            </span>
          ) : cut?.start ? (
            <span className="pgt-tick pgt-cut" aria-hidden="true">
              <Scissors size={13} />
            </span>
          ) : null}
        </button>
      )}
      <span className="pgt-foot">
        <span className="pgt-no" aria-hidden="true">
          {badge ? <b>{badge}</b> : null}
          {source.kind === 'picture' ? <ImageIcon size={14} /> : page + 1}
        </span>
        <button
          type="button"
          className="pgt-do"
          title={L('Turn right', 'दाएँ घुमाएँ')}
          aria-label={L(`Turn ${name} right`, `${name}: दाएँ घुमाएँ`)}
          onClick={() => onTurn(id)}
        >
          <RotateCw size={15} aria-hidden="true" />
        </button>
        {movable ? (
          <button
            type="button"
            className="pgt-do"
            title={L('Move', 'जगह बदलें')}
            aria-label={L(`Move ${name}`, `${name}: जगह बदलें`)}
            onClick={() => onAskMove(id)}
          >
            <MoveHorizontal size={15} aria-hidden="true" />
          </button>
        ) : null}
      </span>
    </li>
  )
})

type Props = {
  label: string
  sheets: readonly Sheet[]
  sources: ReadonlyMap<string, Source>
  thumbs: Thumbs
  ticked: ReadonlySet<string>
  crossed?: boolean
  /** Pages without a tick are left out, and look like it. */
  dim?: boolean
  press: TileProps['press']
  cuts?: ReadonlyMap<string, Cut>
  frameOf?: (sheet: Sheet) => Share | null
  /** Numbers of the files, when pages of several stand together. */
  badges?: ReadonlyMap<string, number>
  onPress: (id: string, shift: boolean) => void
  onTurn: (id: string) => void
  /** Left out, the pages keep their order. */
  onMove?: (id: string, before: string | null) => void
}

/** Small copies of the pages, to tick, turn and put in order. */
export function PageGrid({
  label,
  sheets,
  sources,
  thumbs,
  ticked,
  crossed,
  dim,
  press,
  cuts,
  frameOf,
  badges,
  onPress,
  onTurn,
  onMove,
}: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const grid = useRef<HTMLUListElement>(null)
  const [asked, setAsked] = useState<string | null>(null)
  const [target, setTarget] = useState('')
  const latest = useRef({ sheets, onPress, onTurn, onMove, L })
  latest.current = { sheets, onPress, onTurn, onMove, L }

  const put = useCallback((id: string, before: string | null, focus: boolean) => {
    const { sheets: all, onMove: move, L: say } = latest.current
    if (!move) return
    move(id, before)
    const from = all.findIndex((sheet) => sheet.id === id)
    const to = before === null ? all.length : all.findIndex((sheet) => sheet.id === before)
    const place = to > from ? to : to + 1
    announce(say(`Now at place ${place} of ${all.length}`, `अब ${all.length} में से ${place} नंबर पर`))
    if (focus)
      requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-tile="${CSS.escape(id)}"]`)?.focus())
  }, [])
  const { drag, onPointerDown } = useTileDrag(grid, (id, before) => put(id, before, false))

  const pressTile = useCallback((id: string, shift: boolean) => latest.current.onPress(id, shift), [])
  const turnTile = useCallback((id: string) => latest.current.onTurn(id), [])
  const askMove = useCallback((id: string) => {
    setTarget(String(latest.current.sheets.findIndex((sheet) => sheet.id === id) + 1))
    setAsked(id)
  }, [])
  const nudge = useCallback(
    (id: string, by: number) => {
      const { sheets: all } = latest.current
      const at = all.findIndex((sheet) => sheet.id === id) + by
      if (at < 0 || at >= all.length) return
      put(id, all[by > 0 ? at + 1 : at]?.id ?? null, true)
    },
    [put],
  )

  const goTo = (place: number) => {
    if (!asked) return
    const rest = sheets.filter((sheet) => sheet.id !== asked)
    put(asked, rest[place - 1]?.id ?? null, false)
    setAsked(null)
  }
  const wanted = Number(plainDigits(target))
  const fine = Number.isInteger(wanted) && wanted >= 1 && wanted <= sheets.length
  const carried = drag ? sheets.find((sheet) => sheet.id === drag.id) : undefined
  const carriedFrom = carried && sources.get(carried.source)

  return (
    <>
      <ul
        ref={grid}
        className="pgt-grid"
        aria-label={label}
        data-sheet-grid=""
        data-dim={dim || undefined}
        data-landing-end={drag?.before === null || undefined}
      >
        {sheets.map((sheet) => {
          const source = sources.get(sheet.source)
          if (!source) return null
          return (
            <Tile
              key={sheet.id}
              sheet={sheet}
              source={source}
              thumbs={thumbs}
              badge={badges?.get(sheet.source)}
              ticked={ticked.has(sheet.id)}
              crossed={crossed}
              cut={cuts?.get(sheet.id)}
              press={press}
              frame={frameOf?.(sheet)}
              movable={!!onMove && sheets.length > 1}
              carried={drag?.id === sheet.id}
              landing={drag?.before === sheet.id}
              onPress={pressTile}
              onTurn={turnTile}
              onAskMove={askMove}
              onNudge={nudge}
              onGrab={onPointerDown}
            />
          )
        })}
      </ul>
      {drag && carried && carriedFrom
        ? createPortal(
            <div
              className="pgt-ghost"
              aria-hidden="true"
              style={{ transform: `translate(${drag.x}px, ${drag.y}px) translate(-50%, -60%)` }}
            >
              <PagePicture sheet={carried} source={carriedFrom} thumbs={thumbs} />
            </div>,
            document.body,
          )
        : null}
      {asked ? (
        <Dialog title={L('Move this page', 'इस पेज की जगह बदलें')} onClose={() => setAsked(null)}>
          <form
            className="pgs-move"
            onSubmit={(event) => {
              event.preventDefault()
              if (fine) goTo(wanted)
            }}
          >
            <label className="field">
              <span>{L(`New place, from 1 to ${sheets.length}`, `नई जगह, 1 से ${sheets.length} तक`)}</span>
              <input
                className="text-input"
                inputMode="numeric"
                data-autofocus
                value={target}
                aria-invalid={!fine || undefined}
                onChange={(event) => setTarget(event.target.value)}
              />
            </label>
            <div className="row">
              <button type="submit" className="btn btn-primary" disabled={!fine}>
                {L('Move', 'ले जाएँ')}
              </button>
              <button type="button" className="btn" onClick={() => goTo(1)}>
                {L('To the start', 'सबसे आगे')}
              </button>
              <button type="button" className="btn" onClick={() => goTo(sheets.length)}>
                {L('To the end', 'सबसे पीछे')}
              </button>
            </div>
          </form>
        </Dialog>
      ) : null}
    </>
  )
}
