import { FlipHorizontal2, FlipVertical2, RotateCw } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { NumberSlider } from '../../components/NumberSlider'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { canvasPixels, pixelsToCanvas } from '../../lib/imagePixels'
import { cropToShape, drawTurned, fitCrop, mirror, photoLayout, turnRight, turnedSize } from '../../lib/photoEdit'
import type { PhotoEdit, Size, TextLook, TextPlace } from '../../lib/photoEdit'
import { filterWord, LOOKS } from '../../lib/photoFilterNames'
import { applyFilter, defaultParams, filterDef, type FilterKind } from '../../lib/photoFilters'
import { FilterSettings } from '../filters/FilterSettings'

type PanelProps = { edit: PhotoEdit; onEdit: (change: Partial<PhotoEdit>) => void }

const SHAPES: { id: string; value?: number }[] = [
  { id: 'free' },
  { id: '1:1', value: 1 },
  { id: '4:5', value: 4 / 5 },
  { id: '3:2', value: 3 / 2 },
  { id: '16:9', value: 16 / 9 },
  { id: '9:16', value: 9 / 16 },
]

const near = (a: number, b: number) => Math.abs(a - b) < 1e-6

/** The shapes to choose from. A quarter turn makes 4:5 into 5:4, which then takes its place in the list. */
function shapesFor(shape: number | undefined) {
  if (!shape || SHAPES.some((item) => item.value && near(item.value, shape))) return SHAPES
  return SHAPES.map((item) =>
    item.value && near(1 / item.value, shape) ? { id: item.id.split(':').reverse().join(':'), value: shape } : item,
  )
}

/** A whole number that counts once the visitor is done typing it. */
function PixelField({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
  const [typed, setTyped] = useState<string | null>(null)
  const commit = () => {
    const number = Number(typed)
    if (typed?.trim() && Number.isFinite(number)) onCommit(number)
    setTyped(null)
  }
  return (
    <label className="field">
      <span>{label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={0}
        value={typed ?? value}
        onChange={(event) => setTyped(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit()
        }}
      />
    </label>
  )
}

export function CropPanel({
  edit,
  onEdit,
  full,
  shape,
  onShape,
}: PanelProps & { full: Size; shape?: number; onShape: (shape?: number) => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const turned = turnedSize(full, edit.turn)
  const box = edit.crop ?? { x: 0, y: 0, ...turned }
  const shapes = shapesFor(shape)
  const fields = [
    ['x', L('From left', 'बाएँ से')],
    ['y', L('From top', 'ऊपर से')],
    ['width', L('Width', 'चौड़ाई')],
    ['height', L('Height', 'ऊँचाई')],
  ] as const
  return (
    <>
      <div className="photo-turns">
        <button
          type="button"
          className="btn"
          onClick={() => {
            onEdit(turnRight(edit, full))
            onShape(shape && 1 / shape)
          }}
        >
          <RotateCw size={16} aria-hidden="true" />
          {L('Rotate', 'घुमाएँ')}
        </button>
        <button type="button" className="btn" aria-pressed={edit.flipX} onClick={() => onEdit(mirror(edit, full, 'x'))}>
          <FlipVertical2 size={16} aria-hidden="true" />
          {L('Mirror', 'आईना')}
        </button>
        <button type="button" className="btn" aria-pressed={edit.flipY} onClick={() => onEdit(mirror(edit, full, 'y'))}>
          <FlipHorizontal2 size={16} aria-hidden="true" />
          {L('Upside down', 'उल्टा')}
        </button>
      </div>
      <Segmented
        label={L('Crop shape', 'क्रॉप का आकार')}
        value={shapes.find((item) => item.value && shape && near(item.value, shape))?.id ?? 'free'}
        options={shapes.map((item) => ({ value: item.id, label: item.value ? item.id : L('Any', 'कोई भी') }))}
        onChange={(id) => {
          const next = shapes.find((item) => item.id === id)?.value
          onShape(next)
          if (next) onEdit({ crop: cropToShape(edit.crop, turned, next) })
        }}
      />
      <div className="photo-fields">
        {fields.map(([key, label]) => (
          <PixelField
            key={key}
            label={`${label} (px)`}
            value={box[key]}
            onCommit={(value) => {
              const next = { ...box, [key]: value }
              if (shape && key === 'width') next.height = value / shape
              if (shape && key === 'height') next.width = value * shape
              onEdit({ crop: fitCrop(next, turned) })
            }}
          />
        ))}
      </div>
      <button
        type="button"
        className="btn btn-block"
        disabled={!edit.crop}
        onClick={() => {
          onEdit({ crop: null })
          onShape(undefined)
        }}
      >
        {L('Use the whole photo', 'पूरी फ़ोटो रखें')}
      </button>
    </>
  )
}

export function ColourPanel({ edit, onEdit }: PanelProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const slider = (key: 'brightness' | 'contrast' | 'saturation', label: string) => (
    <NumberSlider
      label={label}
      value={edit[key]}
      min={-100}
      max={100}
      onChange={(value) => onEdit({ [key]: Math.max(-100, Math.min(100, value)) })}
    />
  )
  return (
    <>
      {slider('brightness', L('Brightness', 'चमक'))}
      {slider('contrast', L('Contrast', 'कंट्रास्ट'))}
      {slider('saturation', L('Saturation', 'रंगों की गहराई'))}
      <button
        type="button"
        className="btn btn-block"
        disabled={!edit.brightness && !edit.contrast && !edit.saturation}
        onClick={() => onEdit({ brightness: 0, contrast: 0, saturation: 0 })}
      >
        {L('Original colours', 'असली रंग')}
      </button>
    </>
  )
}

const THUMB = 88

function Look({
  kind,
  source,
  chosen,
  onChoose,
}: {
  kind: FilterKind | null
  source: HTMLCanvasElement | null
  chosen: boolean
  onChoose: () => void
}) {
  const { language } = useI18n()
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (!canvas.current || !source) return
    const pixels = canvasPixels(source)
    // Blur and blocks are measured in pixels of the full photo, so the thumbnail takes a part of them.
    pixelsToCanvas(kind ? applyFilter(pixels, kind, defaultParams(kind), 0.3) : pixels, canvas.current)
  }, [kind, source])
  return (
    <button type="button" className="photo-look" aria-pressed={chosen} onClick={onChoose}>
      <canvas ref={canvas} width={THUMB} height={THUMB} aria-hidden="true" />
      <span>{kind ? filterWord(filterDef(kind).label, language) : language === 'hi' ? 'कोई नहीं' : 'None'}</span>
    </button>
  )
}

export function FilterPanel({ edit, onEdit, full, source }: PanelProps & { full: Size; source: HTMLCanvasElement }) {
  const [thumb, setThumb] = useState<HTMLCanvasElement | null>(null)
  const { crop, turn, flipX, flipY } = edit
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = THUMB
    canvas.height = THUMB
    const square = { crop, turn, flipX, flipY, border: 0, circle: true, size: 'same' }
    drawTurned(canvas, source, square, full, photoLayout(square as PhotoEdit, full).cut)
    setThumb(canvas)
  }, [source, full, crop, turn, flipX, flipY])
  const { filter } = edit
  return (
    <>
      <div className="photo-looks">
        <Look kind={null} source={thumb} chosen={!filter} onChoose={() => onEdit({ filter: null })} />
        {LOOKS.map((kind) => (
          <Look
            key={kind}
            kind={kind}
            source={thumb}
            chosen={filter?.kind === kind}
            onChoose={() => filter?.kind !== kind && onEdit({ filter: { kind, params: defaultParams(kind) } })}
          />
        ))}
      </div>
      {filter ? (
        <FilterSettings step={filter} onParams={(params) => onEdit({ filter: { kind: filter.kind, params } })} />
      ) : null}
    </>
  )
}

