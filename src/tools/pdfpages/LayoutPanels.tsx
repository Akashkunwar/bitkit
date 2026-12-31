import { useState } from 'react'
import { DropZone } from '../../components/DropZone'
import { NumberSlider } from '../../components/NumberSlider'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import {
  halvePdf,
  longPagePdf,
  longPlan,
  overlayPdf,
  posterPdf,
  postersPlan,
  type HalveOptions,
  type OverlayOptions,
  type PosterPlan,
} from '../../lib/pdfPosters'
import { PT_PER_MM, type SheetOrientation, type SheetSize } from '../../lib/pdfPageTools'
import { SHEETS, type PanelProps } from './panel'

const A4 = { width: 595.28, height: 841.89 }
const cm = (points: number) => Math.round(points / PT_PER_MM / 10)

/** The finished poster, cut up into its sheets. */
function PosterSketch({ plan, label }: { plan: PosterPlan; label: string }) {
  const { poster, area, overlap, columns, rows } = plan
  const [stepX, stepY] = [area.width - overlap, area.height - overlap]
  const [width, height] = [columns * stepX + overlap, rows * stepY + overlap]
  const line = Math.max(width, height) / 220
  return (
    <svg className="ppt-sheet" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <rect x="0" y="0" width={width} height={height} className="ppt-sheet-paper" style={{ strokeWidth: line }} />
      <rect x="0" y="0" width={poster.width} height={Math.min(height, poster.height)} className="ppt-poster" />
      {Array.from({ length: rows * columns }, (_, i) => {
        const [row, column] = [Math.floor(i / columns), i % columns]
        return (
          <g key={i}>
            <rect
              x={column * stepX}
              y={row * stepY}
              width={area.width}
              height={area.height}
              className="ppt-poster-sheet"
              style={{ strokeWidth: line }}
            />
            {columns * rows <= 60 ? (
              <text
                x={column * stepX + area.width / 2}
                y={row * stepY + area.height / 2}
                className="ppt-sheet-num"
                fontSize={Math.min(area.width, area.height) * 0.22}
              >
                {row + 1}-{column + 1}
              </text>
            ) : null}
          </g>
        )
      })}
    </svg>
  )
}

