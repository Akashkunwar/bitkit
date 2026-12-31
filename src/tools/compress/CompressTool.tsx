import { ArrowRight, Columns2, Download, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CopyImageButton } from '../../components/CopyImageButton'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { FolderBatch } from '../../components/FolderBatch'
import { JobProgress } from '../../components/JobProgress'
import { PresetBar } from '../../components/PresetBar'
import { SaveBar } from '../../components/SaveBar'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { useToolPreset } from '../../lib/actions'
import { triggerDownload } from '../../lib/download'
import { formatBytes } from '../../lib/format'
import { filesFromBlobs, setHandoff } from '../../lib/handoff'
import { fileMoves } from '../../lib/image/animated'
import { isHeicLike } from '../../lib/image/formatHint'
import { FORM_PRESETS } from '../../lib/image/formPresets'
import { usePreviewUrl } from '../../lib/image/usePreviewUrl'
import { compressInWorker } from '../../lib/image/workerClient'
import { useI18n } from '../../lib/i18n'
import { jobForPath } from '../../lib/jobPages'
import { useUnsavedWork } from '../../lib/unsaved'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useQueryMode } from '../../lib/useQueryMode'
import { useRemoval } from '../../lib/useRemoval'
import { withOwnNames, zipStore } from '../../lib/zip'
import { CompareView } from './CompareView'
import { ResultNotes } from './ResultNotes'
import { AIMS, FORMATS, formatFor, optionsFor, problemsIn, signatureOf, SIZINGS, UNITS, type Setup } from './settings'
import { SettingsPanel } from './SettingsPanel'
import { outputName, type Extra, type Item } from './shared'
import './compress.css'

const START: Omit<Setup, 'aim'> = {
  quality: 78,
  colours: 256,
  most: '',
  least: '',
  sizing: 'same',
  width: '',
  height: '',
  unit: 'px',
  dpi: '',
  percent: '50',
  fit: 'contain',
  pad: '#ffffff',
  format: 'same',
}

const EXTENSIONS = ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'avif', 'heic', 'heif', 'gif', 'bmp']

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
const isPicture = (file: File) => file.type.startsWith('image/') || isHeicLike(file) || /\.jxl$/i.test(file.name)

function Thumb({ item }: { item: Item }) {
  const { url } = usePreviewUrl(item.result ? null : item.file)
  const shown = item.result?.url ?? url
  return <span className="file-thumb">{shown ? <img src={shown} alt="" /> : null}</span>
}

