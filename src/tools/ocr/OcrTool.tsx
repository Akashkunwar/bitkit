import { X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { PdfGate } from '../../components/PdfGate'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { useDraft } from '../../lib/drafts'
import { formatBytes } from '../../lib/format'
import { useI18n } from '../../lib/i18n'
import type { OcrLayout } from '../../lib/ocr'
import { OCR_LANGUAGES, ocrAsks } from '../../lib/ocrLanguages'
import { warmPdfJs } from '../../lib/pdfJs'
import { useToolSettings } from '../../lib/prefs'
import { useUnsavedWork } from '../../lib/unsaved'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { OcrPageView } from './OcrPageView'
import { OcrSave } from './OcrSave'
import { languagesOf, useOcrPages, type OcrSettings } from './useOcrPages'
import './ocr.css'

const CODES = OCR_LANGUAGES.map(({ code }) => code)

export default function OcrTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { settings, update } = useToolSettings<OcrSettings>(
    'ocr',
    {
      language: language === 'hi' ? 'hin' : 'eng',
      english: true,
      layout: 'columns',
      autoTurn: true,
      straighten: true,
      again: false,
    },
    { language: CODES, layout: ['columns', 'rows'] },
  )
  const ocr = useOcrPages(settings)
  const { sources, slots, pages, now, waiting } = ocr
  const [shown, setShown] = useState(0)
  /** Text from before a refresh. The files are gone by then. */
  const [kept, setKept] = useState('')
  const [made, setMade] = useState<File[]>([])
  const { copied, copy } = useCopied()
  useWarmEngine(warmPdfJs)
  useHandoff((payload) => {
    if (payload.files?.length) void ocr.add(payload.files)
  })

  const read = useMemo(() => slots.filter(({ key }) => pages[key]), [slots, pages])
  const text = useMemo(
    () =>
      read
        .map(({ key }) => pages[key].text.trim())
        .filter(Boolean)
        .join('\n\n'),
    [read, pages],
  )
  const words = sources.length ? text : kept
  useDraft('ocr', words, setKept)
  useUnsavedWork(words || null)
  // What was made before belongs to the pages as they were then.
  useEffect(() => setMade([]), [pages, slots])
  useEffect(() => setShown((at) => Math.max(0, Math.min(at, slots.length - 1))), [slots.length])

  const asks = ocrAsks(languagesOf(settings))
  const chosen = OCR_LANGUAGES.find(({ code }) => code === settings.language)!
  const askNames = asks.codes.map((code) => OCR_LANGUAGES.find((entry) => entry.code === code)!.name[language])
  const size = formatBytes(asks.bytes)
  const count = waiting.length
  const what = count === 1 ? L('1 page', '1 पेज') : L(`${count} pages`, `${count} पेज`)
  const readBefore = count > 0 && waiting.every(({ key }) => pages[key])
  const start = readBefore ? L(`Read ${what} again`, `${what} दोबारा पढ़ें`) : L(`Read ${what}`, `${what} पढ़ें`)
  const failed = slots.filter(({ key }) => ocr.problems[key])
  const own = read.filter(({ key }) => pages[key].own).length
  const empty = read.filter(({ key }) => !pages[key].text.trim()).length

  const step = now?.step
  const label = !now
    ? ''
    : step?.step === 'download'
      ? L(`Downloading the reading engine: ${step.percent}%`, `पढ़ने वाला इंजन डाउनलोड हो रहा है: ${step.percent}%`)
      : step?.step === 'engine'
        ? L('Starting the engine…', 'इंजन शुरू हो रहा है…')
        : L(`Reading page ${now.at} of ${now.of}`, `${now.of} में से पेज ${now.at} पढ़ा जा रहा है`)

  const done = [
    read.length
      ? read.length === 1
        ? L('1 page read.', '1 पेज पढ़ा गया।')
        : L(`${read.length} pages read.`, `${read.length} पेज पढ़े गए।`)
      : '',
    own
      ? L(`${own} already had text, which was taken as it is.`, `${own} में टेक्स्ट पहले से था, उसे वैसे ही लिया गया।`)
      : '',
    empty ? L(`No text was found on ${empty}.`, `${empty} पर टेक्स्ट नहीं मिला।`) : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <ToolLayout
      title="OCR"
      lede={L(
        'Turn scans, photos and screenshots into text you can copy, or into a PDF you can search.',
        'स्कैन, फ़ोटो और स्क्रीनशॉट को कॉपी होने वाले टेक्स्ट में या खोजी जा सकने वाली PDF में बदलें।',
      )}
    >
      <div className="split">
        <section className="panel">
          <DropZone
            multiple
            camera
            sample="receipt"
            accept="image/*,application/pdf,.pdf"
            compact={sources.length > 0}
            label={
              sources.length
                ? L('Add more pictures or PDFs', 'और तस्वीरें या PDF जोड़ें')
                : L('Drop scanned PDFs, photos or screenshots.', 'स्कैन की हुई PDF, फ़ोटो या स्क्रीनशॉट डालें।')
            }
            onFiles={(files) => void ocr.add(files)}
          />
          <PdfGate gate={ocr.gate} />
          <StatusText busy={ocr.opening && L('Opening the PDF…', 'PDF खुल रही है…')} />
          {sources.length ? (
            <ul className="file-list ocr-files">
              {sources.map(({ id, file, pages: total }) => (
                <li key={id} className="file-row ocr-file">
                  <span className="file-row-name" title={file.name}>
                    {file.name}
                  </span>
                  <span className="file-row-meta">
                    {[total > 1 ? L(`${total} pages`, `${total} पेज`) : '', formatBytes(file.size)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={L(`Remove ${file.name}`, `${file.name} हटाएँ`)}
                    onClick={() => ocr.remove(id)}
                  >
                    <X size={16} aria-hidden="true" />
                  </button>
                  {total > 1 ? (
                    <label className="field ocr-range">
                      <span>{L('Pages', 'पेज')}</span>
                      <input
                        className="text-input"
                        inputMode="text"
                        autoComplete="off"
                        placeholder={L('All, or 1-3, 8', 'सभी, या 1-3, 8')}
                        aria-invalid={ocr.badRanges.has(id)}
                        value={ocr.ranges[id] ?? ''}
                        disabled={!!now}
                        onChange={(event) => ocr.setRange(id, event.target.value)}
                      />
                    </label>
                  ) : null}
                  {ocr.badRanges.has(id) ? (
                    <ErrorText report={false}>
                      {L(
                        `Write pages from 1 to ${total}, such as 1-3, 8.`,
                        `1 से ${total} तक के पेज लिखें, जैसे 1-3, 8।`,
                      )}
                    </ErrorText>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </section>

        <aside className="panel">
          <fieldset className="ocr-settings" disabled={!!now}>
            <legend className="visually-hidden">{L('How to read', 'कैसे पढ़ना है')}</legend>
            <label className="field">
              <span>{L('Language on the page', 'पेज की भाषा')}</span>
              <select
                value={settings.language}
                onChange={(event) => update({ language: event.target.value as OcrSettings['language'] })}
              >
                {OCR_LANGUAGES.map(({ code, name, own: native }) => (
                  <option key={code} value={code}>
                    {name[language] === native ? native : `${name[language]} (${native})`}
                  </option>
                ))}
              </select>
            </label>
            {settings.language === 'eng' ? null : (
              <label className="ocr-check">
                <input
                  type="checkbox"
                  checked={settings.english}
                  onChange={(event) => update({ english: event.target.checked })}
                />
                <span>
                  {L(
                    `The page has both ${chosen.name.en} and English`,
                    `पेज पर ${chosen.name.hi} और अंग्रेज़ी दोनों हैं`,
                  )}
                </span>
              </label>
            )}
            <Segmented<OcrLayout>
              label={L('Layout', 'लेआउट')}
              value={settings.layout}
              block
              options={[
                { value: 'columns', label: L('Paragraphs and columns', 'पैराग्राफ़ और कॉलम') },
                { value: 'rows', label: L('Bill or table', 'बिल या टेबल') },
              ]}
              onChange={(layout) => update({ layout })}
            />
            <label className="ocr-check">
              <input
                type="checkbox"
                checked={settings.autoTurn}
                onChange={(event) => update({ autoTurn: event.target.checked })}
              />
              <span>{L('Turn pages that lie on their side or upside down', 'आड़े या उल्टे पेज सीधे घुमाएँ')}</span>
            </label>
            <label className="ocr-check">
              <input
                type="checkbox"
                checked={settings.straighten}
                onChange={(event) => update({ straighten: event.target.checked })}
              />
              <span>{L('Straighten pages that lean', 'तिरछे पेज सीधे करें')}</span>
            </label>
            {sources.some(({ pdf }) => pdf) ? (
              <label className="ocr-check">
                <input
                  type="checkbox"
                  checked={settings.again}
                  onChange={(event) => update({ again: event.target.checked })}
                />
                <span>
                  {L(
                    'Also read PDF pages that already have text',
                    'जिन PDF पेजों में टेक्स्ट पहले से है, उन्हें भी पढ़ें',
                  )}
                  <span className="hint">
                    {L(
                      'For text that copies as nonsense. In the new PDF these pages become pictures.',
                      'जब कॉपी करने पर टेक्स्ट गड़बड़ आए। नई PDF में ये पेज तस्वीर बन जाएँगे।',
                    )}
                  </span>
                </span>
              </label>
            ) : null}
          </fieldset>
          {asks.ids.length ? (
            <p className="banner ocr-consent">
              {L(
                `Reading ${askNames.join(' and ')} needs a download of ${size} from this site. It is kept for next time. Your files stay on this device.`,
                `${askNames.join(' और ')} पढ़ने के लिए इसी साइट से ${size} डाउनलोड होगा। यह अगली बार के लिए रखा जाता है। आपकी फ़ाइलें इसी डिवाइस पर रहती हैं।`,
              )}
            </p>
          ) : null}
          {now ? (
            <JobProgress
              label={label}
              value={step?.step === 'engine' ? undefined : step?.step === 'download' ? step.percent / 100 : now.part}
              onStop={ocr.stop}
            />
          ) : count ? (
            <button type="button" className="btn btn-primary" onClick={() => void ocr.read(waiting)}>
              {asks.ids.length
                ? L(`Download ${size} and read ${what}`, `${size} डाउनलोड करें और ${what} पढ़ें`)
                : start}
            </button>
          ) : null}
          <StatusText tone={sources.length ? undefined : 'quiet'}>
            {now
              ? null
              : done ||
                (sources.length ? null : L('Choose a picture or a PDF first.', 'पहले कोई तस्वीर या PDF चुनें।'))}
          </StatusText>
          <ErrorText>{ocr.error}</ErrorText>
          {failed.length && !now ? (
            <ErrorText>
              {failed.length === 1
                ? `${pageName(failed[0], L)}: ${ocr.problems[failed[0].key]}`
                : L(
                    `${failed.length} pages could not be read: ${failed.map((slot) => pageName(slot, L)).join(', ')}.`,
                    `${failed.length} पेज पढ़े नहीं जा सके: ${failed.map((slot) => pageName(slot, L)).join(', ')}।`,
                  )}
            </ErrorText>
          ) : null}
          {read.length ? null : (
            <p className="hint">
              {L(
                'Best with sharp, printed text. Handwriting is unreliable. Check numbers before you use them.',
                'साफ़ छपे टेक्स्ट पर सबसे अच्छा काम करता है। हाथ की लिखावट पर भरोसा न करें। नंबर इस्तेमाल करने से पहले जाँच लें।',
              )}
            </p>
          )}
        </aside>
      </div>

      {slots.length ? (
        <OcrPageView
          ocr={ocr}
          shown={shown}
          onShow={setShown}
          download={asks.ids.length ? size : ''}
          pageName={(slot) => pageName(slot, L)}
        />
      ) : null}

      {!sources.length && kept ? (
        <section className="panel">
          <label className="field">
            <span>{L('Text from before', 'पहले का टेक्स्ट')}</span>
            <textarea
              className="code-area ocr-area"
              rows={12}
              value={kept}
              onChange={(event) => setKept(event.target.value)}
            />
          </label>
        </section>
      ) : null}

      {words ? (
        <section className="panel" aria-label={L('Save the text', 'टेक्स्ट सेव करें')}>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void copy(words, 'ocr')}>
              {copied === 'ocr'
                ? L('Copied', 'कॉपी हुआ')
                : read.length > 1
                  ? L('Copy all text', 'पूरा टेक्स्ट कॉपी करें')
                  : L('Copy text', 'टेक्स्ट कॉपी करें')}
            </button>
          </div>
          <OcrSave ocr={ocr} settings={settings} text={words} made={made} onMade={setMade} />
          <SendTo
            from="ocr"
            share={made.length ? true : 'text'}
            files={made.length ? made : sources.map(({ file }) => file)}
            text={words}
          />
        </section>
      ) : null}
    </ToolLayout>
  )
}

function pageName(
  { source, index }: { source: { file: File; pages: number }; index: number },
  L: (en: string, hi: string) => string,
): string {
  return source.pages > 1 ? `${source.file.name}, ${L(`page ${index + 1}`, `पेज ${index + 1}`)}` : source.file.name
}