export function TextPanel({ edit, onEdit }: PanelProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <>
      <label className="field">
        <span>{L('Text on the photo', 'फ़ोटो पर टेक्स्ट')}</span>
        <textarea rows={2} value={edit.text} onChange={(event) => onEdit({ text: event.target.value })} />
      </label>
      <Segmented
        block
        label={L('Place', 'जगह')}
        value={edit.textPlace}
        options={[
          { value: 'top' as TextPlace, label: L('Top', 'ऊपर') },
          { value: 'middle', label: L('Middle', 'बीच में') },
          { value: 'bottom', label: L('Bottom', 'नीचे') },
        ]}
        onChange={(textPlace) => onEdit({ textPlace })}
      />
      <Segmented
        block
        label={L('Style', 'शैली')}
        value={edit.textLook}
        options={[
          { value: 'shadow' as TextLook, label: L('Shadow', 'छाया') },
          { value: 'band', label: L('Band', 'पट्टी') },
          { value: 'plain', label: L('Plain', 'सादा') },
        ]}
        onChange={(textLook) => onEdit({ textLook })}
      />
      <NumberSlider
        label={L('Size', 'आकार')}
        value={edit.textSize}
        min={2}
        max={30}
        suffix="%"
        onChange={(value) => onEdit({ textSize: Math.max(2, Math.min(30, value)) })}
      />
      <label className="field">
        <span>{L('Text colour', 'टेक्स्ट का रंग')}</span>
        <input type="color" value={edit.textColor} onChange={(event) => onEdit({ textColor: event.target.value })} />
      </label>
    </>
  )
}

export function BorderPanel({ edit, onEdit }: PanelProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <>
      <Segmented
        block
        label={L('Photo shape', 'फ़ोटो का आकार')}
        value={edit.circle ? 'circle' : 'full'}
        options={[
          { value: 'full', label: L('As it is', 'जैसी है') },
          { value: 'circle', label: L('Circle', 'गोल') },
        ]}
        onChange={(shape) => onEdit({ circle: shape === 'circle' })}
      />
      <NumberSlider
        label={L('Border width', 'बॉर्डर की चौड़ाई')}
        value={edit.border}
        min={0}
        max={25}
        step={0.5}
        suffix="%"
        onChange={(value) => onEdit({ border: Math.max(0, Math.min(25, value)) })}
      />
      <label className="field">
        <span>{L('Border colour', 'बॉर्डर का रंग')}</span>
        <input
          type="color"
          value={edit.borderColor}
          onChange={(event) => onEdit({ borderColor: event.target.value })}
        />
      </label>
    </>
  )
}