export function PosterPanel({ main, busy, make }: PanelProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [across, setAcross] = useState(2)
  const [sheet, setSheet] = useState<SheetSize>('a4')
  const [orientation, setOrientation] = useState<SheetOrientation>('auto')
  const [marginMm, setMarginMm] = useState(8)
  const [overlapMm, setOverlapMm] = useState(10)
  const [marks, setMarks] = useState(true)
  const [range, setRange] = useState('')
  const options = { across, sheet, orientation, marginMm, overlapMm, marks, range }
  let plan: PosterPlan | null = null
  let sheets = 0
  let posters = 1
  let problem = ''
  try {
    ;({ plan, sheets, posters } = postersPlan(
      main?.sizes.length ? main.sizes : [A4],
      main ? options : { ...options, range: '' },
    ))
  } catch (err) {
    problem = err instanceof Error ? err.message : String(err)
  }
  const size = plan ? `${cm(plan.poster.width)} × ${cm(plan.poster.height)} cm` : ''

  return (
    <>
      <p className="hint">
        {L(
          'Prints one page large, over several sheets that you trim and glue together.',
          'एक पेज को बड़ा करके कई शीट पर छापता है, जिन्हें काटकर जोड़ना होता है।',
        )}
      </p>
      <div className="ppt-nup">
        <div className="ppt-controls">
          <NumberSlider
            label={L('Sheets side by side', 'साथ-साथ शीट')}
            min={1}
            max={8}
            typedMax={20}
            value={across}
            onChange={(value) => setAcross(Math.max(1, Math.round(value)))}
          />
          <div className="grid-2">
            <label className="field">
              <span>{L('Sheet', 'शीट')}</span>
              <select className="text-input" value={sheet} onChange={(e) => setSheet(e.target.value as SheetSize)}>
                {SHEETS.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{L('Orientation', 'दिशा')}</span>
              <select
                className="text-input"
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as SheetOrientation)}
              >
                <option value="auto">{L('Auto (least paper)', 'अपने आप (सबसे कम काग़ज़)')}</option>
                <option value="portrait">{L('Portrait', 'खड़ा')}</option>
                <option value="landscape">{L('Landscape', 'आड़ा')}</option>
              </select>
            </label>
          </div>
          <div className="grid-2">
            <NumberSlider
              label={L('White edge', 'सफ़ेद किनारा')}
              suffix="mm"
              min={0}
              max={30}
              value={marginMm}
              onChange={setMarginMm}
            />
            <NumberSlider
              label={L('Overlap for glue', 'गोंद के लिए दोहराव')}
              suffix="mm"
              min={0}
              max={40}
              value={overlapMm}
              onChange={setOverlapMm}
            />
          </div>
          <label className="field">
            <span>{L('Pages', 'पेज')}</span>
            <input
              className="text-input"
              value={range}
              placeholder={L('All, or 1-3, 7', 'सभी, या 1-3, 7')}
              onChange={(e) => setRange(e.target.value)}
            />
          </label>
          <label className="row ppt-check">
            <input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} />
            {L('Print glue lines, and the row and place of each sheet', 'गोंद की रेखा और हर शीट की जगह छापें')}
          </label>
        </div>
        {plan ? (
          <div>
            <PosterSketch
              plan={plan}
              label={L(
                `${plan.rows} rows of ${plan.columns} sheets, ${size}`,
                `${plan.columns} शीट की ${plan.rows} कतारें, ${size}`,
              )}
            />
            <p className="hint" role="status">
              {posters > 1
                ? L(
                    `${posters} posters, ${sheets} sheets in all. The first one is ${size}.`,
                    `${posters} पोस्टर, कुल ${sheets} शीट। पहला ${size} का है।`,
                  )
                : L(`${sheets === 1 ? '1 sheet' : `${sheets} sheets`}, ${size}`, `${sheets} शीट, ${size}`)}
            </p>
          </div>
        ) : (
          <p className="hint" role="status">
            {problem}
          </p>
        )}
      </div>
      <div className="row ppt-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!main || busy || !plan}
          onClick={() =>
            void make(async ({ bytes }, base) => {
              const made = await posterPdf(bytes, options)
              return {
                bytes: made.bytes,
                name: `${base}-poster.pdf`,
                told: L(
                  `${made.sheets} sheets. Print them at 100%, not “fit to page”.`,
                  `${made.sheets} शीट। इन्हें 100% पर छापें, “पेज में फ़िट” पर नहीं।`,
                ),
              }
            })
          }
        >
          {L('Make the poster', 'पोस्टर बनाएँ')}
        </button>
      </div>
    </>
  )
}

