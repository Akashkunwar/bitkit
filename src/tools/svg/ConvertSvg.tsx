import { useEffect, useRef, useState } from 'react'
import { Download, X } from 'lucide-react'
import { ColourInput } from '../../components/ColourInput'
import { CopyImageButton } from '../../components/CopyImageButton'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { SaveBar } from '../../components/SaveBar'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { parseColour } from '../../lib/colourText'
import { rgbToHex } from '../../lib/contrast'
import { downloadNamed } from '../../lib/download'
import { uniqueName } from '../../lib/folder'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import { isColour } from '../../lib/prefs'
import {
  LARGEST_SIDE,
  NO_WEBP,
  openSvg,
  readSizes,
  sizeFor,
  svgToPicture,
  TOO_LARGE,
  type SvgSource,
} from '../../lib/svgRender'
import { useRemembered } from '../../lib/useRemembered'
import { useRemoval } from '../../lib/useRemoval'
import { useUnsavedWork } from '../../lib/unsaved'
import { zipStore } from '../../lib/zip'
import { useSent } from './useSent'

const FORMATS = ['png', 'jpg', 'webp', 'pdf'] as const
type Format = (typeof FORMATS)[number]
const MIME = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' } as const
const COMMON = [16, 32, 48, 64, 128, 256, 512, 1024, 2048, 4096]
const BY = ['width', 'height'] as const
const BACKS = ['clear', 'colour'] as const

type Item = { id: string; name: string; source: SvgSource; url: string }
type Made = { id: string; file: File; url: string; width: number; height: number; note?: 'picture' | 'limited' }

let count = 0
const newId = () => `svg-${(count += 1)}`

