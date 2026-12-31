import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, Copy, Download, Lock, LockOpen, Pencil, RefreshCw, Undo2, X } from 'lucide-react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { HexInput } from '../../components/HexInput'
import { PresetBar } from '../../components/PresetBar'
import { SaveBar } from '../../components/SaveBar'
import { SeeOnSite } from '../../components/SeeOnSite'
import { Segmented } from '../../components/Segmented'
import { SendMade } from '../../components/SendMade'
import { announce } from '../../lib/announce'
import { readColourList } from '../../lib/colourText'
import { contrastRatio, parseHex, rgbToHex } from '../../lib/contrast'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { encodeCanvas } from '../../lib/imagePixels'
import {
  paletteCssVars,
  paletteGpl,
  paletteJson,
  paletteScss,
  paletteTailwind,
  rgbToOklab,
  type PaletteColor,
} from '../../lib/paletteExtract'
import { FEWEST, HARMONIES, MOST, READY_PALETTES, makePalette, type Harmony } from '../../lib/paletteMaker'
import { isColour } from '../../lib/prefs'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useRemembered } from '../../lib/useRemembered'

type Item = { hex: string; locked: boolean }

const FORMATS = ['css', 'scss', 'tailwind', 'json', 'list'] as const

const START = ['#0b3c49', '#19747e', '#70c1b3', '#f3ddb3', '#f78764'].map((hex) => ({ hex, locked: false }))

const isPalette = (list: string[]) => list.length >= FEWEST && list.length <= MOST && list.every(isColour)

const full = (hex: string, count: number): PaletteColor => {
  const rgb = parseHex(hex) ?? { r: 0, g: 0, b: 0 }
  return { ...rgb, hex, share: 1 / count, lab: rgbToOklab(rgb) }
}

/** Black or white, whichever is easier to read on it. */
const inkOn = (hex: string) => {
  const rgb = parseHex(hex) ?? { r: 0, g: 0, b: 0 }
  return contrastRatio(rgb, { r: 0, g: 0, b: 0 }) >= contrastRatio(rgb, { r: 255, g: 255, b: 255 })
    ? '#000000'
    : '#ffffff'
}

function paletteSvg(colours: readonly string[]): string {
  const [w, h] = [1600, 900]
  const each = w / colours.length
  const boxes = colours.map((hex, i) => {
    const x = Math.round(i * each)
    const width = Math.round((i + 1) * each) - x
    return `<rect x="${x}" width="${width}" height="${h}" fill="${hex}"/><text x="${x + width / 2}" y="${h - 60}" fill="${inkOn(hex)}" font-family="ui-monospace, Menlo, Consolas, monospace" font-size="30" font-weight="600" text-anchor="middle">${hex.toUpperCase()}</text>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n${boxes.join('\n')}\n</svg>`
}

function drawPalette(colours: readonly string[]): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 1600
  canvas.height = 900
  const ctx = canvas.getContext('2d')
  if (!ctx) return canvas
  const each = canvas.width / colours.length
  ctx.font = '600 30px ui-monospace, Menlo, Consolas, monospace'
  ctx.textAlign = 'center'
  colours.forEach((hex, i) => {
    const x = Math.round(i * each)
    ctx.fillStyle = hex
    ctx.fillRect(x, 0, Math.round((i + 1) * each) - x, canvas.height)
    ctx.fillStyle = inkOn(hex)
    ctx.fillText(hex.toUpperCase(), (i + 0.5) * each, canvas.height - 60)
  })
  return canvas
}

const PRESSED_BY_SPACE = 'button, a, summary, [tabindex]'

/** Space belongs to whatever is being typed in or was reached with the keyboard, but not to a button just clicked. */
function spaceIsTaken(target: EventTarget | null, clicked: Element | null): boolean {
  if (document.querySelector('[role="dialog"], dialog[open]')) return true
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target.closest('input, textarea, select')) return true
  const button = target.closest(PRESSED_BY_SPACE)
  return !!button && button !== clicked
}