export function HalvePanel({ main, busy, make }: PanelProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [cut, setCut] = useState<HalveOptions['cut']>('auto')
  const [at, setAt] = useState(50)
  const [secondFirst, setSecondFirst] = useState(false)
  const [keepFirst, setKeepFirst] = useState(false)
  const upright = cut === 'upright' || (cut === 'auto' && (main?.first ? main.first.width >= main.first.height : true))
  return (
    <>
      <p className="hint">
        {L(
          'Cuts each page in two. Good for an A3 scan of an open book, which becomes two A4 pages.',
          'हर पेज को दो में काटता है। खुली किताब के A3 स्कैन के लिए अच्छा, जिससे दो A4 पेज बनते हैं।',
        )}
      </p>
      <div className="doc-seg">
        <Segmented
          label={L('Cut', 'कैसे काटें')}
          value={cut}
          onChange={setCut}
          options={[
            { value: 'auto', label: L('The longer side', 'लंबी तरफ़') },
            { value: 'upright', label: L('Left and right', 'बाएँ और दाएँ') },
            { value: 'level', label: L('Top and bottom', 'ऊपर और नीचे') },
          ]}
        />
      </div>
      <NumberSlider
        label={upright ? L('Cut, from the left', 'कटाई, बाईं ओर से') : L('Cut, from the top', 'कटाई, ऊपर से')}
        suffix="%"
        min={10}
        max={90}
        value={at}
        onChange={setAt}
      />
      <label className="row ppt-check">
        <input type="checkbox" checked={secondFirst} onChange={(e) => setSecondFirst(e.target.checked)} />
        {upright
          ? L('The right half comes first', 'दायाँ हिस्सा पहले आए')
          : L('The lower half comes first', 'नीचे का हिस्सा पहले आए')}
      </label>
      <label className="row ppt-check">
        <input type="checkbox" checked={keepFirst} onChange={(e) => setKeepFirst(e.target.checked)} />
        {L('Leave the first page whole, such as a cover', 'पहला पेज पूरा रखें, जैसे कवर')}
      </label>
      <p className="hint">
        {L(
          'Text stays text. The other half is only hidden on each page, so do not use this to remove something private.',
          'टेक्स्ट टेक्स्ट ही रहता है। दूसरा हिस्सा हर पेज पर बस छिपा रहता है, इसलिए निजी चीज़ हटाने के लिए इसे इस्तेमाल न करें।',
        )}
      </p>
      <div className="row ppt-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!main || busy}
          onClick={() =>
            void make(async ({ bytes }, base) => ({
              bytes: await halvePdf(bytes, { cut, at: at / 100, secondFirst, keepFirst }),
              name: `${base}-halves.pdf`,
            }))
          }
        >
          {L('Cut and download', 'काटें और डाउनलोड करें')}
        </button>
      </div>
    </>
  )
}

export function LongPanel({ main, busy, make }: PanelProps) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [gapMm, setGapMm] = useState(0)
  const [sameWidth, setSameWidth] = useState(true)
  const rough = main?.first
    ? longPlan(
        Array.from({ length: main.pages }, () => main.first!),
        gapMm * PT_PER_MM,
        sameWidth,
      ).pages.length
    : 1
  return (
    <>
      <p className="hint">
        {L(
          'Joins all pages under each other into one tall page, for reading on a screen without breaks.',
          'सब पेजों को एक के नीचे एक जोड़कर एक लंबा पेज बनाता है, स्क्रीन पर बिना रुके पढ़ने के लिए।',
        )}
      </p>
      <NumberSlider
        label={L('Space between pages', 'पेजों के बीच जगह')}
        suffix="mm"
        min={0}
        max={40}
        value={gapMm}
        onChange={setGapMm}
      />
      <label className="row ppt-check">
        <input type="checkbox" checked={sameWidth} onChange={(e) => setSameWidth(e.target.checked)} />
        {L('Make all pages equally wide', 'सब पेज एक जितने चौड़े करें')}
      </label>
      <p className="hint">
        {L('Text stays text, but links stop working.', 'टेक्स्ट टेक्स्ट ही रहता है, पर लिंक काम नहीं करते।')}{' '}
        {rough > 1
          ? L(
              `A PDF page can be 5 metres long at most, so this file becomes about ${rough} long pages.`,
              `PDF का पेज ज़्यादा से ज़्यादा 5 मीटर लंबा हो सकता है, इसलिए इस फ़ाइल के क़रीब ${rough} लंबे पेज बनेंगे।`,
            )
          : null}
      </p>
      <div className="row ppt-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!main || busy}
          onClick={() =>
            void make(async ({ bytes }, base) => {
              const made = await longPagePdf(bytes, { gapMm, sameWidth })
              return {
                bytes: made.bytes,
                name: `${base}-long.pdf`,
                told:
                  made.pages > 1
                    ? L(`It has ${made.pages} long pages.`, `इसमें ${made.pages} लंबे पेज हैं।`)
                    : L('All pages are in one.', 'सब पेज एक में हैं।'),
              }
            })
          }
        >
          {L('Join and download', 'जोड़ें और डाउनलोड करें')}
        </button>
      </div>
    </>
  )
}

