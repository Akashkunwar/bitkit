import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { SendTo } from '../../components/SendTo'
import { useHandoff } from '../../lib/useHandoff'
import { analyse, bandForEase, formatDuration } from '../../lib/readability'
import { useDraft } from '../../lib/drafts'
import { useI18n } from '../../lib/i18n'
import { useShareLink } from '../../lib/shareLink'

const SAMPLE = `BitKit keeps your files on your own device. When you drop an image into the resizer, it is decoded, scaled, and re-encoded by the browser itself, and the result is handed straight back to you as a download.

Nothing is uploaded. There is no account to create, no server that holds a copy, and no analytics watching which tools you open. After the first visit the whole thing works offline.`

const BAND_HI: Record<string, { label: string; note: string }> = {
  Easy: { label: 'आसान', note: 'ज़्यादातर लोग इसे आराम से पढ़ लेंगे।' },
  'Plain English': { label: 'साफ़ अंग्रेज़ी', note: '13 से 15 साल के पाठक के स्तर की।' },
  'Fairly hard': { label: 'थोड़ा कठिन', note: 'विषय जानने वालों के लिए ठीक।' },
  Difficult: { label: 'कठिन', note: 'कॉलेज के स्तर की। कुछ वाक्य छोटे करें।' },
  'Very difficult': { label: 'बहुत कठिन', note: 'नीचे दिए लंबे वाक्यों को तोड़ें।' },
}

export default function ReadabilityTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [text, setText] = useState(SAMPLE)
  useDraft('readability', text, setText)
  useShareLink({ text: [text, setText] })

  useHandoff((payload) => {
    if (payload.text) setText(payload.text)
    else if (payload.files?.[0]) void payload.files[0].text().then(setText)
  })

  const report = useMemo(() => analyse(text), [text])
  const band = bandForEase(report.ease)
  const easePercent = Math.min(100, Math.max(0, report.ease))

  return (
    <ToolLayout
      title="Readability"
      lede="Reading time, a Flesch score, and the sentences that make a text harder than it needs to be."
    >
      <label className="field">
        <span>{L('Your text', 'आपका टेक्स्ट')}</span>
        <textarea
          className="text-input"
          rows={9}
          value={text}
          placeholder={L('Type or paste here', 'यहाँ लिखें या पेस्ट करें')}
          onChange={(e) => setText(e.target.value)}
        />
      </label>

      {!report.words ? (
        <p className="muted">{L('Type or paste a text to begin.', 'शुरू करने के लिए टेक्स्ट लिखें या पेस्ट करें।')}</p>
      ) : (
        <>
          {report.english ? (
            <div className="score-card" data-tone={band.tone}>
              <div>
                <span className="score-value">{Math.round(report.ease)}</span>
                <span className="score-label">{L('Reading ease', 'पढ़ने में आसानी')}</span>
              </div>
              <div className="score-body">
                <strong>{L(band.label, BAND_HI[band.label].label)}</strong>
                <p>{L(band.note, BAND_HI[band.label].note)}</p>
                <div className="score-track" aria-hidden="true">
                  <div className="score-bar" data-tone={band.tone} style={{ width: `${easePercent}%` }} />
                </div>
              </div>
            </div>
          ) : (
            <p className="banner">
              {L(
                'The ease score works for English only, so this text gets its length and reading time.',
                'आसानी का अंक सिर्फ़ अंग्रेज़ी के लिए है, इसलिए इस टेक्स्ट की लंबाई और पढ़ने का समय दिखाया है।',
              )}
            </p>
          )}

          <div className="pill-row">
            <span className="pill">
              <strong>{formatDuration(report.readingTimeSec, language)}</strong> {L('to read', 'पढ़ने में')}
            </span>
            <span className="pill">
              {formatDuration(report.speakingTimeSec, language)} {L('to say aloud', 'बोलने में')}
            </span>
            {report.english ? (
              <span className="pill">
                {L('School grade', 'कक्षा')} {Math.max(1, Math.round(report.grade))}
              </span>
            ) : null}
          </div>

          <div className="pill-row">
            <span className="pill">
              {report.words} {L('words', 'शब्द')}
            </span>
            <span className="pill">
              {report.sentences} {L('sentences', 'वाक्य')}
            </span>
            <span className="pill">
              {report.paragraphs} {L('paragraphs', 'पैराग्राफ़')}
            </span>
            <span className="pill">
              {report.characters} {L('characters', 'अक्षर')}
            </span>
            <span className="pill">
              {report.avgWordsPerSentence.toFixed(1)} {L('words in a sentence', 'शब्द हर वाक्य में')}
            </span>
          </div>

          {report.english ? (
            <div className="grid-tools" style={{ marginTop: '1.2rem' }}>
              <div className="panel">
                <p className="field-label">{L('Passive voice', 'कर्मवाच्य')}</p>
                <div className="big-answer" style={{ margin: '0.2rem 0' }}>
                  <strong>{report.passiveHits}</strong>
                </div>
                <p className="hint">
                  {report.passiveHits === 0
                    ? L('None found.', 'कोई नहीं मिला।')
                    : L('Try writing a few as “X did Y”.', 'कुछ को “X ने Y किया” की तरह लिखकर देखें।')}
                </p>
              </div>
              <div className="panel">
                <p className="field-label">{L('Adverbs', 'क्रिया विशेषण')}</p>
                <div className="big-answer" style={{ margin: '0.2rem 0' }}>
                  <strong>{report.adverbHits}</strong>
                </div>
                <p className="hint">
                  {report.adverbHits <= report.words / 100
                    ? L('About as many as usual.', 'आम तौर पर इतने ही होते हैं।')
                    : L('Many words ending in -ly can often be left out.', '-ly वाले कई शब्द अक्सर हटाए जा सकते हैं।')}
                </p>
              </div>
            </div>
          ) : null}

          {report.longest.length > 1 ? (
            <>
              <p className="field-label" style={{ marginTop: '1.4rem' }}>
                {L('The longest sentences', 'सबसे लंबे वाक्य')}
              </p>
              <div className="result-list">
                {report.longest.map((sentence) => (
                  <div key={sentence.index} className="result-row" style={{ alignItems: 'flex-start' }}>
                    <span className="pill read-pill" data-tone={sentence.words > 25 ? 'warn' : undefined}>
                      {sentence.words} {L('words', 'शब्द')}
                    </span>
                    <span style={{ flex: 1 }}>{sentence.text}</span>
                  </div>
                ))}
              </div>
            </>
          ) : null}

          <p className="hint" style={{ marginTop: '1.2rem' }}>
            {L(
              'The score was made for English prose. Code, lists and technical words read as harder than they are.',
              'यह अंक अंग्रेज़ी गद्य के लिए बना है। कोड, सूचियाँ और तकनीकी शब्द असल से कठिन लगते हैं।',
            )}
          </p>
        </>
      )}

      <SendTo from="readability" text={text} />
    </ToolLayout>
  )
}