export function PalettePanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [items, setItems] = useState<Item[]>(START)
  const [harmony, setHarmony] = useState<Harmony>('any')
  const [past, setPast] = useState<Item[][]>([])
  const [editing, setEditing] = useState<number | null>(null)
  const [format, setFormat] = useState<(typeof FORMATS)[number]>('css')
  const { copied, copy } = useCopied()
  const colours = useMemo(() => items.map((item) => item.hex), [items])

  useRemembered('mix:palette', {
    colours: [
      colours,
      (list: string[]) => setItems((now) => list.map((hex, i) => ({ hex, locked: now[i]?.locked ?? false }))),
      isPalette,
    ],
    locks: [
      items.map((item) => (item.locked ? 1 : 0)),
      (list: number[]) => setItems((now) => now.map((item, i) => ({ ...item, locked: list[i] === 1 }))),
      (list: number[]) => list.length <= MOST,
    ],
    harmony: [harmony, setHarmony, HARMONIES.map((one) => one.id)],
    format: [format, setFormat, FORMATS],
  })

  /** Changes the palette and keeps the one before it for Back. */
  const change = useCallback((next: (now: Item[]) => Item[]) => {
    setItems((now) => {
      const made = next(now)
      if (made === now) return now
      setPast((list) => (list.at(-1) === now ? list : [...list.slice(-49), now]))
      return made
    })
  }, [])

  const generate = useCallback(
    (rule: Harmony = harmony) =>
      change((now) => {
        if (now.every((item) => item.locked)) return now
        const locked = now.map((item) => (item.locked ? item.hex : null))
        return makePalette({ count: now.length, harmony: rule, locked }).map((hex, i) => ({ hex, locked: !!locked[i] }))
      }),
    [change, harmony],
  )

  const back = () => {
    const before = past.at(-1)
    if (!before) return
    setPast((list) => list.slice(0, -1))
    setItems(before)
    setEditing(null)
  }

  const allLocked = items.every((item) => item.locked)
  const press = useRef(() => undefined as void)
  press.current = () => {
    generate()
    if (!allLocked) announce(L('New colours', 'नए रंग'))
  }
  useEffect(() => {
    let mine = false
    let clicked: Element | null = null
    const point = (event: PointerEvent) => {
      clicked = event.target instanceof Element ? event.target.closest(PRESSED_BY_SPACE) : null
    }
    const down = (event: KeyboardEvent) => {
      if (event.key === 'Tab') clicked = null
      if (event.key !== ' ' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
      if (event.defaultPrevented || spaceIsTaken(event.target, clicked)) return
      event.preventDefault()
      mine = true
      if (!event.repeat) press.current()
    }
    // Without this a button clicked a moment ago would be pressed again when the key comes up.
    const up = (event: KeyboardEvent) => {
      if (event.key !== ' ' || !mine) return
      mine = false
      event.preventDefault()
    }
    window.addEventListener('pointerdown', point, true)
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('pointerdown', point, true)
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [])

  useHandoff((payload) => {
    const list = payload.text ? readColourList(payload.text).colours.map((one) => rgbToHex(one.colour)) : []
    const sent = [...new Set(list)].slice(0, MOST)
    if (sent.length >= FEWEST) change(() => sent.map((hex) => ({ hex, locked: false })))
    else if (sent.length === 1)
      change((now) =>
        makePalette({ count: now.length, harmony, locked: [sent[0]] }).map((hex, i) => ({ hex, locked: i === 0 })),
      )
  })

  const setCount = (count: number) =>
    change((now) => {
      if (count <= now.length) return now.slice(0, count)
      const locked = now.map((item) => item.hex)
      return makePalette({ count, harmony, locked }).map((hex, i) => ({ hex, locked: now[i]?.locked ?? false }))
    })

  const setHex = (index: number, hex: string) =>
    setItems((now) => now.map((item, i) => (i === index ? { ...item, hex } : item)))

  const move = (from: number, to: number) => {
    change((now) => {
      const next = [...now]
      next.splice(to, 0, ...next.splice(from, 1))
      return next
    })
    setEditing(to)
  }

  const code = useMemo(() => {
    const list = colours.map((hex) => full(hex, colours.length))
    if (format === 'css') return paletteCssVars(list)
    if (format === 'scss') return paletteScss(list)
    if (format === 'tailwind') return paletteTailwind(list)
    if (format === 'json') return paletteJson(list)
    return colours.join('\n')
  }, [colours, format])

  const picture = () => encodeCanvas(drawPalette(colours), 'image/png')
  const chosen = editing !== null && editing < items.length ? editing : null

  const buttons = (
    <>
      <button
        type="button"
        className="btn btn-primary btn-block"
        disabled={allLocked}
        onClick={() => {
          generate()
          announce(L('New colours', 'नए रंग'))
        }}
      >
        <RefreshCw size={16} aria-hidden="true" />
        {L('New colours', 'नए रंग')}
      </button>
      <button type="button" className="btn btn-block" disabled={!past.length} onClick={back}>
        <Undo2 size={16} aria-hidden="true" />
        {L('Back', 'पिछले')}
      </button>
    </>
  )

  return (
    <>
      <div className="palette-strip" role="group" aria-label={L('Your palette', 'आपका पैलेट')}>
        {items.map((item, i) => (
          <div
            key={i}
            className="palette-column"
            style={{ background: item.hex, color: inkOn(item.hex) }}
            data-chosen={chosen === i || undefined}
          >
            <button
              type="button"
              className="palette-hex"
              aria-label={L(`Copy ${item.hex}`, `${item.hex} कॉपी करें`)}
              onClick={() => void copy(item.hex, `${i}`)}
            >
              {copied === `${i}` ? L('Copied', 'कॉपी हुआ') : item.hex}
            </button>
            <div className="palette-keys">
              <button
                type="button"
                aria-pressed={item.locked}
                aria-label={L(`Lock colour ${i + 1}`, `रंग ${i + 1} रोकें`)}
                onClick={() =>
                  setItems((now) => now.map((one, k) => (k === i ? { ...one, locked: !one.locked } : one)))
                }
              >
                {item.locked ? <Lock size={18} aria-hidden="true" /> : <LockOpen size={18} aria-hidden="true" />}
              </button>
              <button
                type="button"
                aria-expanded={chosen === i}
                aria-label={L(`Change colour ${i + 1}`, `रंग ${i + 1} बदलें`)}
                onClick={() => setEditing(chosen === i ? null : i)}
              >
                {chosen === i ? <Check size={18} aria-hidden="true" /> : <Pencil size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>
        ))}
      </div>

      {chosen !== null ? (
        <section className="panel palette-edit">
          <HexInput
            key={chosen}
            label={L(`Colour ${chosen + 1}`, `रंग ${chosen + 1}`)}
            value={items[chosen].hex}
            onChange={(hex) => setHex(chosen, hex)}
          />
          <div className="row">
            <button type="button" className="btn" disabled={chosen === 0} onClick={() => move(chosen, chosen - 1)}>
              <ArrowLeft size={16} aria-hidden="true" />
              {L('Earlier', 'पहले')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={chosen === items.length - 1}
              onClick={() => move(chosen, chosen + 1)}
            >
              <ArrowRight size={16} aria-hidden="true" />
              {L('Later', 'बाद में')}
            </button>
            <button
              type="button"
              className="btn"
              disabled={items.length <= FEWEST}
              onClick={() => {
                change((now) => now.filter((_, i) => i !== chosen))
                setEditing(null)
              }}
            >
              <X size={16} aria-hidden="true" />
              {L('Remove', 'हटाएँ')}
            </button>
          </div>
        </section>
      ) : null}

      <p className="hint palette-tip">
        {allLocked
          ? L(
              'Every colour is locked. Unlock one to get new colours.',
              'सभी रंग रुके हुए हैं। नए रंगों के लिए एक खोलें।',
            )
          : L('Lock the colours you like, then ask for new ones.', 'पसंद के रंग रोकें, फिर नए रंग लें।')}
        <span className="palette-space">
          {' '}
          <kbd>Space</kbd> {L('gives new colours too.', 'दबाने पर भी नए रंग आते हैं।')}
        </span>
      </p>

      <div className="split">
        <section className="panel stack">
          <Segmented
            label={L('Export', 'निर्यात')}
            value={format}
            onChange={setFormat}
            options={[
              { value: 'css', label: 'CSS' },
              { value: 'scss', label: 'SCSS' },
              { value: 'tailwind', label: 'Tailwind' },
              { value: 'json', label: 'JSON' },
              { value: 'list', label: L('List', 'सूची') },
            ]}
          />
          <textarea
            className="code-area gradient-code"
            readOnly
            rows={Math.min(12, code.split('\n').length + 1)}
            value={code}
            aria-label={L('The palette as code', 'कोड में पैलेट')}
          />
          <div className="row">
            <button type="button" className="btn" onClick={() => void copy(code, 'code')}>
              <Copy size={16} aria-hidden="true" />
              {copied === 'code' ? L('Copied', 'कॉपी हो गया') : L('Copy', 'कॉपी करें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => void picture().then((blob) => downloadNamed(blob, 'palette.png'))}
            >
              <Download size={16} aria-hidden="true" />
              PNG
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void downloadNamed(new Blob([paletteSvg(colours)], { type: 'image/svg+xml' }), 'palette.svg')
              }
            >
              <Download size={16} aria-hidden="true" />
              SVG
            </button>
            <button
              type="button"
              className="btn"
              title={L('For GIMP, Inkscape and Krita', 'GIMP, Inkscape और Krita के लिए')}
              onClick={() =>
                void downloadNamed(
                  new Blob(
                    [
                      paletteGpl(
                        colours.map((hex) => full(hex, colours.length)),
                        'BitKit palette',
                      ),
                    ],
                    { type: 'text/plain' },
                  ),
                  'palette.gpl',
                )
              }
            >
              <Download size={16} aria-hidden="true" />
              GPL
            </button>
            <CopyImageButton image={picture} />
            <SeeOnSite from="mix" text={paletteCssVars(colours.map((hex) => full(hex, colours.length)))} />
          </div>
          <SendMade from="mix" name="palette.png" make={picture} />
        </section>
        <aside className="panel stack">
          <label className="field">
            <span>{L('How the colours go together', 'रंगों का मेल')}</span>
            <select
              className="text-input"
              value={harmony}
              onChange={(event) => {
                const rule = event.target.value as Harmony
                setHarmony(rule)
                generate(rule)
              }}
            >
              {HARMONIES.map((one) => (
                <option key={one.id} value={one.id}>
                  {L(one.en, one.hi)}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>
              {L('Number of colours', 'कितने रंग')} · {items.length}
            </span>
            <input
              type="range"
              min={FEWEST}
              max={MOST}
              value={items.length}
              onChange={(event) => setCount(Number(event.target.value))}
            />
          </label>
          <SaveBar panel>{buttons}</SaveBar>
          <PresetBar
            toolId="mix"
            title={L('My palettes', 'मेरे पैलेट')}
            example={L('Shop colours', 'दुकान के रंग')}
            fields={{
              colours: [
                colours,
                (list: string[]) => change(() => list.map((hex) => ({ hex, locked: false }))),
                isPalette,
              ],
            }}
          />
          <details>
            <summary>{L('Ready palettes', 'तैयार पैलेट')}</summary>
            <div className="palette-ready">
              {READY_PALETTES.map((ready) => (
                <button
                  key={ready.id}
                  type="button"
                  onClick={() => {
                    change(() => ready.colours.map((hex) => ({ hex, locked: false })))
                    setEditing(null)
                  }}
                >
                  <span className="palette-mini" aria-hidden="true">
                    {ready.colours.map((hex) => (
                      <i key={hex} style={{ background: hex }} />
                    ))}
                  </span>
                  {L(ready.en, ready.hi)}
                </button>
              ))}
            </div>
          </details>
        </aside>
      </div>
      <SaveBar>{buttons}</SaveBar>
    </>
  )
}
