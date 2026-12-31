import { useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { SeeOnSite } from '../../components/SeeOnSite'
import { FONT_PAIRS as PAIRS } from '../../lib/fontPairs'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'
import { useRemembered } from '../../lib/useRemembered'

export default function PairsTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [pair, setPair] = useState(PAIRS[0].id)
  const [heading, setHeading] = useState('The quiet tools')
  const [body, setBody] = useState('A headline and a paragraph, set in fonts this browser already has.')
  useRemembered('pairs', {
    pair: [pair, setPair, PAIRS.map((item) => item.id)],
    heading: [heading, setHeading],
    body: [body, setBody],
  })
  const chosen = PAIRS.find((item) => item.id === pair) ?? PAIRS[0]
  const css = `h1 { font-family: ${chosen.heading}; }\np { font-family: ${chosen.body}; }`
  const { copied, copy } = useCopied()

  return (
    <ToolLayout title="Font pairs" lede="Heading and body stacks from fonts already on this machine.">
      <div className="split">
        <section className="panel">
          <div className="field">
            <span id="pairs-label">{L('Pair', 'जोड़ी')}</span>
            <div className="pairs-grid" role="radiogroup" aria-labelledby="pairs-label">
              {PAIRS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="radio"
                  aria-checked={item.id === pair}
                  className="pairs-option"
                  onClick={() => setPair(item.id)}
                >
                  <span className="pairs-sample" style={{ fontFamily: item.heading }}>
                    Aa
                  </span>
                  <span className="pairs-name">{L(item.label, item.hi)}</span>
                </button>
              ))}
            </div>
          </div>
          <label className="field">
            <span>{L('Heading', 'शीर्षक')}</span>
            <input className="text-input" value={heading} onChange={(e) => setHeading(e.target.value)} />
          </label>
          <label className="field">
            <span>{L('Body', 'टेक्स्ट')}</span>
            <textarea className="text-input" rows={3} value={body} onChange={(e) => setBody(e.target.value)} />
          </label>
          <label className="field">
            <span>CSS</span>
            <textarea className="code-area" rows={2} readOnly value={css} />
          </label>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void copy(css, 'css')}>
              {copied === 'css' ? L('Copied', 'कॉपी हो गया') : L('Copy CSS', 'CSS कॉपी करें')}
            </button>
            <SeeOnSite from="pairs" text={css} />
          </div>
        </section>
        <aside className="panel pairs-preview">
          <h2 style={{ fontFamily: chosen.heading }}>{heading}</h2>
          <p style={{ fontFamily: chosen.body }}>{body}</p>
          <dl className="pairs-stacks">
            <dt>{L('Heading', 'शीर्षक')}</dt>
            <dd>{chosen.heading}</dd>
            <dt>{L('Body', 'टेक्स्ट')}</dt>
            <dd>{chosen.body}</dd>
          </dl>
        </aside>
      </div>
    </ToolLayout>
  )
}
