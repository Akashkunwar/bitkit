import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { ToolLayout } from '../../components/ToolLayout'
import { plainDigits } from '../../lib/digits'
import { useI18n } from '../../lib/i18n'
import { COMMON_RATIOS, nearRatio, simplestRatio } from '../../lib/ratio'
import { useShareLink } from '../../lib/shareLink'
import { useCopied } from '../../lib/useCopied'
import './ratio.css'

/** "1,920" and "१९२०" are 1920 too. */
const typedNumber = (text: string) => plainDigits(text).replace(/,(?=\d{3}(?:\D|$))/g, '')

const short = (value: number) => String(Number(value.toPrecision(10)))

/** The shape of a width and height, and the other side when one side changes. */
export default function RatioTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const [width, setWidth] = useState('1920')
  const [height, setHeight] = useState('1080')
  // The side typed last is kept; the other follows from the ratio.
  const [resize, setResize] = useState('1280')
  const [side, setSide] = useState<'width' | 'height'>('width')
  useShareLink({
    width: [width, setWidth],
    height: [height, setHeight],
    resize: [resize, setResize],
    side: [side, setSide, ['width', 'height']],
  })

  const ratio = simplestRatio(width, height)
  const label = ratio ? `${ratio.width}:${ratio.height}` : ''
  const near = ratio ? nearRatio(Number(width), Number(height)) : null
  const size = Number(resize)
  const known = ratio && resize.trim() && size > 0 && Number.isFinite(size)
  const other = known
    ? short(side === 'width' ? (size * Number(height)) / Number(width) : (size * Number(width)) / Number(height))
    : ''
  const newWidth = side === 'width' ? resize : other
  const newHeight = side === 'height' ? resize : other

  const box = (text: string, value: string, change: (next: string) => void) => (
    <label className="field">
      <span>{text}</span>
      <input
        className="text-input"
        inputMode="decimal"
        value={value}
        onChange={(event) => change(typedNumber(event.target.value))}
      />
    </label>
  )

  return (
    <ToolLayout
      title="Aspect ratio calculator"
      lede="Find the shape of a picture or screen, and the new height when you change the width."
    >
      <div className="split">
        <section className="panel stack">
          <h2 className="dz-heading">{L('Your size', 'आपका आकार')}</h2>
          <div className="ratio-pair">
            {box(L('Width', 'चौड़ाई'), width, setWidth)}
            <button
              type="button"
              className="icon-btn"
              aria-label={L('Swap width and height', 'चौड़ाई और ऊँचाई बदलें')}
              title={L('Swap', 'अदला-बदली')}
              onClick={() => {
                setWidth(height)
                setHeight(width)
              }}
            >
              <ArrowLeftRight size={17} aria-hidden="true" />
            </button>
            {box(L('Height', 'ऊँचाई'), height, setHeight)}
          </div>
          <div>
            <p className="field-label" id="ratio-common">
              {L('Or start from a common shape', 'या किसी आम आकार से शुरू करें')}
            </p>
            <div className="ratio-common" role="group" aria-labelledby="ratio-common">
              {COMMON_RATIOS.map((common) => {
                const name = `${common.width}:${common.height}`
                return (
                  <button
                    key={name}
                    type="button"
                    className="ratio-shape"
                    aria-pressed={label === name}
                    onClick={() => {
                      setWidth(String(common.width))
                      setHeight(String(common.height))
                    }}
                  >
                    <span className="ratio-box" aria-hidden="true">
                      <span
                        style={{ aspectRatio: `${common.width} / ${common.height}` }}
                        data-tall={common.height > common.width}
                      />
                    </span>
                    <span>
                      <strong>{name}</strong>
                      <span>{language === 'hi' ? common.hi : common.en}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </section>
        <section className="panel stack">
          {ratio ? (
            <div className="stat" data-tone="accent" role="status">
              <span className="stat-label">{L('Aspect ratio', 'आकार का अनुपात')}</span>
              <span className="stat-value ratio-answer">{label}</span>
              <span className="hint">
                {L(`${short(Number(width) / Number(height))} to 1`, `1 पर ${short(Number(width) / Number(height))}`)}
                {near && label !== `${near.width}:${near.height}`
                  ? L(`. Very close to ${near.width}:${near.height}.`, `। ${near.width}:${near.height} के बहुत क़रीब।`)
                  : null}
              </span>
            </div>
          ) : (
            <ErrorText>{L('Type a width and a height above 0.', 'चौड़ाई और ऊँचाई 0 से बड़ी लिखें।')}</ErrorText>
          )}
          <h2 className="dz-heading">{L('Same shape, new size', 'वही आकार, नया माप')}</h2>
          <div className="ratio-new">
            {box(L('New width', 'नई चौड़ाई'), newWidth, (next) => {
              setSide('width')
              setResize(next)
            })}
            {box(L('New height', 'नई ऊँचाई'), newHeight, (next) => {
              setSide('height')
              setResize(next)
            })}
          </div>
          <div className="row">
            <button
              type="button"
              className="btn"
              disabled={!known}
              onClick={() => void copy(`${newWidth} × ${newHeight}`, 'size')}
            >
              {copied === 'size' ? L('Copied', 'कॉपी हुआ') : L('Copy the size', 'माप कॉपी करें')}
            </button>
            <button type="button" className="btn" disabled={!ratio} onClick={() => void copy(label, 'ratio')}>
              {copied === 'ratio' ? L('Copied', 'कॉपी हुआ') : L('Copy the ratio', 'अनुपात कॉपी करें')}
            </button>
          </div>
        </section>
      </div>
    </ToolLayout>
  )
}