type Layer = { name: string; bytes: Uint8Array; pages: number }

export function OverlayPanel({
  main,
  busy,
  make,
  layer,
  onLayer,
}: PanelProps & { layer: Layer | null; onLayer: (files: File[]) => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [behind, setBehind] = useState<'under' | 'over'>('under')
  const [pages, setPages] = useState<OverlayOptions['pages']>('last-repeats')
  const [range, setRange] = useState('')
  return (
    <>
      <p className="hint">
        {L(
          'Lays a letterhead, a frame or a background over every page of the PDF above.',
          'ऊपर वाली PDF के हर पेज पर लेटरहेड, फ़्रेम या पृष्ठभूमि लगाता है।',
        )}
      </p>
      <DropZone
        compact
        camera={false}
        accept="application/pdf,.pdf,image/*"
        label={
          layer
            ? L('Use another letterhead.', 'दूसरा लेटरहेड लें।')
            : L('Drop the letterhead, a PDF or a picture.', 'लेटरहेड डालें, PDF या तस्वीर।')
        }
        buttonLabel={L('Choose letterhead', 'लेटरहेड चुनें')}
        onFiles={onLayer}
      />
      <p className="hint">
        {layer
          ? L(
              `Letterhead: ${layer.name} · ${layer.pages === 1 ? '1 page' : `${layer.pages} pages`}`,
              `लेटरहेड: ${layer.name} · ${layer.pages} पेज`,
            )
          : L('No letterhead yet.', 'लेटरहेड अभी नहीं है।')}
      </p>
      <Segmented
        label={L('Where', 'कहाँ')}
        value={behind}
        onChange={setBehind}
        options={[
          { value: 'under', label: L('Under the text', 'टेक्स्ट के नीचे') },
          { value: 'over', label: L('Over the text', 'टेक्स्ट के ऊपर') },
        ]}
      />
      <p className="hint">
        {behind === 'under'
          ? L(
              'If the letterhead does not show, the pages have a white background of their own. Choose “Over the text” then.',
              'लेटरहेड न दिखे तो पेजों की अपनी सफ़ेद पृष्ठभूमि है। तब “टेक्स्ट के ऊपर” चुनें।',
            )
          : L(
              'A letterhead with a white background covers the text. Choose “Under the text” for one like that.',
              'सफ़ेद पृष्ठभूमि वाला लेटरहेड टेक्स्ट को ढक देता है। उसके लिए “टेक्स्ट के नीचे” चुनें।',
            )}
      </p>
      {layer && layer.pages > 1 ? (
        <label className="field">
          <span>{L('Letterhead pages', 'लेटरहेड के पेज')}</span>
          <select
            className="text-input"
            value={pages}
            onChange={(e) => setPages(e.target.value as OverlayOptions['pages'])}
          >
            <option value="last-repeats">
              {L('Page by page, the last one repeats', 'एक-एक करके, आख़िरी वाला दोहराएँ')}
            </option>
            <option value="loop">{L('Page by page, then from the start again', 'एक-एक करके, फिर शुरू से')}</option>
            <option value="first">{L('Always the first page', 'हमेशा पहला पेज')}</option>
          </select>
        </label>
      ) : null}
      <label className="field">
        <span>{L('Pages', 'पेज')}</span>
        <input
          className="text-input"
          value={range}
          placeholder={L('All, or 1-3, 7', 'सभी, या 1-3, 7')}
          onChange={(e) => setRange(e.target.value)}
        />
      </label>
      <div className="row ppt-actions">
        <button
          type="button"
          className="btn btn-primary"
          disabled={!main || !layer || busy}
          onClick={() =>
            void make(async ({ bytes }, base) => ({
              bytes: await overlayPdf(bytes, layer!.bytes, { behind: behind === 'under', pages, range }),
              name: `${base}-letterhead.pdf`,
            }))
          }
        >
          {L('Add it and download', 'लगाएँ और डाउनलोड करें')}
        </button>
      </div>
    </>
  )
}
