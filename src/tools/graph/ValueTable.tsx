import { useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { pointText, type Curve } from '../../lib/graph'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import type { Line } from './draw'
import { NumberBox } from './Sliders'

const ROWS = 11

/** The values of every y = f(x) line at even steps of x. */
export function ValueTable({ lines }: { lines: readonly Line[] }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [from, setFrom] = useState(-5)
  const [step, setStep] = useState(1)
  const { copied, copy } = useCopied(1600)
  const curves = lines.filter((line) => line.plot.kind === 'curve')
  const rows = Array.from({ length: ROWS }, (_, i) => Number((from + step * i).toPrecision(12)))
  const text = (value: number) => (Number.isFinite(value) ? pointText(value, 1) : '—')
  const value = (line: Line, x: number) => text((line.plot as Curve).f(x))
  const all = () =>
    [['x', ...curves.map((line) => line.text)], ...rows.map((x) => [text(x), ...curves.map((line) => value(line, x))])]
      .map((row) => row.join('\t'))
      .join('\n')

  return (
    <details className="panel graph-table">
      <summary>{L('Table of values', 'मानों की तालिका')}</summary>
      {curves.length ? (
        <>
          <div className="graph-fields">
            <div className="field">
              <span aria-hidden="true">{L('Start at x =', 'शुरू x =')}</span>
              <NumberBox label={L('Start at x', 'x कहाँ से शुरू')} value={from} onChange={setFrom} />
            </div>
            <div className="field">
              <span aria-hidden="true">{L('Step', 'हर बार बढ़ाएँ')}</span>
              <NumberBox
                label={L('Step', 'हर बार बढ़ाएँ')}
                value={step}
                onChange={(next) => next !== 0 && setStep(next)}
              />
            </div>
            <button type="button" className="btn btn-sm" onClick={() => void copy(all())}>
              {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
              {copied ? L('Copied', 'कॉपी हो गया') : L('Copy table', 'तालिका कॉपी करें')}
            </button>
          </div>
          <div className="graph-scroll" role="region" tabIndex={0} aria-label={L('Table of values', 'मानों की तालिका')}>
            <table>
              <thead>
                <tr>
                  <th scope="col">x</th>
                  {curves.map((line) => (
                    <th scope="col" key={line.number}>
                      {line.number}: {line.text}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((x, index) => (
                  <tr key={index}>
                    <th scope="row">{text(x)}</th>
                    {curves.map((line) => (
                      <td key={line.number}>{value(line, x)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        <p className="hint">{L('Write a line such as y = x^2 first.', 'पहले y = x^2 जैसी कोई पंक्ति लिखें।')}</p>
      )}
    </details>
  )
}
