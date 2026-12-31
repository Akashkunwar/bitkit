import { useMemo, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { Segmented } from '../../components/Segmented'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { useDraft } from '../../lib/drafts'
import { useI18n } from '../../lib/i18n'
import { krutiToUnicode, unicodeToKruti } from '../../lib/kruti'
import { useShareLink } from '../../lib/shareLink'
import { toDevanagari, toRoman } from '../../lib/transliterate'
import { applyStyle, STYLES, toPlain } from '../../lib/unicodeStyle'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { PlayPanel } from './PlayPanel'

const STYLE_HI: Record<(typeof STYLES)[number]['id'], string> = {
  bold: 'मोटा',
  italic: 'तिरछा',
  boldItalic: 'मोटा तिरछा',
  sansBold: 'सादा मोटा',
  sansItalic: 'सादा तिरछा',
  script: 'लिखावट',
  scriptBold: 'मोटी लिखावट',
  fraktur: 'पुराना जर्मन',
  doubleStruck: 'दोहरी रेखा',
  mono: 'टाइपराइटर',
  fullwidth: 'चौड़ा',
  circled: 'गोले में',
  squared: 'चौकोर में',
  smallCaps: 'छोटे कैपिटल',
  upsideDown: 'उल्टा',
  strike: 'कटा हुआ',
  underline: 'रेखांकित',
}

const SCRIPTS = [
  { id: 'dev', en: 'Roman to Hindi', hi: 'रोमन से हिन्दी', run: toDevanagari },
  { id: 'rom', en: 'Hindi to Roman', hi: 'हिन्दी से रोमन', run: toRoman },
  { id: 'kruti', en: 'Kruti Dev to Unicode', hi: 'कृतिदेव से यूनिकोड', run: krutiToUnicode },
  { id: 'unicode', en: 'Unicode to Kruti Dev', hi: 'यूनिकोड से कृतिदेव', run: unicodeToKruti },
] as const
type Script = (typeof SCRIPTS)[number]['id']
const SCRIPT_IDS = SCRIPTS.map((script) => script.id)

export default function StylerTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [text, setText] = useState('BitKit runs on your device')
  const [times, setTimes] = useState(3)
  useDraft('styler', text, setText)
  useShareLink({ text: [text, setText], times: [times, setTimes, (n) => Number.isInteger(n) && n > 0 && n <= 200] })
  const [mode, setMode] = useQueryMode<'style' | 'script' | 'play'>(['style', 'script', 'play'], 'style')
  const [script, setScript] = useQueryMode<Script>(SCRIPT_IDS, 'dev', 'to')
  const { copied, copy } = useCopied()

  useHandoff((payload) => {
    if (payload.text) setText(payload.text)
  })

  const styled = useMemo(
    () => (mode === 'style' ? STYLES.map((style) => ({ ...style, output: applyStyle(text, style.id) })) : []),
    [text, mode],
  )
  const written = useMemo(() => {
    if (mode !== 'script') return ''
    try {
      return SCRIPTS.find((item) => item.id === script)!.run(text)
    } catch {
      return null
    }
  }, [mode, script, text])
  const plain = toPlain(text)

  return (
    <ToolLayout
      title="Fancy text generator"
      lede="Bold, italic and script letters for a bio or a post, Hindi typed in Roman, and small tricks with words."
    >
      <Segmented
        label={L('What to make', 'क्या बनाना है')}
        value={mode}
        options={[
          { value: 'style', label: L('Fancy letters', 'सजावटी अक्षर') },
          { value: 'script', label: L('Hindi and Roman', 'हिन्दी और रोमन') },
          { value: 'play', label: L('Repeat and more', 'दोहराना वग़ैरह') },
        ]}
        onChange={setMode}
      />
      <label className="field">
        <span>{L('Your text', 'आपका टेक्स्ट')}</span>
        <textarea
          className="text-input"
          rows={3}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={L('Type something', 'कुछ लिखें')}
        />
      </label>

      {mode === 'style' ? (
        <>
          {plain !== text ? (
            <div className="row">
              <button type="button" className="btn" onClick={() => setText(plain)}>
                {L('Back to plain letters', 'सादे अक्षरों में लौटाएँ')}
              </button>
            </div>
          ) : null}
          <div className="result-list" style={{ marginTop: '1rem' }}>
            {styled.map((style) => (
              <div key={style.id} className="result-row styler-row">
                <span className="pill styler-label">{L(style.label, STYLE_HI[style.id])}</span>
                <span className="styled-out">{style.output}</span>
                <button
                  type="button"
                  className="btn-ghost styler-copy"
                  disabled={!style.output}
                  aria-label={L(`Copy ${style.label}`, `${STYLE_HI[style.id]} कॉपी करें`)}
                  onClick={() => void copy(style.output, style.id)}
                >
                  {copied === style.id ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
                </button>
              </div>
            ))}
          </div>
          <div className="panel" style={{ marginTop: '1.2rem' }}>
            <h2 className="field-label">{L('Before you use these', 'इस्तेमाल से पहले')}</h2>
            <ul className="plain-list">
              <li>
                {L(
                  'These are special symbols that look like letters. Many screen readers spell them out one by one or skip them.',
                  'ये अक्षर जैसे दिखने वाले चिह्न हैं। कई स्क्रीन रीडर इन्हें एक-एक करके बोलते हैं या छोड़ देते हैं।',
                )}
              </li>
              <li>
                {L('A name written this way will not come up in a search.', 'इस तरह लिखा नाम खोजने पर नहीं मिलता।')}
              </li>
              <li>
                {L(
                  'Some apps do not accept them in names, and old devices show empty boxes.',
                  'कुछ ऐप नाम में इन्हें नहीं लेते, और पुराने डिवाइस खाली डिब्बे दिखाते हैं।',
                )}
              </li>
              <li>{L('A word or two is plenty.', 'एक-दो शब्द काफ़ी हैं।')}</li>
            </ul>
          </div>
          <SendTo from="styler" text={styled[0]?.output} />
        </>
      ) : null}

      {mode === 'script' ? (
        <>
          <label className="field">
            <span>{L('Change', 'बदलें')}</span>
            <select className="text-input" value={script} onChange={(event) => setScript(event.target.value as Script)}>
              {SCRIPTS.map((item) => (
                <option key={item.id} value={item.id}>
                  {L(item.en, item.hi)}
                </option>
              ))}
            </select>
            {script === 'dev' ? (
              <span className="hint">
                {L(
                  'Write long vowels twice (aa, ee, oo), and tt and dd for ट and ड.',
                  'लंबे स्वर दो बार लिखें (aa, ee, oo), और ट व ड के लिए tt और dd।',
                )}
              </span>
            ) : script === 'kruti' || script === 'unicode' ? (
              <span className="hint">
                {L(
                  'Kruti Dev is an old Hindi font that hides Hindi under English letters. Unicode works everywhere.',
                  'कृतिदेव पुराना फ़ॉन्ट है जिसमें अंग्रेज़ी अक्षरों पर हिन्दी दिखती है। यूनिकोड हर जगह चलता है।',
                )}
              </span>
            ) : null}
          </label>
          {written === null ? (
            <ErrorText>{L('This text did not convert.', 'यह टेक्स्ट नहीं बदला।')}</ErrorText>
          ) : (
            <>
              <label className="field">
                <span>{L('Result', 'नतीजा')}</span>
                <textarea className="text-input" rows={5} readOnly value={written} />
              </label>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!written}
                  onClick={() => void copy(written, 'written')}
                >
                  {copied === 'written' ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
                </button>
              </div>
              <SendTo from="styler" text={written} />
            </>
          )}
        </>
      ) : null}

      {mode === 'play' ? <PlayPanel text={text} times={times} setTimes={setTimes} /> : null}
    </ToolLayout>
  )
}
