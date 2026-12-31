import { useEffect, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { ErrorText } from '../../components/ErrorText'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import {
  atbash,
  basicAuthHeader,
  caesar,
  checkXml,
  codesToText,
  convertHost,
  decodeBase32,
  decodeBase58,
  decodeQuotedPrintable,
  encodeBase32,
  encodeBase58,
  encodeQuotedPrintable,
  explainChmod,
  formatXml,
  fromDataUri,
  fromNato,
  gunzipBase64,
  gzipBase64,
  hammingDistance,
  hmacSha256,
  httpStatus,
  isbnValid,
  jsonToTypes,
  luhnValid,
  makePassphrase,
  randomMac,
  sriHash,
  textToCodes,
  toDataUri,
  toNato,
  ulid,
  unicodeEscape,
  unicodeUnescape,
  xorFromHex,
  xorHex,
  type UnicodeStyle,
} from '../../lib/codes'
import { useQueryMode } from '../../lib/useQueryMode'
import { useDraft } from '../../lib/drafts'
import { useI18n } from '../../lib/i18n'
import { Navigate, useSearchParams } from 'react-router-dom'
import { fromCodePoints, toCodePoints } from '../../lib/glyphs'
import { playMorse } from '../../lib/morseSound'
import { oldTextAddress } from '../../lib/oldTextLinks'
import { recognise } from '../../lib/pasteKind'
import { binaryToText, ipv4ToBinary, textToBinary } from '../../lib/shape'
import { morseDecode, morseEncode, parseUrlParts, rot13, TextLabError, vigenere } from '../../lib/textlab'
import { useShareLink } from '../../lib/shareLink'

const MODE_IDS = [
  'base32',
  'base58',
  'puny',
  'caesar',
  'rot13',
  'vigenere',
  'morse',
  'atbash',
  'xor',
  'nato',
  'qp',
  'gzip',
  'sri',
  'hmac',
  'auth',
  'data',
  'unicode',
  'points',
  'binary',
  'decimal',
  'octal',
  'ip',
  'url',
  'types',
  'xml',
  'xmlcheck',
  'chmod',
  'http',
  'luhn',
  'isbn',
  'hamming',
  'ulid',
  'mac',
  'phrase',
] as const
type Mode = (typeof MODE_IDS)[number]

const MODES: { id: Mode; label: string; hi: string }[] = [
  { id: 'base32', label: 'Base32', hi: 'Base32' },
  { id: 'base58', label: 'Base58', hi: 'Base58' },
  { id: 'puny', label: 'Punycode', hi: 'Punycode' },
  { id: 'caesar', label: 'Caesar cipher', hi: 'Caesar सिफ़र' },
  { id: 'rot13', label: 'ROT13', hi: 'ROT13' },
  { id: 'vigenere', label: 'Vigenère cipher', hi: 'Vigenère सिफ़र' },
  { id: 'morse', label: 'Morse code', hi: 'मोर्स कोड' },
  { id: 'atbash', label: 'Atbash', hi: 'Atbash' },
  { id: 'xor', label: 'XOR', hi: 'XOR' },
  { id: 'nato', label: 'NATO alphabet', hi: 'NATO वर्णमाला' },
  { id: 'qp', label: 'Quoted-printable', hi: 'Quoted-printable' },
  { id: 'gzip', label: 'Gzip', hi: 'Gzip' },
  { id: 'sri', label: 'Subresource integrity', hi: 'Subresource integrity' },
  { id: 'hmac', label: 'HMAC-SHA256', hi: 'HMAC-SHA256' },
  { id: 'auth', label: 'Basic auth', hi: 'Basic auth' },
  { id: 'data', label: 'Data URI', hi: 'Data URI' },
  { id: 'unicode', label: 'Unicode escape', hi: 'यूनिकोड एस्केप' },
  { id: 'points', label: 'Code points (U+0915)', hi: 'कोड पॉइंट (U+0915)' },
  { id: 'binary', label: 'Text to binary', hi: 'टेक्स्ट से बाइनरी' },
  { id: 'decimal', label: 'Decimal character codes', hi: 'अक्षरों के दशमलव कोड' },
  { id: 'octal', label: 'Octal character codes', hi: 'अक्षरों के ऑक्टल कोड' },
  { id: 'ip', label: 'IPv4 address in bits', hi: 'IPv4 पता बिट में' },
  { id: 'url', label: 'Parts of a web address', hi: 'वेब पते के हिस्से' },
  { id: 'types', label: 'JSON to TypeScript', hi: 'JSON से TypeScript' },
  { id: 'xml', label: 'XML format', hi: 'XML सँवारें' },
  { id: 'xmlcheck', label: 'XML validate', hi: 'XML जाँचें' },
  { id: 'chmod', label: 'chmod', hi: 'chmod' },
  { id: 'http', label: 'HTTP status', hi: 'HTTP स्टेटस' },
  { id: 'luhn', label: 'Luhn check', hi: 'Luhn जाँच' },
  { id: 'isbn', label: 'ISBN check', hi: 'ISBN जाँच' },
  { id: 'hamming', label: 'Hamming distance', hi: 'Hamming दूरी' },
  { id: 'ulid', label: 'ULID', hi: 'ULID' },
  { id: 'mac', label: 'MAC address', hi: 'MAC पता' },
  { id: 'phrase', label: 'Passphrase', hi: 'पासफ़्रेज़' },
]

const REVERSIBLE = new Set<Mode>([
  'base32',
  'base58',
  'puny',
  'caesar',
  'vigenere',
  'morse',
  'points',
  'binary',
  'xor',
  'nato',
  'qp',
  'gzip',
  'data',
  'unicode',
  'decimal',
  'octal',
])

/** What the box holds until something is typed, for the jobs that cannot do anything with a word. */
const EXAMPLES: Partial<Record<Mode, string>> = {
  ip: '192.168.1.10',
  url: 'https://example.com/shop/cakes?colour=pink&size=2#reviews',
  types:
    '{\n  "id": 7,\n  "name": "Asha",\n  "tags": ["new", "gift"],\n  "address": { "city": "Pune", "pin": "411001" }\n}',
  xml: '<order id="7"><item>Cake</item><item>Candles</item></order>',
  xmlcheck: '<order id="7"><item>Cake</item><item>Candles</item></order>',
  chmod: '755',
  http: '404',
  luhn: '79927398713',
  isbn: '978-0-306-40615-7',
}
const exampleFor = (mode: Mode) => EXAMPLES[mode] ?? 'hello'

const UNICODE_STYLES: { id: UnicodeStyle; label: string }[] = [
  { id: 'js', label: 'JavaScript \\uXXXX' },
  { id: 'es6', label: 'ES6 \\u{…}' },
  { id: 'html', label: 'HTML &#x…;' },
  { id: 'css', label: 'CSS \\…' },
  { id: 'python', label: 'Python \\u and \\U' },
]

export default function CodesTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'base32')
  const [input, setInput] = useState(() => exampleFor(mode))
  const untouched = input === exampleFor(mode)
  useDraft('codes', untouched ? '' : input, setInput)
  const [extra, setExtra] = useState('')
  const [shift, setShift] = useState('3')
  // Apart from `extra`, which may hold a real secret and so never goes into a link.
  const [word, setWord] = useState('KEY')
  const [unicodeStyle, setUnicodeStyle] = useState<UnicodeStyle>('js')
  const [escapeAll, setEscapeAll] = useState(false)
  const [decode, setDecode] = useState(false)
  useShareLink({
    input: [input, setInput],
    shift: [shift, setShift],
    word: [word, setWord],
    decode: [decode, setDecode],
    escapeAll: [escapeAll, setEscapeAll],
    unicodeStyle: [unicodeStyle, setUnicodeStyle, ['js', 'es6', 'html', 'css', 'python']],
  })
  const [output, setOutput] = useState('')
  const [error, setError] = useState<Error | null>(null)
  const [busy, setBusy] = useState(false)
  const { copied, copy } = useCopied()
  useHandoff((payload) => {
    if (!payload.text) return
    setInput(payload.text)
    if (recognise(payload.text)?.kind === 'link') setMode('url')
  })

  const hint = L(HINTS[mode], HINTS_HI[mode])

  const generator = mode === 'ulid' || mode === 'mac' || mode === 'phrase'

  // Every conversion is cheap and local, so the result follows the input as you type.
  useEffect(() => {
    if (generator) return
    let live = true
    setBusy(true)
    convert(mode, input, { extra, word, shift: Number(shift) || 0, decode, unicodeStyle, escapeAll })
      .then((next) => {
        if (!live) return
        setOutput(next)
        setError(null)
      })
      .catch((err: unknown) => {
        if (!live) return
        setOutput('')
        setError(err instanceof Error ? err : new Error('This did not convert.'))
      })
      .finally(() => {
        if (live) setBusy(false)
      })
    return () => {
      live = false
    }
  }, [generator, mode, input, extra, word, shift, decode, unicodeStyle, escapeAll])

  const fresh = (kind: 'ulid' | 'mac' | 'phrase') => {
    setError(null)
    if (kind === 'ulid') setOutput(ulid())
    else if (kind === 'mac') setOutput(randomMac())
    else {
      const words = Number(extra) || 6
      const made = makePassphrase(words)
      setOutput(`${made.phrase}\n${made.bits} bits from a 256-word list`)
    }
  }

  const [params] = useSearchParams()
  const moved = oldTextAddress('/codes', params.get('mode'))
  if (moved) return <Navigate to={moved} replace />

  return (
    <ToolLayout
      title="Ciphers, Base32 & small checks"
      lede="Morse, Caesar, Vigenère and other ciphers, Base32, binary, gzip, checksums and small encodings."
    >
      <div className="split dev-split">
        <section className="panel">
          <label className="field cd-mode">
            <span>{L('Code or check', 'कोड या जाँच')}</span>
            <select
              className="text-input"
              value={mode}
              onChange={(event) => {
                const next = event.target.value as Mode
                if (untouched) setInput(exampleFor(next))
                setMode(next)
                setOutput('')
                setError(null)
              }}
            >
              {MODES.map((item) => (
                <option key={item.id} value={item.id}>
                  {L(item.label, item.hi)}
                </option>
              ))}
            </select>
            <span className="hint">{hint}</span>
          </label>
          {generator ? (
            <div className="cd-options">
              {mode === 'phrase' ? (
                <label className="field cd-narrow">
                  <span>{L('Words', 'शब्द')}</span>
                  <input
                    className="text-input"
                    inputMode="numeric"
                    value={extra}
                    placeholder="6"
                    onChange={(event) => setExtra(event.target.value)}
                  />
                </label>
              ) : null}
              <button type="button" className="btn btn-primary cd-generate" onClick={() => fresh(mode)}>
                {output ? L('Make another', 'एक और बनाएँ') : L('Make one', 'बनाएँ')}
              </button>
            </div>
          ) : (
            <>
              <div className="cd-options">
                {REVERSIBLE.has(mode) ? (
                  <Segmented
                    label={L('Direction', 'दिशा')}
                    value={decode ? 'decode' : 'encode'}
                    options={[
                      { value: 'encode', label: L('Encode', 'कोड में बदलें') },
                      { value: 'decode', label: L('Decode', 'वापस पढ़ें') },
                    ]}
                    onChange={(next) => setDecode(next === 'decode')}
                  />
                ) : null}
                {mode === 'unicode' && !decode ? (
                  <>
                    <label className="field">
                      <span>{L('Style', 'ढंग')}</span>
                      <select
                        className="text-input"
                        value={unicodeStyle}
                        onChange={(event) => setUnicodeStyle(event.target.value as UnicodeStyle)}
                      >
                        {UNICODE_STYLES.map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      <span>{L('Escape', 'क्या बदलें')}</span>
                      <select
                        className="text-input"
                        value={escapeAll ? 'all' : 'non-ascii'}
                        onChange={(event) => setEscapeAll(event.target.value === 'all')}
                      >
                        <option value="non-ascii">{L('Only non-ASCII', 'सिर्फ़ ASCII से बाहर के')}</option>
                        <option value="all">{L('Every character', 'हर अक्षर')}</option>
                      </select>
                    </label>
                  </>
                ) : null}
                {mode === 'caesar' ? (
                  <label className="field cd-narrow">
                    <span>{L('Shift', 'कितना खिसकाएँ')}</span>
                    <input
                      className="text-input"
                      inputMode="numeric"
                      value={shift}
                      onChange={(event) => setShift(event.target.value)}
                    />
                  </label>
                ) : null}
                {mode === 'vigenere' ? (
                  <label className="field cd-grow">
                    <span>{L('Key', 'कुंजी')}</span>
                    <input
                      className="text-input"
                      value={word}
                      spellCheck={false}
                      autoCapitalize="none"
                      onChange={(event) => setWord(event.target.value)}
                    />
                  </label>
                ) : null}
                {mode === 'xor' || mode === 'hmac' || mode === 'auth' || mode === 'hamming' ? (
                  <label className="field cd-grow">
                    <span>
                      {mode === 'auth'
                        ? L('Password', 'पासवर्ड')
                        : mode === 'hamming'
                          ? L('Second text', 'दूसरा टेक्स्ट')
                          : L('Key', 'कुंजी')}
                    </span>
                    <input
                      className="text-input"
                      value={extra}
                      spellCheck={false}
                      onChange={(event) => setExtra(event.target.value)}
                    />
                  </label>
                ) : null}
                {mode === 'data' && !decode ? (
                  <label className="field cd-grow">
                    <span>{L('MIME type', 'MIME टाइप')}</span>
                    <input
                      className="text-input"
                      value={extra}
                      placeholder="text/plain"
                      onChange={(event) => setExtra(event.target.value)}
                    />
                  </label>
                ) : null}
              </div>
              <label className="field">
                <span>{L('Your text', 'आपका टेक्स्ट')}</span>
                <textarea
                  className="code-area cd-text"
                  rows={10}
                  value={input}
                  spellCheck={false}
                  onChange={(event) => setInput(event.target.value)}
                />
              </label>
            </>
          )}
        </section>
        <aside className="panel">
          <label className="field">
            <span>
              {L('Result', 'नतीजा')}
              {busy ? L(', working…', ', बन रहा है…') : ''}
            </span>
            <textarea
              className="code-area cd-text"
              rows={10}
              readOnly
              value={output}
              placeholder={
                generator
                  ? L('Press the button to make one.', 'बनाने के लिए बटन दबाएँ।')
                  : L('The result shows here as you type.', 'लिखते ही नतीजा यहाँ दिखेगा।')
              }
            />
          </label>
          {error ? (
            <ErrorText className="cd-error">
              {language === 'hi' && error instanceof TextLabError ? error.hi : error.message}
            </ErrorText>
          ) : null}
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={!output} onClick={() => void copy(output)}>
              {copied ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
            </button>
            {REVERSIBLE.has(mode) ? (
              <button
                type="button"
                className="btn"
                disabled={!output}
                title={L(
                  'Put the result in the text box and go the other way',
                  'नतीजे को ऊपर रखें और उल्टी दिशा में करें',
                )}
                onClick={() => {
                  setInput(output)
                  setDecode((on) => !on)
                }}
              >
                {L('Swap', 'अदला-बदली')}
              </button>
            ) : null}
            {mode === 'morse' && output ? (
              <button
                type="button"
                className="btn"
                onClick={() =>
                  void playMorse(decode ? input : output).catch(() =>
                    setError(new Error(L('This browser blocked the sound.', 'इस ब्राउज़र ने आवाज़ रोक दी।'))),
                  )
                }
              >
                {L('Play the beeps', 'बीप सुनें')}
              </button>
            ) : null}
          </div>
        </aside>
      </div>
    </ToolLayout>
  )
}

const HINTS: Record<Mode, string> = {
  base32: 'RFC 4648 Base32, with padding.',
  base58: 'Bitcoin alphabet. No 0, O, I, or l.',
  puny: 'A hostname or URL. Non-ASCII labels become xn--.',
  caesar: 'Shifts letters and leaves everything else in place.',
  rot13: 'Every letter moves 13 places. Doing it twice brings the text back.',
  vigenere: 'Shifts by the letters of a key, which needs at least one letter.',
  morse: 'A / stands between words. English letters, digits and a few marks.',
  atbash: 'A swaps with Z, B with Y, and so on.',
  xor: 'Repeating-key XOR. The encoded form is hex.',
  nato: 'ICAO words. A slash marks a space when you decode.',
  qp: 'Quoted-printable, UTF-8 bytes.',
  gzip: 'Gzip, shown as Base64.',
  sri: 'A sha384 integrity hash for a script or style tag.',
  hmac: 'HMAC-SHA256 of the text, as hex.',
  auth: 'An Authorization header. The input is the username.',
  data: 'A Base64 data URI, or the text inside one.',
  unicode: 'Decoding reads \\uXXXX pairs, \\u{…}, \\U…, \\xHH, &#x…;, &#…;, and CSS escapes, even mixed.',
  points: 'Each character as U+XXXX, such as U+0915.',
  binary: 'Each byte as 8 bits, in UTF-8.',
  ip: 'An IPv4 address as four groups of 8 bits.',
  url: 'The host, path and every query value of a web address, one on each line.',
  decimal:
    'Each character as its code, separated by spaces. ASCII text gives ASCII codes; other characters give their Unicode code point.',
  octal:
    'Each character as an octal code, separated by spaces. Other characters give their Unicode code point in octal.',
  types: 'A TypeScript type for the JSON value.',
  xml: 'Indents a well-formed XML document.',
  xmlcheck: 'Checks that the XML is well-formed with this browser’s parser. It does not check a schema or DTD.',
  chmod: '755 or rwxr-xr-x. The first letters of a line from ls -l work too.',
  http: 'A status code, such as 404.',
  luhn: 'The check used on payment-card numbers. This does not talk to a bank.',
  isbn: 'ISBN-10 or ISBN-13, with or without hyphens.',
  hamming: 'How many characters differ. Both strings must be the same length.',
  ulid: 'A 26-character sortable id from the clock and random bytes.',
  mac: 'A locally administered unicast address. It is not a real adapter.',
  phrase: 'Each word is one of 256, so a word is 8 bits. This is not the EFF list.',
}

const HINTS_HI: Record<Mode, string> = {
  base32: 'RFC 4648 Base32, पैडिंग के साथ।',
  base58: 'Bitcoin वाली वर्णमाला। इसमें 0, O, I और l नहीं होते।',
  puny: 'होस्ट का नाम या URL। ASCII से बाहर के नाम xn-- बनते हैं।',
  caesar: 'अक्षर आगे खिसकते हैं, बाक़ी सब वैसा रहता है।',
  rot13: 'हर अक्षर 13 जगह खिसकता है। दोबारा करने पर वापस आ जाता है।',
  vigenere: 'कुंजी के अक्षरों से खिसकाता है। कुंजी में कम से कम एक अक्षर हो।',
  morse: 'शब्दों के बीच / आता है। अंग्रेज़ी अक्षर, अंक और कुछ निशान।',
  atbash: 'A की जगह Z, B की जगह Y, इसी तरह।',
  xor: 'दोहराई कुंजी वाला XOR। नतीजा hex में।',
  nato: 'ICAO के शब्द। वापस पढ़ते समय / का मतलब स्पेस है।',
  qp: 'Quoted-printable, UTF-8 बाइट।',
  gzip: 'Gzip, Base64 में दिखाया गया।',
  sri: 'script या style टैग के लिए sha384 हैश।',
  hmac: 'टेक्स्ट का HMAC-SHA256, hex में।',
  auth: 'Authorization हेडर। ऊपर यूज़रनेम लिखें।',
  data: 'Base64 data URI, या उसके अंदर का टेक्स्ट।',
  unicode: 'वापस पढ़ते समय \\uXXXX, \\u{…}, \\U…, \\xHH, &#x…;, &#…; और CSS एस्केप, मिले-जुले भी चलते हैं।',
  points: 'हर अक्षर U+XXXX के रूप में, जैसे U+0915।',
  binary: 'हर बाइट 8 बिट में, UTF-8।',
  decimal: 'हर अक्षर अपने कोड में, स्पेस से अलग।',
  octal: 'हर अक्षर ऑक्टल कोड में, स्पेस से अलग।',
  ip: 'IPv4 पता, 8 बिट के चार हिस्सों में।',
  url: 'वेब पते के हिस्से, हर पंक्ति में एक।',
  types: 'JSON के लिए TypeScript टाइप।',
  xml: 'सही XML को सीढ़ीदार बनाता है।',
  xmlcheck: 'देखता है कि XML सही बना है या नहीं। स्कीमा या DTD नहीं जाँचता।',
  chmod: '755 या rwxr-xr-x। ls -l की पंक्ति के शुरू के अक्षर भी चलेंगे।',
  http: 'स्टेटस कोड, जैसे 404।',
  luhn: 'कार्ड नंबर वाली जाँच। किसी बैंक से नहीं पूछता।',
  isbn: 'ISBN-10 या ISBN-13, हाइफ़न के साथ या बिना।',
  hamming: 'कितने अक्षर अलग हैं। दोनों की लंबाई बराबर हो।',
  ulid: 'घड़ी और यादृच्छिक बाइट से 26 अक्षर की ID, जो क्रम में लगती है।',
  mac: 'बनावटी MAC पता, किसी असली कार्ड का नहीं।',
  phrase: 'हर शब्द 256 में से एक है, यानी 8 बिट। यह EFF की सूची नहीं है।',
}

async function convert(
  mode: Mode,
  input: string,
  options: {
    extra: string
    word: string
    shift: number
    decode: boolean
    unicodeStyle: UnicodeStyle
    escapeAll: boolean
  },
): Promise<string> {
  const bytes = () => new TextEncoder().encode(input)
  if (mode === 'base32') {
    return options.decode ? new TextDecoder().decode(decodeBase32(input)) : encodeBase32(bytes())
  }
  if (mode === 'base58') {
    return options.decode ? new TextDecoder().decode(decodeBase58(input)) : encodeBase58(bytes())
  }
  if (mode === 'puny') return convertHost(input, options.decode)
  if (mode === 'caesar') return caesar(input, options.decode ? -options.shift : options.shift)
  if (mode === 'rot13') return rot13(input)
  if (mode === 'vigenere') return input ? vigenere(input, options.word, options.decode) : ''
  if (mode === 'morse') return !input.trim() ? '' : options.decode ? morseDecode(input) : morseEncode(input)
  if (mode === 'points') return !input.trim() ? '' : options.decode ? fromCodePoints(input) : toCodePoints(input)
  if (mode === 'binary') return options.decode ? binaryToText(input) : textToBinary(input)
  if (mode === 'ip') return input.trim() ? ipv4ToBinary(input) : ''
  if (mode === 'url') return input.trim() ? urlLines(input) : ''
  if (mode === 'atbash') return atbash(input)
  if (mode === 'xor') return options.decode ? xorFromHex(input, options.extra) : xorHex(input, options.extra)
  if (mode === 'nato') return options.decode ? fromNato(input) : toNato(input)
  if (mode === 'qp') return options.decode ? decodeQuotedPrintable(input) : encodeQuotedPrintable(input)
  if (mode === 'gzip') return options.decode ? gunzipBase64(input) : gzipBase64(input)
  if (mode === 'sri') return sriHash(input)
  if (mode === 'hmac') return hmacSha256(input, options.extra)
  if (mode === 'auth') return basicAuthHeader(input, options.extra)
  if (mode === 'data') return options.decode ? fromDataUri(input) : toDataUri(options.extra, input)
  if (mode === 'unicode') {
    return options.decode ? unicodeUnescape(input) : unicodeEscape(input, options.unicodeStyle, options.escapeAll)
  }
  if (mode === 'decimal') return options.decode ? codesToText(input, 10) : textToCodes(input, 10)
  if (mode === 'octal') return options.decode ? codesToText(input, 8) : textToCodes(input, 8)
  if (mode === 'xmlcheck') {
    const result = checkXml(input)
    if (result.ok) {
      return `Well-formed.\nRoot element <${result.root}>, ${result.elements} element${result.elements === 1 ? '' : 's'} in all.`
    }
    const where =
      result.line !== null ? `Line ${result.line}${result.column !== null ? `, column ${result.column}` : ''}: ` : ''
    throw new Error(`Not well-formed. ${where}${result.message}`)
  }
  if (mode === 'types') return input.trim() ? jsonToTypes(input) : ''
  if (mode === 'xml') return formatXml(input)
  if (mode === 'chmod') {
    if (!input.trim()) return ''
    const modeBits = explainChmod(input)
    return `${modeBits.octal}\n${modeBits.symbolic}`
  }
  if (mode === 'http') return input.trim() ? httpStatus(input) : ''
  if (mode === 'luhn') return luhnValid(input) ? 'Valid' : 'Not valid'
  if (mode === 'isbn') {
    const result = isbnValid(input)
    return `${result.kind}: ${result.valid ? 'valid' : 'not valid'}`
  }
  if (mode === 'hamming') return String(hammingDistance(input, options.extra))
  return ''
}

function urlLines(input: string): string {
  const parts = parseUrlParts(input)
  const rows: [string, string][] = [
    ['protocol', parts.protocol],
    ['user', parts.username],
    ['password', parts.password],
    ['host', parts.host],
    ['path', parts.pathname],
    ['query', parts.search],
    ['hash', parts.hash],
  ]
  // A query value may be empty, and that is worth seeing. A part that is not there is left out.
  return [
    ...rows.filter(([, value]) => value),
    ...parts.params.map(({ key, value }): [string, string] => [`?${key}`, value]),
  ]
    .map(([name, value]) => `${name}: ${value}`)
    .join('\n')
}
