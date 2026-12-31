import { useCallback, useEffect, useMemo, useState } from 'react'
import { PresetBar } from '../../components/PresetBar'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { ErrorText } from '../../components/ErrorText'
import { useToolPreset } from '../../lib/actions'
import { passwordStateFromPreset } from '../../lib/toolPresets'
import {
  CHARSETS,
  buildAlphabet,
  entropyBits,
  generateBase64UrlToken,
  generateHexToken,
  generateNanoId,
  generatePassword,
  generatePin,
  generateUuid,
  generateUuidV1,
  generateUuidV7,
  NANOID_ALPHABET,
  nanoIdSafeCount,
  scoreStrength,
  type CharsetKey,
} from '../../lib/password'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { showNumber } from '../../lib/numberStyle'

const MODE_IDS = ['password', 'token', 'pin'] as const
type Mode = (typeof MODE_IDS)[number]
type TokenFormat = 'hex' | 'base64url' | 'uuid' | 'uuid7' | 'uuid1' | 'nanoid'

const UUID_BITS: Partial<Record<TokenFormat, number>> = { uuid: 122, uuid7: 74, uuid1: 61 }

const SET_LABELS: Record<CharsetKey, string> = {
  lower: 'Lowercase (a–z)',
  upper: 'Uppercase (A–Z)',
  digits: 'Digits (0–9)',
  symbols: 'Symbols (!@#$…)',
}

