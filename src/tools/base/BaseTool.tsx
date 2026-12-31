import { useCallback, useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ErrorText } from '../../components/ErrorText'
import { parseSubnet } from '../../lib/subnet'
import { useHandoff } from '../../lib/useHandoff'
import { useToolPreset } from '../../lib/actions'
import { useCopied } from '../../lib/useCopied'
import {
  applyBitOp,
  asSigned,
  BASES,
  BIT_OPS,
  BIT_WIDTHS,
  bitsOf,
  bytesOf,
  parseInBase,
  popcount,
  toBase,
  toggleBit,
  wrap,
  type Base,
  type BitOp,
  type BitWidth,
} from '../../lib/numbers'
import { useQueryMode } from '../../lib/useQueryMode'
import { useShareLink } from '../../lib/shareLink'
import { useTouchWords } from '../../lib/touchWords'

export default function BaseTool() {
  const words = useTouchWords()
  const [text, setText] = useState('255')
  const [base, setBase] = useState<Base>(10)
  const [width, setWidth] = useState<BitWidth>(32)
  const [operand, setOperand] = useState('4')
  const [op, setOp] = useState<BitOp>('and')
  const [view, setView] = useQueryMode<'base' | 'subnet'>(['base', 'subnet'], 'base')
  const [cidr, setCidr] = useState('192.168.1.10/24')
  useShareLink({
    text: [text, setText],
    base: [base, setBase, [2, 8, 10, 16]],
    width: [width, setWidth, BIT_WIDTHS],
    operand: [operand, setOperand],
    op: [op, setOp, BIT_OPS.map((option) => option.value)],
    cidr: [cidr, setCidr],
  })
  const { copied, copy } = useCopied()

  useHandoff((payload) => {
    if (payload.text?.trim()) setText(payload.text.trim())
  })
  const applyPreset = useCallback(
    (preset: { view?: unknown }) => {
      if (preset.view === 'subnet') setView('subnet')
    },
    [setView],
  )
  useToolPreset('base', applyPreset)

  const value = useMemo(() => parseInBase(text, base), [text, base])
  const operandValue = useMemo(() => parseInBase(operand, base), [operand, base])

  const wrapped = value == null ? null : wrap(value, width)
  const bits = wrapped == null ? [] : bitsOf(wrapped, width)
  const unary = BIT_OPS.find((o) => o.value === op)?.unary

  const result = useMemo(() => {
    if (wrapped == null) return null
    if (unary) return applyBitOp(wrapped, 0n, op, width)
    if (operandValue == null) return null
    return applyBitOp(wrapped, operandValue, op, width)
  }, [wrapped, operandValue, op, width, unary])

  const setBit = (indexFromLeft: number) => {
    if (wrapped == null) return
    const bitIndex = width - 1 - indexFromLeft
    setText(toBase(toggleBit(wrapped, bitIndex, width), base, false))
  }

  const rows = wrapped == null ? [] : BASES.map((b) => ({ ...b, text: toBase(wrapped, b.value) }))
  const subnet = useMemo(() => {
    try {
      return { value: parseSubnet(cidr), error: null as string | null }
    } catch (err) {
      return { value: null, error: err instanceof Error ? err.message : 'Could not read that subnet.' }
    }
  }, [cidr])

  return (
    <ToolLayout
      title="Binary, hex & decimal converter"
      lede="Convert between binary, octal, decimal, and hex — or split an IPv4 address and a prefix into network, mask, and hosts."
    >
      <Segmented
        label="Mode"
        value={view}
        options={[
          { value: 'base', label: 'Base' },
          { value: 'subnet', label: 'Subnet' },
        ]}
        onChange={setView}
      />
      {view === 'subnet' ? (
        <section className="panel">
          <label className="field">
            <span>Address / prefix</span>
            <input
              className="text-input nb-mono"
              value={cidr}
              spellCheck={false}
              onChange={(e) => setCidr(e.target.value)}
            />
          </label>
          {subnet.error ? (
            <ErrorText>{subnet.error}</ErrorText>
          ) : subnet.value ? (
            <div className="kv-rows">
              {(
                [
                  ['Network', subnet.value.network],
                  ['Broadcast', subnet.value.broadcast],
                  ['First host', subnet.value.first],
                  ['Last host', subnet.value.last],
                  ['Netmask', subnet.value.netmask],
                  ['Wildcard', subnet.value.wildcard],
                  ['Hosts', String(subnet.value.hosts)],
                  ['Total addresses', String(subnet.value.total)],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="kv-row">
                  <span className="kv-label">{label}</span>
                  <code className="kv-out">{value}</code>
                  <button type="button" className="btn btn-sm" onClick={() => void copy(value, label)}>
                    {copied === label ? 'Copied ✓' : 'Copy'}
                  </button>
                </div>
              ))}
            </div>
          ) : null}
          <p className="hint">IPv4 only. /31 counts both addresses as hosts. /32 is a single host.</p>
        </section>
      ) : (
        <>
          <section className="panel">
            <div className="nb-inputs">
              <label className="field nb-value">
                <span>Value</span>
                <input
                  className="text-input nb-mono"
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={value == null && text.trim() ? true : undefined}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                />
              </label>
              <label className="field">
                <span>Input base</span>
                <select className="text-input" value={base} onChange={(e) => setBase(Number(e.target.value) as Base)}>
                  {BASES.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
              </label>
              <Segmented
                label="Width"
                value={String(width)}
                options={BIT_WIDTHS.map((w) => ({ value: String(w), label: `${w}-bit` }))}
                onChange={(next) => setWidth(Number(next) as BitWidth)}
              />
            </div>

            {value == null && text.trim() ? (
              <ErrorText>
                That is not a valid {BASES.find((b) => b.value === base)?.label.toLowerCase()} value.
              </ErrorText>
            ) : null}

            {wrapped != null ? (
              <>
                <div className="kv-rows">
                  {rows.map((row) => (
                    <div key={row.value} className="kv-row">
                      <span className="kv-label">{row.label}</span>
                      <code className="kv-out">
                        {row.prefix}
                        {row.text}
                      </code>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() =>
                          void copy(`${row.prefix}${row.text.replaceAll(' ', '').replaceAll(',', '')}`, row.label)
                        }
                      >
                        {copied === row.label ? 'Copied ✓' : 'Copy'}
                      </button>
                    </div>
                  ))}
                </div>

                <div className="pill-row">
                  <span className="pill">
                    signed <strong>{asSigned(wrapped, width).toString()}</strong>
                  </span>
                  <span className="pill">
                    <strong>{popcount(wrapped, width)}</strong> bits set
                  </span>
                  <span className="pill">
                    bytes <strong>{bytesOf(wrapped, width).join(' ')}</strong>
                  </span>
                  <span className="pill">
                    reversed <strong>{[...bytesOf(wrapped, width)].reverse().join(' ')}</strong>
                  </span>
                </div>

                <p className="field-label nb-bits-label">{words('Bits: click to flip')}</p>
                <div className="nb-bits">
                  {Array.from({ length: bits.length / 8 }, (_, byte) => (
                    <div key={byte} className="bit-grid">
                      {bits.slice(byte * 8, byte * 8 + 8).map((on, j) => {
                        const i = byte * 8 + j
                        return (
                          <button
                            key={i}
                            type="button"
                            className="bit"
                            data-on={on}
                            title={`Bit ${width - 1 - i}`}
                            aria-label={`Bit ${width - 1 - i}, ${on ? 'on' : 'off'}`}
                            onClick={() => setBit(i)}
                          >
                            {on ? 1 : 0}
                          </button>
                        )
                      })}
                    </div>
                  ))}
                </div>
              </>
            ) : null}
          </section>

          <section className="panel">
            <h3>Bitwise</h3>
            <div className="nb-inputs">
              <label className="field">
                <span>Operation</span>
                <select className="text-input" value={op} onChange={(e) => setOp(e.target.value as BitOp)}>
                  {BIT_OPS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field nb-value">
                <span>{unary ? 'Operand (not used)' : 'Operand'}</span>
                <input
                  className="text-input nb-mono"
                  spellCheck={false}
                  autoComplete="off"
                  disabled={unary}
                  value={operand}
                  onChange={(e) => setOperand(e.target.value)}
                />
              </label>
            </div>

            {result != null ? (
              <>
                <div className="kv-rows">
                  {BASES.map((b) => (
                    <div key={b.value} className="kv-row">
                      <span className="kv-label">{b.label}</span>
                      <code className="kv-out">
                        {b.prefix}
                        {toBase(result, b.value)}
                      </code>
                    </div>
                  ))}
                </div>
                <button type="button" className="btn" onClick={() => setText(toBase(result, base, false))}>
                  Use as value
                </button>
              </>
            ) : (
              <p className="hint">Enter a value and an operand to see the result.</p>
            )}

            <SendTo from="base" share={wrapped != null} text={wrapped == null ? text : toBase(wrapped, 10, false)} />
          </section>
        </>
      )}
    </ToolLayout>
  )
}
