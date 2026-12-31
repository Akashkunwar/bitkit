import { useMemo } from 'react'
import { Check, Copy } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { flatten, readColourList } from '../../lib/colourText'
import { apcaContrast, contrastRatio, ratioText, rgbToHex, type Rgb } from '../../lib/contrast'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import { GOAL_RATIO, type ContrastSettings, type ContrastUpdate } from './settings'

const WHITE: Rgb = { r: 255, g: 255, b: 255 }
/** 24 colours are 576 cells, about as many as a phone draws at once without a wait. */
const MOST = 24

type Props = {
  settings: ContrastSettings
  update: ContrastUpdate
  onOpen: (fg: string, bg: string) => void
}

export function ContrastGrid({ settings, update, onOpen }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const { goal, apca, list } = settings
  const need = GOAL_RATIO[goal]

  const { colours, skipped, total } = useMemo(() => {
    const read = readColourList(list)
    return {
      skipped: read.skipped,
      total: read.colours.length,
      colours: read.colours.slice(0, MOST).map(({ name, colour }) => {
        const rgb = flatten(colour, WHITE)
        return { name, rgb, hex: rgbToHex(rgb) }
      }),
    }
  }, [list])

  const pairs = colours.flatMap((back, y) =>
    colours.slice(y + 1).map((front) => ({ back, front, ratio: contrastRatio(front.rgb, back.rgb) })),
  )
  const passing = pairs.filter((pair) => pair.ratio >= need)

  const label = ({ name, hex }: { name: string; hex: string }) => name || hex
  const asCsv = () => {
    const cell = (text: string) => (/[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text)
    return [
      ['background \\ text', ...colours.map(label)],
      ...colours.map((back) => [label(back), ...colours.map((front) => ratioText(contrastRatio(front.rgb, back.rgb)))]),
    ]
      .map((row) => row.map(cell).join(','))
      .join('\n')
  }

  return (
    <div className="stack">
      <section className="panel">
        <label className="field">
          <span>{L('Your colours, one on each line', 'आपके रंग, हर लाइन में एक')}</span>
          <textarea
            className="code-area"
            rows={7}
            spellCheck={false}
            value={list}
            placeholder={'Brand: #1c5e41\n#ffffff'}
            onChange={(event) => update({ list: event.target.value })}
          />
        </label>
        <p className="hint">
          {L(
            'A name before the colour is optional. CSS variables, SCSS and a Tailwind config can be pasted as they are.',
            'रंग से पहले नाम लिखना ज़रूरी नहीं। CSS वेरिएबल, SCSS या Tailwind कॉन्फ़िग जैसा है वैसा पेस्ट कर सकते हैं।',
          )}
        </p>
        {skipped.length ? (
          <ErrorText report={false}>
            {L(
              `Could not read ${skipped.length === 1 ? 'this' : `${skipped.length} colours`}: ${skipped.slice(0, 4).join(', ')}`,
              `यह रंग नहीं पढ़ा जा सका: ${skipped.slice(0, 4).join(', ')}`,
            )}
          </ErrorText>
        ) : null}
        <Segmented
          label={L('Needed for', 'किसके लिए')}
          value={goal}
          onChange={(next) => update({ goal: next })}
          options={[
            { value: 'text', label: L('Body text, 4.5', 'सामान्य टेक्स्ट, 4.5') },
            { value: 'large', label: L('Large text and icons, 3', 'बड़ा टेक्स्ट और आइकन, 3') },
            { value: 'strict', label: L('Strict, 7', 'सख्त, 7') },
          ]}
        />
        <label className="row contrast-option">
          <input type="checkbox" checked={apca} onChange={(event) => update({ apca: event.target.checked })} />
          {L('Also show the APCA figure', 'APCA का मान भी दिखाएँ')}
        </label>
      </section>

      {colours.length < 2 ? (
        <p className="hint">{L('Add at least two colours.', 'कम से कम दो रंग लिखें।')}</p>
      ) : (
        <section className="panel">
          <div className="toolbar">
            <p role="status" className="contrast-count">
              {L(
                `${passing.length} of ${pairs.length} pairs reach ${need} : 1.`,
                `${pairs.length} में से ${passing.length} जोड़ियाँ ${need} : 1 तक पहुँचती हैं।`,
              )}
            </p>
            <button type="button" className="btn btn-sm" onClick={() => void copy(asCsv(), 'csv')}>
              {copied === 'csv' ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied === 'csv' ? L('Copied', 'कॉपी हो गया') : L('Copy as CSV', 'CSV कॉपी करें')}
            </button>
          </div>
          {total > MOST ? (
            <p className="hint">
              {L(
                `Only the first ${MOST} of ${total} colours are shown.`,
                `${total} में से पहले ${MOST} रंग दिखाए गए हैं।`,
              )}
            </p>
          ) : null}
          <div
            className="contrast-grid-wrap"
            tabIndex={0}
            role="region"
            aria-label={L('Contrast grid', 'कंट्रास्ट तालिका')}
          >
            <table className="contrast-grid">
              <thead>
                <tr>
                  <th scope="col">
                    <span>{L('Background ↓ Text →', 'पृष्ठभूमि ↓ टेक्स्ट →')}</span>
                  </th>
                  {colours.map((colour, x) => (
                    <th scope="col" key={x}>
                      <span className="contrast-swatch" style={{ background: colour.hex }} />
                      <span dir="auto">{label(colour)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {colours.map((back, y) => (
                  <tr key={y}>
                    <th scope="row">
                      <span className="contrast-swatch" style={{ background: back.hex }} />
                      <span dir="auto">{label(back)}</span>
                    </th>
                    {colours.map((front, x) => {
                      if (x === y)
                        return (
                          <td key={x} aria-label={L('Same colour', 'वही रंग')}>
                            <span aria-hidden="true">·</span>
                          </td>
                        )
                      const ratio = contrastRatio(front.rgb, back.rgb)
                      const pass = ratio >= need
                      const shown = ratioText(ratio)
                      const verdict = pass ? L('passes', 'पास') : L('fails', 'फ़ेल')
                      const lc = apca ? apcaContrast(front.rgb, back.rgb) : 0
                      return (
                        <td key={x}>
                          <button
                            type="button"
                            className="contrast-cell"
                            data-pass={pass}
                            aria-label={L(
                              `${label(front)} on ${label(back)}, ${shown} to 1, ${verdict}. Open this pair.`,
                              `${label(back)} पर ${label(front)}, ${shown} : 1, ${verdict}। यह जोड़ी खोलें।`,
                            )}
                            onClick={() => onOpen(front.hex, back.hex)}
                          >
                            <span className="contrast-cell-sample" style={{ background: back.hex, color: front.hex }}>
                              Aa
                            </span>
                            <span className="contrast-cell-ratio">
                              {pass ? '✓' : '✕'} {shown}
                            </span>
                            {apca ? (
                              <span className="contrast-cell-lc">
                                Lc {lc < 0 ? '−' : ''}
                                {Math.abs(lc).toFixed(0)}
                              </span>
                            ) : null}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">
            {L('Press a pair to look at it more closely.', 'पास से देखने के लिए कोई जोड़ी दबाएँ।')}
          </p>
          <SendTo from="contrast" text={asCsv()} />
        </section>
      )}
    </div>
  )
}