export default function PasswordTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'password')
  const [length, setLength] = useState(20)
  const [sets, setSets] = useState<CharsetKey[]>(['lower', 'upper', 'digits', 'symbols'])
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(false)
  const [requireEachSet, setRequireEachSet] = useState(true)
  const [batch, setBatch] = useState(3)
  const [tokenFormat, setTokenFormat] = useState<TokenFormat>('hex')
  const [tokenBytes, setTokenBytes] = useState(32)
  const [pinLength, setPinLength] = useState(6)
  const [nanoSize, setNanoSize] = useState(21)
  const [nanoAlphabet, setNanoAlphabet] = useState(NANOID_ALPHABET)
  const [results, setResults] = useState<string[]>([])
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  const applyPreset = useCallback(
    (preset: Record<string, unknown>) => {
      const next = passwordStateFromPreset(preset)
      if (next.mode) setMode(next.mode)
      if (next.length) setLength(next.length)
      if (next.pinLength) setPinLength(next.pinLength)
      if (next.tokenFormat) setTokenFormat(next.tokenFormat)
    },
    [setMode],
  )
  useToolPreset('password', applyPreset)

  const alphabetSize = useMemo(() => buildAlphabet(sets, excludeAmbiguous).length, [sets, excludeAmbiguous])
  const nanoAlphabetSize = useMemo(() => new Set(nanoAlphabet).size, [nanoAlphabet])

  const strength = useMemo(() => {
    if (mode === 'password') return scoreStrength(entropyBits(length, alphabetSize))
    if (mode === 'pin') return scoreStrength(entropyBits(pinLength, 10))
    if (tokenFormat === 'nanoid') return scoreStrength(entropyBits(nanoSize, nanoAlphabetSize))
    const uuidBits = UUID_BITS[tokenFormat]
    if (uuidBits !== undefined) return scoreStrength(uuidBits)
    return scoreStrength(tokenBytes * 8)
  }, [mode, length, alphabetSize, pinLength, tokenFormat, tokenBytes, nanoSize, nanoAlphabetSize])

  const generate = useCallback(() => {
    try {
      setError(null)
      if (mode === 'password') {
        setResults(
          Array.from({ length: batch }, () => generatePassword({ length, sets, excludeAmbiguous, requireEachSet })),
        )
      } else if (mode === 'pin') {
        setResults(Array.from({ length: batch }, () => generatePin(pinLength)))
      } else {
        setResults(
          Array.from({ length: batch }, () => {
            if (tokenFormat === 'uuid') return generateUuid()
            if (tokenFormat === 'uuid7') return generateUuidV7()
            if (tokenFormat === 'uuid1') return generateUuidV1()
            if (tokenFormat === 'nanoid') return generateNanoId(nanoSize, nanoAlphabet)
            if (tokenFormat === 'base64url') return generateBase64UrlToken(tokenBytes)
            return generateHexToken(tokenBytes)
          }),
        )
      }
    } catch (err) {
      setResults([])
      setError(err instanceof Error ? err.message : 'Generation failed.')
    }
  }, [
    mode,
    batch,
    length,
    sets,
    excludeAmbiguous,
    requireEachSet,
    pinLength,
    tokenFormat,
    tokenBytes,
    nanoSize,
    nanoAlphabet,
  ])

  useEffect(() => {
    generate()
  }, [generate])

  const toggleSet = (key: CharsetKey) => {
    setSets((prev) => (prev.includes(key) ? prev.filter((s) => s !== key) : [...prev, key]))
  }

  const copy = async (value: string, index: number) => {
    await navigator.clipboard.writeText(value)
    setCopiedIndex(index)
    window.setTimeout(() => setCopiedIndex(null), 1200)
  }

  return (
    <ToolLayout
      title="Password generator"
      lede="Cryptographically secure passwords, API tokens, and PINs from your browser’s secure random numbers."
    >
      <div className="split">
        <section className="panel">
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: '0.75rem' }}>
            <span className="field-label">Results</span>
            <button type="button" className="btn btn-primary" onClick={generate}>
              Regenerate
            </button>
          </div>
          {error ? <ErrorText>{error}</ErrorText> : null}
          <div className="result-list">
            {results.map((value, index) => (
              <div key={`${index}-${value}`} className="result-row">
                <code>{value}</code>
                <button type="button" className="btn" onClick={() => copy(value, index)}>
                  {copiedIndex === index ? '✓' : 'Copy'}
                </button>
              </div>
            ))}
          </div>
          <div style={{ marginTop: '1.25rem' }}>
            <span className="field-label">
              Strength — {strength.label} ({Math.round(strength.bits)} bits of entropy)
            </span>
            <div className="meter" role="meter" aria-valuemin={0} aria-valuemax={4} aria-valuenow={strength.score}>
              <div
                className="meter-fill"
                data-score={strength.score}
                style={{ width: `${((strength.score + 1) / 5) * 100}%` }}
              />
            </div>
            <p className="hint">
              Entropy assumes a uniformly random pick from{' '}
              {mode === 'password' ? `${alphabetSize} characters` : mode === 'pin' ? '10 digits' : 'random bytes'} per
              position. 80+ bits is strong for most uses.
            </p>
          </div>
        </section>
        <aside className="panel">
          <Segmented
            label="Mode"
            value={mode}
            options={[
              { value: 'password', label: 'Password' },
              { value: 'token', label: 'API token' },
              { value: 'pin', label: 'PIN' },
            ]}
            onChange={setMode}
          />
          {mode === 'password' ? (
            <>
              <label className="field">
                <span>Length — {length}</span>
                <input
                  type="range"
                  min={8}
                  max={128}
                  value={length}
                  onChange={(e) => setLength(Number(e.target.value))}
                />
              </label>
              <div className="pw-checks" role="group" aria-label="Characters">
                {(Object.keys(CHARSETS) as CharsetKey[]).map((key) => (
                  <label key={key} className="pw-check">
                    <input
                      type="checkbox"
                      checked={sets.includes(key)}
                      disabled={sets.length === 1 && sets.includes(key)}
                      onChange={() => toggleSet(key)}
                    />
                    {SET_LABELS[key]}
                  </label>
                ))}
              </div>
              <div className="pw-checks">
                <label className="pw-check">
                  <input
                    type="checkbox"
                    checked={excludeAmbiguous}
                    onChange={(e) => setExcludeAmbiguous(e.target.checked)}
                  />
                  Exclude look-alikes (0 O 1 l I 5 S…)
                </label>
                <label className="pw-check">
                  <input
                    type="checkbox"
                    checked={requireEachSet}
                    onChange={(e) => setRequireEachSet(e.target.checked)}
                  />
                  Require at least one of each set
                </label>
              </div>
            </>
          ) : null}
          {mode === 'token' ? (
            <>
              <Segmented
                label="Format"
                value={tokenFormat}
                options={[
                  { value: 'hex', label: 'Hex' },
                  { value: 'base64url', label: 'Base64url' },
                  { value: 'uuid', label: 'UUID v4' },
                  { value: 'uuid7', label: 'UUID v7' },
                  { value: 'uuid1', label: 'UUID v1' },
                  { value: 'nanoid', label: 'Nano ID' },
                ]}
                onChange={setTokenFormat}
              />
              {tokenFormat === 'nanoid' ? (
                <>
                  <label className="field">
                    <span>Size — {nanoSize} characters</span>
                    <input
                      type="range"
                      min={4}
                      max={64}
                      value={nanoSize}
                      onChange={(e) => setNanoSize(Number(e.target.value))}
                    />
                  </label>
                  <label className="field">
                    <span>Alphabet</span>
                    <input
                      className="text-input"
                      value={nanoAlphabet}
                      spellCheck={false}
                      onChange={(e) => setNanoAlphabet(e.target.value)}
                    />
                  </label>
                  <div className="row" style={{ marginBottom: '0.75rem' }}>
                    <button type="button" className="btn btn-sm" onClick={() => setNanoAlphabet(NANOID_ALPHABET)}>
                      URL-safe
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setNanoAlphabet('0123456789abcdef')}>
                      Hex
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => setNanoAlphabet('0123456789ABCDEFGHJKMNPQRSTVWXYZ')}
                    >
                      No look-alikes
                    </button>
                  </div>
                  <p className="hint">{nanoCollisionHint(nanoSize, nanoAlphabetSize)}</p>
                </>
              ) : null}
              {tokenFormat === 'uuid7' || tokenFormat === 'uuid1' ? (
                <p className="hint">
                  {tokenFormat === 'uuid7'
                    ? 'v7 starts with the current time in milliseconds, so ids sort by when they were made. The other 74 bits are random.'
                    : 'v1 holds the time in 100-nanosecond steps and a random node instead of a network card address.'}{' '}
                  Anyone can read the time back, so do not use these as secrets.
                </p>
              ) : null}
              {tokenFormat === 'hex' || tokenFormat === 'base64url' ? (
                <label className="field">
                  <span>
                    Bytes — {tokenBytes} ({tokenBytes * 8} bits)
                  </span>
                  <input
                    type="range"
                    min={16}
                    max={64}
                    step={4}
                    value={tokenBytes}
                    onChange={(e) => setTokenBytes(Number(e.target.value))}
                  />
                </label>
              ) : null}
            </>
          ) : null}
          {mode === 'pin' ? (
            <label className="field">
              <span>Digits — {pinLength}</span>
              <input
                type="range"
                min={4}
                max={12}
                value={pinLength}
                onChange={(e) => setPinLength(Number(e.target.value))}
              />
            </label>
          ) : null}
          <label className="field">
            <span>Batch — {batch} at a time</span>
            <input type="range" min={1} max={10} value={batch} onChange={(e) => setBatch(Number(e.target.value))} />
          </label>
          <p className="hint">
            Values come from crypto.getRandomValues with rejection sampling, so every character is an unbiased draw.
          </p>
          <PresetBar
            toolId="password"
            example={L('Office login, 16 characters', 'ऑफ़िस लॉगिन, 16 अक्षर')}
            note={L('Only the settings are kept, never a password.', 'सिर्फ़ सेटिंग सहेजी जाती है, पासवर्ड कभी नहीं।')}
            fields={{
              mode: [mode, setMode, MODE_IDS],
              length: [length, setLength],
              sets: [sets, setSets],
              excludeAmbiguous: [excludeAmbiguous, setExcludeAmbiguous],
              requireEachSet: [requireEachSet, setRequireEachSet],
              tokenFormat: [tokenFormat, setTokenFormat],
              tokenBytes: [tokenBytes, setTokenBytes],
              pinLength: [pinLength, setPinLength],
              batch: [batch, setBatch],
              nanoSize: [nanoSize, setNanoSize],
              nanoAlphabet: [nanoAlphabet, setNanoAlphabet],
            }}
          />
        </aside>
      </div>
    </ToolLayout>
  )
}

