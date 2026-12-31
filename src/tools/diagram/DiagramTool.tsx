import { useEffect, useRef, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { DropZone } from '../../components/DropZone'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { HtmlFrame } from '../../components/HtmlFrame'
import { StatusText } from '../../components/StatusText'
import { downloadNamed } from '../../lib/download'
import { useHandoff } from '../../lib/useHandoff'
import { useCopied } from '../../lib/useCopied'
import { useI18n } from '../../lib/i18n'
import { drawingToPng, drawingToSvg } from '../../lib/diagram/drawingFile'
import { openDiagramEngine, type DiagramEngine, type Drawing } from '../../lib/diagram/engine'
import { asksForMore } from '../../lib/diagram/sealDrawing'
import { useDraft } from '../../lib/drafts'
import './diagram.css'
import { useShareLink } from '../../lib/shareLink'
import { CopyImageButton } from '../../components/CopyImageButton'

type Sample = { en: string; hi: string; code: { en: string; hi: string } }

const SAMPLES: Sample[] = [
  {
    en: 'Flowchart',
    hi: 'फ़्लोचार्ट',
    code: {
      en: `flowchart TD
  A[Drop a file] --> B{What kind?}
  B -->|Image| C[Resize & compress]
  B -->|PDF| D[Shrink or split]
  B -->|Text| E[Format or compare]
  C --> F[Download]
  D --> F
  E --> F`,
      hi: `flowchart TD
  A[फ़ाइल डालें] --> B{किस तरह की?}
  B -->|तस्वीर| C[आकार बदलें]
  B -->|PDF| D[छोटा करें या बाँटें]
  B -->|टेक्स्ट| E[सँवारें या मिलाएँ]
  C --> F[डाउनलोड]
  D --> F
  E --> F`,
    },
  },
  {
    en: 'Sequence',
    hi: 'क्रम',
    code: {
      en: `sequenceDiagram
  participant C as Customer
  participant S as Shop
  participant D as Driver
  C->>S: Order
  S-->>C: Confirm
  S->>D: Hand over
  D->>C: Deliver
  Note over C,D: Same day`,
      hi: `sequenceDiagram
  participant C as ग्राहक
  participant S as दुकान
  participant D as ड्राइवर
  C->>S: ऑर्डर
  S-->>C: पुष्टि
  S->>D: सामान दें
  D->>C: पहुँचाएँ
  Note over C,D: उसी दिन`,
    },
  },
  {
    en: 'Gantt',
    hi: 'गैंट',
    code: {
      en: `gantt
  title Release plan
  dateFormat YYYY-MM-DD
  section Build
  Tools        :done, a1, 2026-01-05, 30d
  Polish       :active, a2, after a1, 20d
  section Ship
  Beta         :a3, after a2, 10d`,
      hi: `gantt
  title काम की योजना
  dateFormat YYYY-MM-DD
  section बनाना
  ढाँचा        :done, a1, 2026-01-05, 30d
  सुधार       :active, a2, after a1, 20d
  section देना
  परख         :a3, after a2, 10d`,
    },
  },
  {
    en: 'Pie',
    hi: 'पाई',
    code: {
      en: `pie title Where the time goes
  "Images" : 42
  "PDFs" : 28
  "Text" : 18
  "Everything else" : 12`,
      hi: `pie title समय कहाँ जाता है
  "तस्वीरें" : 42
  "PDF" : 28
  "टेक्स्ट" : 18
  "बाकी सब" : 12`,
    },
  },
]

/** The drawing on white, the way it is saved. A frame does not scroll, so it shrinks to fit. */
const SHEET_CSS = 'svg { display: block; max-width: 100%; height: auto; margin: 0 auto; }'

export default function DiagramTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [code, setCode] = useState(() => SAMPLES[0].code[language === 'hi' ? 'hi' : 'en'])
  useDraft('diagram', code, setCode)
  useShareLink({ code: [code, setCode] })
  const [drawing, setDrawing] = useState<Drawing | null>(null)
  // The last good drawing stays in view while the text is being changed.
  const [svg, setSvg] = useState('')
  const [engine, setEngine] = useState<DiagramEngine | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  const [fileError, setFileError] = useState('')
  const drawn = useRef(false)
  const { copied, copy } = useCopied()

  const openFile = (file: File) => {
    setFileError('')
    file.text().then(setCode, () => setFileError(L('That file could not be read.', 'वह फ़ाइल पढ़ी नहीं जा सकी।')))
  }

  useHandoff((payload) => {
    if (payload.text) setCode(payload.text)
    else if (payload.files?.[0]) openFile(payload.files[0])
  })

  useEffect(() => {
    let live = true
    let opened: DiagramEngine | null = null
    openDiagramEngine().then(
      (next) => {
        if (!live) return next.close()
        opened = next
        setEngine(next)
      },
      () => live && setFailed(true),
    )
    return () => {
      live = false
      opened?.close()
      setEngine(null)
    }
  }, [attempt])

  useEffect(() => {
    if (!engine) return
    let live = true
    const draw = async () => {
      drawn.current = true
      const next: Drawing | null = code.trim() ? await engine.draw(code) : null
      if (!live) return
      if (next && 'problem' in next && next.problem === 'engine') {
        setFailed(true)
        return
      }
      setDrawing(next)
      if (!next) setSvg('')
      else if ('svg' in next) setSvg(next.svg)
    }
    // Straight away the first time, then once typing pauses.
    const timer = window.setTimeout(() => void draw(), drawn.current ? 200 : 0)
    return () => {
      live = false
      window.clearTimeout(timer)
    }
  }, [code, engine])

  const retry = () => {
    setFailed(false)
    setAttempt((n) => n + 1)
  }

  const explain = (problem: Drawing | null): string => {
    if (!problem || 'svg' in problem) return ''
    if (problem.problem === 'line') {
      return L(
        `Something near line ${problem.line} is not Mermaid. Check its arrows, brackets and quotes.`,
        `पंक्ति ${problem.line} के पास कुछ Mermaid जैसा नहीं है। तीर, कोष्ठक और उद्धरण चिह्न जाँचें।`,
      )
    }
    if (problem.problem === 'kind') {
      return L(
        'Start with the kind of diagram, such as "flowchart TD", "sequenceDiagram" or "pie".',
        'पहली पंक्ति में आरेख का प्रकार लिखें, जैसे "flowchart TD", "sequenceDiagram" या "pie"।',
      )
    }
    if (problem.problem === 'long') {
      return L(
        'That is more than 50,000 characters, too much for one diagram. Split it into parts.',
        'यह 50,000 अक्षरों से ज़्यादा है, एक आरेख के लिए बहुत बड़ा। इसे हिस्सों में बाँटें।',
      )
    }
    const detail = problem.problem === 'other' ? problem.detail : ''
    return detail
      ? L(`This could not be drawn. Mermaid says: ${detail}`, `यह बन नहीं सका। Mermaid का संदेश: ${detail}`)
      : L('This could not be drawn.', 'यह बन नहीं सका।')
  }

  const problem = explain(drawing)
  const ready = Boolean(svg && drawing && 'svg' in drawing)
  const working = !engine && !failed

  const savePng = () => {
    setFileError('')
    drawingToPng(svg)
      .then((blob) => void downloadNamed(blob, 'diagram.png'))
      .catch(() =>
        setFileError(
          L(
            'This browser could not make the PNG. Save the SVG instead.',
            'यह ब्राउज़र PNG नहीं बना सका। इसकी जगह SVG सेव करें।',
          ),
        ),
      )
  }

  return (
    <ToolLayout
      title="Diagram"
      lede={L(
        'Write Mermaid text and get a drawing to save as SVG or PNG.',
        'Mermaid लिखें, SVG या PNG में आरेख पाएँ।',
      )}
    >
      <DropZone
        sample="diagram"
        accept=".mmd,.txt,.md,text/plain"
        label={L('Drop a .mmd or text file, or write below.', '.mmd या टेक्स्ट फ़ाइल डालें, या नीचे लिखें।')}
        compact
        onFiles={(files) => {
          if (files[0]) openFile(files[0])
        }}
      />

      <div className="chip-row diagram-samples" role="group" aria-label={L('Samples', 'नमूने')}>
        {SAMPLES.map((sample) => (
          <button
            key={sample.en}
            type="button"
            className="chip"
            onClick={() => setCode(sample.code[language === 'hi' ? 'hi' : 'en'])}
          >
            {L(sample.en, sample.hi)}
          </button>
        ))}
      </div>

      <div className="diff-panes diagram-panes">
        <label className="field">
          <span>{L('Mermaid text', 'Mermaid टेक्स्ट')}</span>
          <textarea
            className="code-area editor"
            rows={16}
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
        <div className="field">
          <span>{L('Drawing', 'आरेख')}</span>
          <div className="diagram-preview" data-sheet={svg !== '' && !failed} data-stale={svg !== '' && !ready}>
            {failed ? (
              <div className="diagram-failed">
                <ErrorText>
                  {L(
                    'The drawing engine did not load. It needs a connection once, then works offline.',
                    'आरेख बनाने वाला इंजन लोड नहीं हुआ। इसे एक बार इंटरनेट चाहिए, फिर यह ऑफ़लाइन चलता है।',
                  )}
                </ErrorText>
                <button type="button" className="btn btn-primary" onClick={retry}>
                  {L('Try again', 'फिर कोशिश करें')}
                </button>
              </div>
            ) : svg ? (
              <HtmlFrame title={L('Drawing', 'आरेख')} html={svg} css={SHEET_CSS} />
            ) : null}
            <StatusText tone="quiet">
              {working ? L('Loading the drawing engine…', 'आरेख बनाने वाला इंजन लोड हो रहा है…') : null}
            </StatusText>
          </div>
        </div>
      </div>

      <ErrorText>{failed ? '' : problem}</ErrorText>
      <ErrorText>{fileError}</ErrorText>
      {asksForMore(code) && !failed ? (
        <p className="hint">
          {L(
            'Pictures in labels, and pictures or styles from other sites, are left out. A picture shape can hold a data: address.',
            'लेबल की तस्वीरें, और दूसरी साइटों की तस्वीरें या स्टाइल, छोड़ दी जाती हैं। तस्वीर वाली आकृति में data: पता चल सकता है।',
          )}
        </p>
      ) : null}

      <div className="row diagram-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!ready}
          onClick={() => void downloadNamed(new Blob([drawingToSvg(svg)], { type: 'image/svg+xml' }), 'diagram.svg')}
        >
          {L('Download SVG', 'SVG डाउनलोड करें')}
        </button>
        <button type="button" className="btn" disabled={!ready} onClick={savePng}>
          {L('Download PNG', 'PNG डाउनलोड करें')}{' '}
        </button>
        <CopyImageButton image={ready ? () => drawingToPng(svg) : null} />
        <button type="button" className="btn" disabled={!ready} onClick={() => void copy(drawingToSvg(svg), 'svg')}>
          {copied === 'svg' ? L('Copied', 'कॉपी हुआ') : L('Copy SVG', 'SVG कॉपी करें')}
        </button>
      </div>

      <SendTo from="diagram" text={code} />
    </ToolLayout>
  )
}