export function ConvertSvg({ sent }: { sent: File[] }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [items, setItems] = useState<Item[]>([])
  const [made, setMade] = useState<Made[]>([])
  const [format, setFormat] = useState<Format>('png')
  const [by, setBy] = useState<(typeof BY)[number]>('width')
  const [sizeText, setSizeText] = useState('1024')
  const [back, setBack] = useState<(typeof BACKS)[number]>('clear')
  const [colour, setColour] = useState('#ffffff')
  const [busy, setBusy] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<string[]>([])
  const stopped = useRef(false)
  const alive = useRef(true)
  useRemembered('svg', {
    format: [format, setFormat, FORMATS],
    by: [by, setBy, BY],
    sizes: [sizeText, setSizeText, (text: string) => text.length < 200],
    back: [back, setBack, BACKS],
    colour: [colour, setColour, isColour],
  })
  useUnsavedWork(made.length > 0)

  const addresses = useRef(new Set<string>())
  const address = (blob: Blob) => {
    const url = URL.createObjectURL(blob)
    addresses.current.add(url)
    return url
  }
  useEffect(() => {
    const held = addresses.current
    alive.current = true
    return () => {
      alive.current = false
      stopped.current = true
      for (const url of held) URL.revokeObjectURL(url)
      held.clear()
    }
  }, [])
  const dropMade = () => {
    for (const { url } of made) {
      URL.revokeObjectURL(url)
      addresses.current.delete(url)
    }
    setMade([])
  }
  /** Counts up when what is being made no longer fits the settings or the list. */
  const version = useRef(0)
  const makeOld = () => {
    version.current += 1
    stopped.current = true
    if (made.length) dropMade()
  }
  // What is on the page always belongs to the settings above it.
  const changed =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      makeOld()
      set(value)
    }

  const { sizes, wrong } = readSizes(sizeText)

  const add = async (files: File[]) => {
    const problems: string[] = []
    const fresh: Item[] = []
    for (const file of files) {
      try {
        const source = await openSvg(file)
        const url = address(new Blob([source.text], { type: 'image/svg+xml' }))
        fresh.push({ id: newId(), name: file.name.replace(/\.svgz?$/i, '') || 'drawing', source, url })
      } catch {
        problems.push(L(`${file.name} is not a working SVG file.`, `${file.name} सही SVG फ़ाइल नहीं है।`))
      }
    }
    if (!alive.current) return
    setError(problems)
    if (!fresh.length) return
    makeOld()
    setItems((list) => [...list, ...fresh])
  }
  useSent(sent, (files) => void add(files))

  const problemOf = (name: string, problem: unknown) => {
    const message = problem instanceof Error ? problem.message : ''
    if (message === NO_WEBP)
      return L(
        'This browser cannot save WebP pictures. Choose PNG or JPG.',
        'यह ब्राउज़र WebP तस्वीर सेव नहीं कर सकता। PNG या JPG चुनें।',
      )
    if (message === TOO_LARGE)
      return L(
        `${name}: this device cannot draw a picture that large. Try a smaller size.`,
        `${name}: यह डिवाइस इतनी बड़ी तस्वीर नहीं बना सकता। छोटा आकार आज़माएँ।`,
      )
    return L(`${name} could not be drawn.`, `${name} नहीं बन सकी।`)
  }

  const convert = async () => {
    if (!items.length || !sizes.length) return
    dropMade()
    setError([])
    stopped.current = false
    const mine = version.current
    const total = items.length * sizes.length
    const out: Made[] = []
    const problems = new Set<string>()
    const used = new Set<string>()
    const paint = back === 'colour' ? rgbToHex(parseColour(colour) ?? { r: 255, g: 255, b: 255 }) : null
    let done = 0
    for (const item of items)
      for (const size of sizes) {
        if (stopped.current) break
        setBusy({ done, total })
        try {
          const { width, height, limited } = sizeFor(item.source, by, size)
          let blob: Blob
          let note: Made['note'] = limited ? 'limited' : undefined
          if (format === 'pdf') {
            const { svgToPdf } = await import('../../lib/svgPdf')
            const page = await svgToPdf(item.source, width, height, paint)
            blob = page.blob
            if (!page.shapes) note = 'picture'
          } else blob = await svgToPicture(item.source, width, height, MIME[format], paint)
          const name = uniqueName(`${item.name}${sizes.length > 1 ? `-${size}` : ''}.${format}`, used)
          const file = new File([blob], name, { type: blob.type })
          out.push({ id: newId(), file, url: address(file), width, height, note })
        } catch (problem) {
          problems.add(problemOf(item.name, problem))
        }
        done += 1
        // Lets Stop be pressed between two pictures.
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
    if (!alive.current) return
    setBusy(null)
    if (version.current !== mine) {
      for (const { url } of out) {
        URL.revokeObjectURL(url)
        addresses.current.delete(url)
      }
      return
    }
    setMade(out)
    setError([...problems])
  }

  const saveAll = async () => {
    const entries = await Promise.all(
      made.map(async ({ file }) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })),
    )
    await downloadNamed(new Blob([zipStore(entries) as BlobPart], { type: 'application/zip' }), `svg-${format}.zip`)
  }

  const toggle = (size: number) =>
    changed(setSizeText)(
      (sizes.includes(size) ? sizes.filter((one) => one !== size) : [...sizes, size].sort((a, b) => a - b)).join(', '),
    )

  const box = (compact: boolean) => (
    <DropZone
      accept=".svg,.svgz,image/svg+xml"
      multiple
      compact={compact}
      sample={compact ? false : 'svg'}
      label={compact ? L('Add more', 'और जोड़ें') : L('Drop your SVG files', 'अपनी SVG फ़ाइलें यहाँ छोड़ें')}
      onFiles={(files) => void add(files)}
    />
  )
  const actions = (
    <>
      <button
        type="button"
        className={made.length ? 'btn' : 'btn btn-primary'}
        disabled={!items.length || !sizes.length || wrong.length > 0 || !!busy}
        onClick={() => void convert()}
      >
        {items.length * sizes.length > 1
          ? L(`Make ${items.length * sizes.length} files`, `${items.length * sizes.length} फ़ाइलें बनाएँ`)
          : L('Convert', 'बदलें')}
      </button>
      {made.length === 1 ? (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void downloadNamed(made[0].file, made[0].file.name)}
        >
          <Download size={16} aria-hidden="true" />
          {L('Download', 'डाउनलोड करें')}
        </button>
      ) : null}
      {made.length > 1 ? (
        <button type="button" className="btn btn-primary" onClick={() => void saveAll()}>
          <Download size={16} aria-hidden="true" />
          {L('Download all (ZIP)', 'सब डाउनलोड करें (ZIP)')}
        </button>
      ) : null}
    </>
  )

  if (!items.length)
    return (
      <section className="panel stack">
        {box(false)}
        {error.map((text) => (
          <ErrorText key={text}>{text}</ErrorText>
        ))}
      </section>
    )

  return (
    <>
      <div className="split">
        <section className="panel stack">
          <ul className="svg-files">
            {items.map((item) => (
              <li key={item.id}>
                <span className="svg-thumb">
                  <img src={item.url} alt="" />
                </span>
                <span className="svg-file-text">
                  <b dir="auto">{item.name}.svg</b>
                  <span className="hint">
                    {Math.round(item.source.width)} × {Math.round(item.source.height)}
                    {sizes.length ? (
                      <>
                        {' → '}
                        {sizes
                          .slice(0, 3)
                          .map((size) => sizeFor(item.source, by, size))
                          .map((to) => `${to.width} × ${to.height}`)
                          .join(', ')}
                        {sizes.length > 3 ? ' …' : ''}
                      </>
                    ) : null}
                  </span>
                  {item.source.linked ? (
                    <span className="hint">
                      {L(
                        'A picture or font in this file is kept at another address and will be missing.',
                        'इस फ़ाइल की कोई तस्वीर या फ़ॉन्ट कहीं और रखा है, वह नहीं दिखेगा।',
                      )}
                    </span>
                  ) : null}
                </span>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={!!busy}
                  aria-label={L(`Remove ${item.name}`, `${item.name} हटाएँ`)}
                  onClick={() => {
                    dropMade()
                    takeOut(
                      items,
                      setItems,
                      items.filter((one) => one !== item),
                      { name: item.name },
                    )
                  }}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          {box(true)}
          {made.length ? (
            <>
              <h2>{L('Ready', 'तैयार')}</h2>
              <ul className="svg-files">
                {made.map((one) => (
                  <li key={one.id}>
                    <span className="svg-thumb">{format === 'pdf' ? <b>PDF</b> : <img src={one.url} alt="" />}</span>
                    <span className="svg-file-text">
                      <b dir="auto">{one.file.name}</b>
                      <span className="hint">
                        {one.width} × {one.height}, {formatBytes(one.file.size)}
                      </span>
                      {one.note === 'picture' ? (
                        <span className="hint">
                          {L(
                            'This SVG has text or effects a PDF cannot copy as shapes, so the page holds a large picture of it.',
                            'इस SVG में ऐसा टेक्स्ट या असर है जो PDF में आकृति बनकर नहीं आता, इसलिए पेज पर उसकी बड़ी तस्वीर है।',
                          )}
                        </span>
                      ) : null}
                      {one.note === 'limited' ? (
                        <span className="hint">
                          {L(
                            `Made smaller, as no side can be longer than ${LARGEST_SIDE} px.`,
                            `छोटा किया गया, क्योंकि कोई भुजा ${LARGEST_SIDE} px से लंबी नहीं हो सकती।`,
                          )}
                        </span>
                      ) : null}
                    </span>
                    {format === 'pdf' ? null : <CopyImageButton image={one.file} name={one.file.name} />}
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={L(`Download ${one.file.name}`, `${one.file.name} डाउनलोड करें`)}
                      onClick={() => void downloadNamed(one.file, one.file.name)}
                    >
                      <Download size={16} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
              <SendTo from="svg" files={made.map((one) => one.file)} />
            </>
          ) : null}
        </section>
        <aside className="panel stack pf-stack">
          <Segmented
            label={L('Save as', 'इस रूप में')}
            value={format}
            onChange={changed(setFormat)}
            options={[
              { value: 'png', label: 'PNG' },
              { value: 'jpg', label: 'JPG' },
              { value: 'webp', label: 'WebP' },
              { value: 'pdf', label: 'PDF' },
            ]}
          />
          <Segmented
            label={L('Set the', 'क्या तय करें')}
            value={by}
            onChange={changed(setBy)}
            options={[
              { value: 'width', label: L('Width', 'चौड़ाई') },
              { value: 'height', label: L('Height', 'ऊँचाई') },
            ]}
          />
          <label className="field">
            <span>{L('Pixels, several with commas', 'पिक्सेल, कई हों तो कॉमा से')}</span>
            <input
              className="text-input"
              inputMode="text"
              autoComplete="off"
              spellCheck={false}
              value={sizeText}
              placeholder="512, 1024"
              aria-invalid={wrong.length > 0}
              onChange={(event) => changed(setSizeText)(event.target.value)}
            />
          </label>
          <div className="svg-sizes" role="group" aria-label={L('Common sizes', 'आम आकार')}>
            {COMMON.map((size) => (
              <button
                key={size}
                type="button"
                className="btn btn-sm"
                aria-pressed={sizes.includes(size)}
                onClick={() => toggle(size)}
              >
                {size}
              </button>
            ))}
          </div>
          {wrong.length ? (
            <ErrorText report={false}>
              {L(
                `${wrong[0]} is not a size. Use whole numbers from 1 to ${LARGEST_SIDE}.`,
                `${wrong[0]} आकार नहीं है। 1 से ${LARGEST_SIDE} तक पूरे अंक लिखें।`,
              )}
            </ErrorText>
          ) : null}
          <Segmented
            label={L('Background', 'पृष्ठभूमि')}
            value={back}
            onChange={changed(setBack)}
            options={[
              { value: 'clear', label: format === 'jpg' ? L('White', 'सफ़ेद') : L('Clear', 'पारदर्शी') },
              { value: 'colour', label: L('A colour', 'कोई रंग') },
            ]}
          />
          {back === 'colour' ? (
            <ColourInput
              label={L('Background colour', 'पृष्ठभूमि का रंग')}
              value={colour}
              fallback="#ffffff"
              onChange={changed(setColour)}
            />
          ) : null}
          {busy ? (
            <JobProgress
              label={L(`Making ${busy.done + 1} of ${busy.total}`, `${busy.total} में से ${busy.done + 1} बन रही है`)}
              value={busy.done / busy.total}
              onStop={() => (stopped.current = true)}
            />
          ) : null}
          <StatusText>
            {made.length
              ? made.length === 1
                ? L(
                    `${made[0].file.name}, ${made[0].width} × ${made[0].height}, is ready.`,
                    `${made[0].file.name}, ${made[0].width} × ${made[0].height}, तैयार है।`,
                  )
                : L(`${made.length} files are ready.`, `${made.length} फ़ाइलें तैयार हैं।`)
              : null}
          </StatusText>
          {error.map((text) => (
            <ErrorText key={text}>{text}</ErrorText>
          ))}
          <SaveBar panel>{actions}</SaveBar>
        </aside>
      </div>
      <SaveBar>{actions}</SaveBar>
    </>
  )
}