export default function CompressTool() {
  const takeOut = useRemoval()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [items, setItems] = useState<Item[]>([])
  const [aim, setAim] = useQueryMode(AIMS, jobForPath(pathname)?.toolId === 'compress' ? 'limit' : 'quality', 'aim')
  const [choices, setChoices] = useState(START)
  const [preset, setPreset] = useState('custom')
  const [refused, setRefused] = useState<File[]>([])
  const [job, setJob] = useState<{ done: number; total: number } | null>(null)
  const [comparing, setComparing] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [folderNotes, setFolderNotes] = useState<{ over: string[]; stopped: string[]; cut: string[] } | null>(null)

  const setup: Setup = { ...choices, aim }
  const signature = signatureOf(setup)
  const problems = problemsIn(setup)
  const itemsRef = useRef(items)
  itemsRef.current = items
  const runId = useRef(0)

  useEffect(() => {
    return () => {
      runId.current += 1
      for (const { result } of itemsRef.current) if (result) URL.revokeObjectURL(result.url)
    }
  }, [])
  useEffect(() => setFolderNotes(null), [signature])

  /** A choice made by hand is no longer the ready size it came from. */
  const change = ({ aim: nextAim, ...rest }: Partial<Setup>) => {
    if (nextAim) setAim(nextAim)
    if (Object.keys(rest).some((key) => !['quality', 'colours', 'pad'].includes(key))) setPreset('custom')
    setChoices((now) => ({ ...now, ...rest }))
  }
  const put =
    <K extends keyof typeof START>(key: K) =>
    (value: (typeof START)[K]) =>
      setChoices((now) => ({ ...now, [key]: value }))

  const applyPalettePreset = useCallback(
    (asked: Record<string, unknown>) => {
      if (typeof asked.maxBytes !== 'string') return
      const text = (value: unknown) => (typeof value === 'string' ? value : '')
      const [width, height] = [text(asked.width), text(asked.height)]
      setAim('limit')
      setPreset('custom')
      setChoices((now) => ({
        ...now,
        most: asked.maxBytes as string,
        least: '',
        width,
        height,
        unit: 'px',
        dpi: '',
        sizing: width || height ? 'exact' : 'same',
        fit: asked.fit === 'cover' ? 'cover' : now.fit,
        format: 'image/jpeg',
      }))
    },
    [setAim],
  )
  useToolPreset('compress', applyPalettePreset)

  const addFiles = (files: File[]) => {
    const pictures = files.filter(isPicture)
    setRefused(files.filter((file) => !isPicture(file)))
    if (!pictures.length) return
    const next = pictures.map((file) => ({ id: crypto.randomUUID(), file, moves: false }))
    setItems((prev) => [...prev, ...next])
    for (const { id, file } of next) {
      void fileMoves(file).then(
        (moves) => moves && setItems((prev) => prev.map((item) => (item.id === id ? { ...item, moves } : item))),
        () => undefined,
      )
    }
  }
  usePasteFiles((files) => {
    if (files.length) addFiles(files)
  })
  useHandoff((payload) => {
    if (payload.files?.length) addFiles(payload.files)
  })

  const applyPreset = (id: string) => {
    setPreset(id)
    const found = FORM_PRESETS.find((item) => item.id === id)
    if (!found) return
    setChoices((now) => ({
      ...now,
      width: found.width ? String(found.width) : '',
      height: found.height ? String(found.height) : '',
      unit: found.unit ?? 'px',
      dpi: found.dpi ? String(found.dpi) : '',
      sizing: found.width || found.height ? 'exact' : 'same',
      fit: found.fit ?? now.fit,
      pad: found.source ? '#ffffff' : now.pad,
      most: found.most ? `${found.most} KB` : '',
      least: found.least ? `${found.least} KB` : '',
      // Every one of these forms asks for a JPEG.
      format: found.source || now.format === 'same' ? 'image/jpeg' : now.format,
    }))
  }

  const patch = (id: string, next: Partial<Item>) =>
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...next } : item)))

  const run = async (batch = items, extra: Extra = {}) => {
    const token = ++runId.current
    const queued = new Set(batch.map((item) => item.id))
    setSaveError(null)
    setItems((prev) =>
      prev.map((item) => ({
        ...item,
        busy: queued.has(item.id),
        ...(queued.has(item.id) ? { error: undefined } : {}),
      })),
    )
    try {
      for (const [done, item] of batch.entries()) {
        setJob({ done, total: batch.length })
        const options = optionsFor(setup, item.file, extra)
        try {
          const result = await compressInWorker(item.file, options)
          if (runId.current !== token) return
          const live = itemsRef.current.find((entry) => entry.id === item.id)
          if (!live) continue
          if (live.result) URL.revokeObjectURL(live.result.url)
          const url = URL.createObjectURL(result.blob)
          patch(item.id, { busy: false, result: { ...result, url, asked: options.mime!, signature } })
        } catch (err) {
          if (runId.current !== token) return
          patch(item.id, {
            busy: false,
            error:
              err instanceof Error && !/decode|source image|canvas|bitmap/i.test(err.message)
                ? err.message
                : L(
                    'This picture could not be opened. It may be damaged, too big for this device, or of a kind this browser cannot read.',
                    'यह तस्वीर नहीं खुल सकी। हो सकता है यह ख़राब हो, इस डिवाइस के लिए बहुत बड़ी हो, या ब्राउज़र इसे पढ़ न सकता हो।',
                  ),
          })
        }
      }
    } finally {
      if (runId.current === token) stop()
    }
  }

  const stop = () => {
    runId.current += 1
    setJob(null)
    setItems((prev) => prev.map((item) => (item.busy ? { ...item, busy: false } : item)))
  }

  const working = job !== null
  const ready = useMemo(
    () => items.filter((item) => item.result && item.result.signature === signature),
    [items, signature],
  )
  const outdated = items.filter((item) => item.result && item.result.signature !== signature).length
  const over = ready.filter((item) => !item.result!.withinLimit).length
  const kept = ready.filter((item) => item.result!.keptOver !== undefined).length
  const results = useMemo(() => ready.map((item) => item.result!), [ready])
  useUnsavedWork(results.length ? results : null)

  const totalBefore = items.reduce((sum, item) => sum + item.file.size, 0)
  const readyBefore = ready.reduce((sum, item) => sum + item.file.size, 0)
  const readyAfter = ready.reduce((sum, item) => sum + item.result!.blob.size, 0)

  const downloadAll = async () => {
    setSaveError(null)
    if (ready.length === 1) {
      const [{ file, result }] = ready
      triggerDownload(result!.blob, outputName(file, result!.blob))
      return
    }
    try {
      const entries = await Promise.all(
        ready.map(async ({ file, result }) => ({
          name: outputName(file, result!.blob),
          data: new Uint8Array(await result!.blob.arrayBuffer()),
        })),
      )
      const zip = zipStore(withOwnNames(entries))
      triggerDownload(new Blob([zip.slice().buffer as ArrayBuffer], { type: 'application/zip' }), 'compressed.zip')
    } catch {
      setSaveError(
        L(
          'There was not enough memory for one ZIP. Save the pictures one by one.',
          'एक ZIP के लिए मेमोरी कम पड़ गई। तस्वीरें एक-एक करके सेव करें।',
        ),
      )
    }
  }

  const release = (gone: Item[]) => {
    for (const { result } of gone) if (result) URL.revokeObjectURL(result.url)
  }
  const removeItem = (item: Item) =>
    takeOut(
      items,
      setItems,
      items.filter((row) => row.id !== item.id),
      { name: item.file.name, expire: () => release([item]) },
    )
  const clearAll = () => {
    stop()
    setRefused([])
    takeOut(items, setItems, [], { expire: () => release(items) })
  }

  const pdfs = refused.filter(isPdf)
  const strangers = refused.filter((file) => !isPdf(file))
  const openPdfs = () => {
    setHandoff({ files: pdfs, from: 'compress' })
    navigate('/compress-pdf', { state: { handoff: Date.now() } })
  }

  const formats = items.length ? items.map((item) => formatFor(item.file, choices.format)) : null
  const makes = {
    png: formats ? formats.includes('image/png') : choices.format === 'image/png',
    jpeg: formats ? formats.includes('image/jpeg') : ['same', 'image/jpeg'].includes(choices.format),
    webp: formats ? formats.includes('image/webp') : choices.format === 'image/webp',
    lossy: formats ? formats.some((format) => format !== 'image/png') : choices.format !== 'image/png',
  }
  const losesClear =
    makes.jpeg &&
    items.some(
      ({ file }) => /png|webp|gif|svg|avif/.test(file.type) && formatFor(file, choices.format) === 'image/jpeg',
    )
  const compared = items.find((item) => item.id === comparing && item.result)

  const buttons = (
    <>
      <button
        type="button"
        className={ready.length === items.length && !working ? 'btn' : 'btn btn-primary'}
        disabled={!items.length || working || problems.length > 0}
        onClick={() => void run()}
      >
        {working
          ? L('Working…', 'काम चल रहा है…')
          : ready.length && ready.length === items.length
            ? L('Compress again', 'फिर से छोटा करें')
            : items.length > 1
              ? L(`Compress ${items.length} pictures`, `${items.length} तस्वीरें छोटी करें`)
              : L('Compress', 'छोटा करें')}
      </button>
      {ready.length ? (
        <button
          type="button"
          className={ready.length === items.length && !working ? 'btn btn-primary' : 'btn'}
          disabled={working}
          onClick={() => void downloadAll()}
        >
          <Download size={16} aria-hidden="true" />
          {ready.length === 1
            ? L('Download', 'डाउनलोड करें')
            : L(`Download ${ready.length} (ZIP)`, `${ready.length} डाउनलोड करें (ZIP)`)}
        </button>
      ) : null}
    </>
  )

  return (
    <ToolLayout
      title="Resize & compress"
      lede="Make pictures smaller, or meet the exact limits of a form: pixels, centimetres, kilobytes, or all three."
    >
      {!items.length ? (
        <DropZone
          multiple
          accept="image/*,.heic,.heif,.jxl,.pdf"
          sample="photo"
          onFiles={addFiles}
          label={L('Drop pictures to make them smaller', 'छोटी करने के लिए तस्वीरें डालें')}
          hint={L(
            'One or many. JPEG, PNG, WebP, HEIC, AVIF, GIF and BMP.',
            'एक या कई। JPEG, PNG, WebP, HEIC, AVIF, GIF और BMP।',
          )}
        />
      ) : null}

      {refused.length ? (
        <div className="panel cmp-refused" role="alert">
          {pdfs.length ? (
            <p>
              {pdfs.length === 1
                ? L(`“${pdfs[0].name}” is a PDF, not a picture.`, `“${pdfs[0].name}” तस्वीर नहीं, PDF है।`)
                : L(
                    `${pdfs.length} of these files are PDFs, not pictures.`,
                    `इनमें से ${pdfs.length} फ़ाइलें तस्वीर नहीं, PDF हैं।`,
                  )}{' '}
              <button type="button" className="btn btn-sm" onClick={openPdfs}>
                {L('Open in Compress PDF', 'PDF छोटा करने वाले टूल में खोलें')}
              </button>
            </p>
          ) : null}
          {strangers.length ? (
            <p>
              {L('Not a picture, so left out: ', 'तस्वीर नहीं है, इसलिए छोड़ी गई: ')}
              {strangers
                .slice(0, 5)
                .map((file) => file.name)
                .join(', ')}
              {strangers.length > 5 ? L(` and ${strangers.length - 5} more`, ` और ${strangers.length - 5}`) : ''}
            </p>
          ) : null}
          <button
            type="button"
            className="icon-btn icon-btn-sm btn-ghost"
            aria-label={L('Close this message', 'यह संदेश बंद करें')}
            onClick={() => setRefused([])}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <div className="split">
        <section className="panel">
          {items.length ? (
            <>
              <div className="toolbar">
                <div className="toolbar-group">
                  <strong>
                    {L(
                      `${items.length} ${items.length === 1 ? 'picture' : 'pictures'}`,
                      `${items.length} ${items.length === 1 ? 'तस्वीर' : 'तस्वीरें'}`,
                    )}
                  </strong>
                  <span className="muted">· {formatBytes(totalBefore)}</span>
                </div>
                <button type="button" className="btn btn-sm btn-danger" onClick={clearAll}>
                  <Trash2 size={15} aria-hidden="true" />
                  {L('Clear', 'सब हटाएँ')}
                </button>
              </div>
              <ul className="file-list">
                {items.map((item) => {
                  const { file, result } = item
                  const old = !!result && result.signature !== signature
                  const { name } = file
                  return (
                    <li key={item.id} className="file-row cmp-row" data-old={old || undefined}>
                      <Thumb item={item} />
                      <span className="file-row-name cmp-row-name">
                        <span className="cmp-file-name">{name}</span>
                        <span className="file-row-meta">
                          {formatBytes(file.size)}
                          {item.busy ? L(' · working…', ' · काम चल रहा है…') : ''}
                          {result ? (
                            <span
                              className={
                                old || result.blob.size > file.size
                                  ? undefined
                                  : result.withinLimit
                                    ? 'status-ok'
                                    : 'status-bad'
                              }
                            >
                              {' '}
                              <ArrowRight size={12} aria-hidden="true" />{' '}
                              <span className="visually-hidden">{L('now', 'अब')} </span>
                              {formatBytes(result.blob.size)}
                              <span className="cmp-size">
                                {' '}
                                · {result.width} × {result.height}
                              </span>
                              {result.colours && result.blob.type === 'image/png' && result.keptOver === undefined
                                ? L(` · up to ${result.colours} colours`, ` · ${result.colours} रंगों तक`)
                                : ''}
                            </span>
                          ) : null}
                        </span>
                        {old ? (
                          <span className="file-row-meta cmp-note">
                            {L('Made with the earlier settings.', 'पिछली सेटिंग से बनी।')}
                          </span>
                        ) : (
                          <ResultNotes
                            file={file}
                            moves={item.moves}
                            result={result}
                            disabled={working}
                            redo={(extra) => void run([item], extra)}
                          />
                        )}
                        {item.error ? (
                          <ErrorText as="span" className="file-row-meta cmp-note">
                            {item.error}
                          </ErrorText>
                        ) : null}
                      </span>
                      <span className="cmp-row-tools">
                        {result && !old ? (
                          <>
                            <button
                              type="button"
                              className="icon-btn icon-btn-sm"
                              aria-label={L(`Compare ${name} before and after`, `${name} को पहले और बाद में देखें`)}
                              title={L('Before and after', 'पहले और बाद में')}
                              onClick={() => setComparing(item.id)}
                            >
                              <Columns2 size={15} aria-hidden="true" />
                            </button>
                            <CopyImageButton name={name} image={result.blob} />
                            <button
                              type="button"
                              className="icon-btn icon-btn-sm"
                              aria-label={L(`Download ${name}`, `${name} डाउनलोड करें`)}
                              title={L('Download', 'डाउनलोड करें')}
                              onClick={() => triggerDownload(result.blob, outputName(file, result.blob))}
                            >
                              <Download size={15} aria-hidden="true" />
                            </button>
                          </>
                        ) : null}
                        <button
                          type="button"
                          className="icon-btn icon-btn-sm btn-ghost"
                          aria-label={L(`Remove ${name}`, `${name} हटाएँ`)}
                          onClick={() => removeItem(item)}
                        >
                          <X size={15} aria-hidden="true" />
                        </button>
                      </span>
                    </li>
                  )
                })}
              </ul>
              {job ? (
                <JobProgress
                  label={
                    job.total > 1
                      ? L(`Picture ${job.done + 1} of ${job.total}`, `${job.total} में से तस्वीर ${job.done + 1}`)
                      : L('Making the picture smaller…', 'तस्वीर छोटी हो रही है…')
                  }
                  value={job.total > 1 ? job.done / job.total : undefined}
                  onStop={stop}
                />
              ) : null}
              <StatusText className="cmp-over">
                {working
                  ? null
                  : outdated
                    ? L(
                        'You changed the settings. Compress again to use them.',
                        'सेटिंग बदल गई है। उसे लागू करने के लिए फिर से छोटा करें।',
                      )
                    : ready.length
                      ? L(
                          `${ready.length} ready: ${formatBytes(readyBefore)} became ${formatBytes(readyAfter)}.`,
                          `${ready.length} तैयार: ${formatBytes(readyBefore)} से ${formatBytes(readyAfter)}।`,
                        ) +
                        (kept && items.length > 1
                          ? L(
                              ` ${kept} could not be made smaller, so the original was kept.`,
                              ` ${kept} और छोटी नहीं हो सकी, इसलिए मूल रखी गई।`,
                            )
                          : '')
                      : null}
              </StatusText>
              {over && !working ? (
                <ErrorText className="cmp-over" report={false}>
                  {L(
                    `${over} still over the limit. The buttons under ${over === 1 ? 'it' : 'each one'} show what you can do.`,
                    `${over} अब भी सीमा से ऊपर। क्या कर सकते हैं, यह नीचे के बटन बताते हैं।`,
                  )}
                </ErrorText>
              ) : null}
              {saveError ? <ErrorText className="cmp-over">{saveError}</ErrorText> : null}
              <div className="cmp-add">
                <DropZone
                  compact
                  multiple
                  accept="image/*,.heic,.heif,.jxl,.pdf"
                  label={L('Add more pictures', 'और तस्वीरें जोड़ें')}
                  buttonLabel={L('Add', 'जोड़ें')}
                  onFiles={addFiles}
                />
              </div>
            </>
          ) : (
            <p className="muted">
              {L(
                'Nothing here yet. Add pictures above, or do a whole folder.',
                'अभी कुछ नहीं है। ऊपर तस्वीरें डालें, या पूरा फ़ोल्डर एक साथ करें।',
              )}
            </p>
          )}
        </section>
        <aside className="panel">
          <SettingsPanel setup={setup} change={change} preset={preset} onPreset={applyPreset} makes={makes} />
          {losesClear ? (
            <p className="hint">
              {L(
                'JPEG has no see-through areas. They become white.',
                'JPEG में पारदर्शी हिस्से नहीं होते। वे सफ़ेद हो जाते हैं।',
              )}
            </p>
          ) : null}
          {items.length ? <SaveBar panel>{buttons}</SaveBar> : null}
          <p className="hint">
            {L(
              'If a picture would come out bigger at the same size, the original is kept.',
              'अगर उसी आकार में तस्वीर बड़ी बनती है, तो मूल तस्वीर रखी जाती है।',
            )}
          </p>
          <PresetBar
            toolId="compress"
            example={L('Exam photo, 50 KB', 'परीक्षा फ़ोटो, 50 KB')}
            fields={{
              preset: [preset, setPreset, ['custom', ...FORM_PRESETS.map((item) => item.id)]],
              width: [
                choices.width,
                (width: string) => setChoices((now) => ({ ...now, width, sizing: width ? 'exact' : 'same' })),
              ],
              height: [
                choices.height,
                (height: string) =>
                  setChoices((now) => ({ ...now, height, sizing: height || now.width ? 'exact' : 'same' })),
              ],
              fit: [choices.fit, put('fit'), ['contain', 'cover', 'stretch', 'pad']],
              mime: [choices.format, put('format'), [...FORMATS]],
              // Sets saved before there was a choice of aim always meant a limit.
              maxBytes: [
                choices.most,
                (most: string) => {
                  put('most')(most)
                  if (most) setAim('limit')
                },
              ],
              least: [choices.least, put('least')],
              unit: [choices.unit, put('unit'), [...UNITS]],
              dpi: [choices.dpi, put('dpi')],
              percent: [choices.percent, put('percent')],
              pad: [choices.pad, put('pad')],
              quality: [choices.quality, put('quality')],
              colours: [choices.colours, put('colours')],
              sizing: [choices.sizing, put('sizing'), [...SIZINGS]],
              aim: [aim, setAim, [...AIMS]],
            }}
          />
          <FolderBatch
            extensions={EXTENSIONS}
            outputFolder="compressed"
            label={L('Do a whole folder', 'पूरा फ़ोल्डर एक साथ करें')}
            onFilesPicked={addFiles}
            process={async (file) => {
              if (problems.length) {
                throw new Error(L('Correct the settings above first.', 'पहले ऊपर की सेटिंग ठीक करें।'))
              }
              const result = await compressInWorker(file, optionsFor(setup, file))
              const add = (list: string[], when: unknown) => (when ? [...list, file.name] : list)
              setFolderNotes((now) => ({
                over: add(now?.over ?? [], !result.withinLimit),
                stopped: add(now?.stopped ?? [], result.stopped),
                cut: add(now?.cut ?? [], result.withinLimit && result.cutFrom),
              }))
              return { name: outputName(file, result.blob), blob: result.blob }
            }}
          />
          {folderNotes ? (
            <div className="cmp-folder-notes" role="status">
              {(
                [
                  [folderNotes.over, L('Still over the limit', 'अब भी सीमा से ऊपर')],
                  [folderNotes.cut, L('Fewer pixels, to fit the limit', 'सीमा में लाने के लिए पिक्सेल घटे')],
                  [
                    folderNotes.stopped,
                    L('No longer moves, only the first picture was kept', 'अब नहीं चलती, सिर्फ़ पहली तस्वीर रही'),
                  ],
                ] as const
              ).map(([names, label]) =>
                names.length ? (
                  <p key={label} className="hint">
                    <strong>
                      {label} ({names.length}):
                    </strong>{' '}
                    {names.slice(0, 20).join(', ')}
                    {names.length > 20 ? '…' : ''}
                  </p>
                ) : null,
              )}
            </div>
          ) : null}
        </aside>
      </div>
      {items.length ? <SaveBar>{buttons}</SaveBar> : null}
      {items.length ? (
        <section className="panel cmp-send">
          <SendTo
            from="compress"
            share={ready.length > 0}
            files={
              ready.length
                ? filesFromBlobs(
                    ready.map(({ file, result }) => ({ blob: result!.blob, name: outputName(file, result!.blob) })),
                  )
                : items.map((item) => item.file)
            }
          />
        </section>
      ) : null}
      {compared ? (
        <CompareView file={compared.file} result={compared.result!} onClose={() => setComparing(null)} />
      ) : null}
    </ToolLayout>
  )
}