const UNITS: [number, string][] = [
  [1e12, 'trillion'],
  [1e9, 'billion'],
  [1e6, 'million'],
  [1e3, 'thousand'],
]

function readable(n: number): string {
  if (n >= 1e15) return n.toExponential(1).replace('e+', ' × 10^')
  for (const [size, word] of UNITS) if (n >= size) return `${(n / size).toFixed(n / size < 10 ? 1 : 0)} ${word}`
  return showNumber(Math.max(1, Math.round(n)))
}

function nanoCollisionHint(size: number, alphabetSize: number): string {
  if (alphabetSize < 2) return 'The alphabet needs at least two different characters.'
  const safe = nanoIdSafeCount(size, alphabetSize)
  const perSecond = 1000
  const years = safe / perSecond / 31_557_600
  const time =
    years >= 1
      ? `${readable(years)} years`
      : safe / perSecond >= 86_400
        ? `${showNumber(Math.round(safe / perSecond / 86_400))} days`
        : safe / perSecond >= 3600
          ? `${showNumber(Math.round(safe / perSecond / 3600))} hours`
          : `${showNumber(Math.max(1, Math.round(safe / perSecond)))} seconds`
  return `${alphabetSize} symbols. About ${readable(safe)} ids before a 1% chance that two match, or ${time} at 1,000 ids a second.`
}
