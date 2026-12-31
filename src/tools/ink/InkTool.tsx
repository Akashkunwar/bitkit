import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { channelsFromHex, hexFromCmyk } from '../../lib/ink'
import { colourHex } from '../../lib/pasteKind'
import { useHandoff } from '../../lib/useHandoff'
import { useRemembered } from '../../lib/useRemembered'

export default function InkTool() {
  const [hex, setHex] = useState('#c45b2d')
  const [c, setC] = useState('18')
  const [m, setM] = useState('68')
  const [y, setY] = useState('90')
  const [k, setK] = useState('8')
  useRemembered('ink', { hex: [hex, setHex], c: [c, setC], m: [m, setM], y: [y, setY], k: [k, setK] })
  const { copied, copy } = useCopied()

  useHandoff((payload) => {
    const colour = payload.text ? colourHex(payload.text) : null
    if (colour) setHex(colour)
  })

  const fromHex = useMemo(() => {
    try {
      return { value: channelsFromHex(hex), error: null as string | null }
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : 'Use a hex colour.' }
    }
  }, [hex])

  const fromCmyk = useMemo(() => {
    try {
      return { value: hexFromCmyk(Number(c), Number(m), Number(y), Number(k)), error: null as string | null }
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : 'CMYK values run from 0 to 100.' }
    }
  }, [c, m, y, k])

  const pickerValue = fromHex.value?.hex ?? '#000000'

  return (
    <ToolLayout
      title="CMYK & RGB converter"
      lede="Hex, RGB, HSL, and a simple device CMYK. The CMYK numbers are not a press profile."
    >
      <div className="split">
        <section className="panel">
          <h2>From hex</h2>
          <div className="field">
            <span>Hex</span>
            <div className="ink-hex-row">
              <input
                type="color"
                className="ink-picker"
                value={pickerValue}
                onChange={(event) => setHex(event.target.value)}
                aria-label="Pick a colour"
              />
              <input
                className="text-input"
                value={hex}
                spellCheck={false}
                onChange={(event) => setHex(event.target.value)}
                aria-label="Hex"
              />
            </div>
          </div>
          {fromHex.error ? (
            <ErrorText>{fromHex.error}</ErrorText>
          ) : fromHex.value ? (
            <>
              <div className="ink-swatch" style={{ background: fromHex.value.hex }} aria-hidden="true" />
              <div className="ink-values">
                <Value label="Hex" value={fromHex.value.hex} copied={copied === 'hex'} onCopy={(v) => copy(v, 'hex')} />
                <Value
                  label="RGB"
                  value={`rgb(${fromHex.value.rgb})`}
                  copied={copied === 'rgb'}
                  onCopy={(v) => copy(v, 'rgb')}
                />
                <Value
                  label="HSL"
                  value={hslCss(fromHex.value.hsl)}
                  copied={copied === 'hsl'}
                  onCopy={(v) => copy(v, 'hsl')}
                />
                <Value
                  label="CMYK"
                  value={fromHex.value.cmyk}
                  copied={copied === 'cmyk'}
                  onCopy={(v) => copy(v, 'cmyk')}
                />
              </div>
            </>
          ) : null}
        </section>
        <aside className="panel">
          <h2>From CMYK</h2>
          <div className="ink-channels">
            <ChannelField label="C" value={c} onChange={setC} />
            <ChannelField label="M" value={m} onChange={setM} />
            <ChannelField label="Y" value={y} onChange={setY} />
            <ChannelField label="K" value={k} onChange={setK} />
          </div>
          {fromCmyk.error ? (
            <ErrorText>{fromCmyk.error}</ErrorText>
          ) : fromCmyk.value ? (
            <>
              <div className="ink-swatch" style={{ background: fromCmyk.value }} aria-hidden="true" />
              <div className="ink-values">
                <Value
                  label="Hex"
                  value={fromCmyk.value}
                  copied={copied === 'cmyk-hex'}
                  onCopy={(v) => copy(v, 'cmyk-hex')}
                />
              </div>
              <button type="button" className="btn" onClick={() => setHex(fromCmyk.value ?? hex)}>
                Use as hex
              </button>
            </>
          ) : null}
          <p className="hint">Percentages from 0 to 100.</p>
        </aside>
      </div>
    </ToolLayout>
  )
}

/** "18 63% 47%" → "hsl(18 63% 47%)" so the copied value pastes straight into CSS. */
function hslCss(value: string): string {
  return `hsl(${value})`
}

function ChannelField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        className="text-input"
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  )
}

function Value({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string
  value: string
  copied: boolean
  onCopy: (value: string) => void
}) {
  return (
    <div className="ink-value">
      <span className="stat-label">{label}</span>
      <code>{value}</code>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onCopy(value)}>
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}
