import { useMemo, useState } from 'react'
import { SendTo } from '../../components/SendTo'
import { NumberSlider } from '../../components/NumberSlider'
import { ToolLayout } from '../../components/ToolLayout'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { countText } from '../../lib/textCount'
import { loremParagraphs } from '../../lib/textbench'
import { useCopied } from '../../lib/useCopied'

/** Text that only fills space, for a page whose real words are not written yet. */
export default function LoremTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [paragraphs, setParagraphs] = useState(3)
  const [seed, setSeed] = useState(1)
  const [html, setHtml] = useState(false)
  const { copied, copy } = useCopied()
  const plain = useMemo(() => loremParagraphs(paragraphs, seed), [paragraphs, seed])
  const text = html
    ? plain
        .split('\n\n')
        .map((part) => `<p>${part}</p>`)
        .join('\n')
    : plain
  const counts = useMemo(() => countText(plain), [plain])

  return (
    <ToolLayout
      title="Lorem ipsum generator"
      lede="Filler text for a design or a form, until the real words are ready."
    >
      <div className="split">
        <section className="panel stack">
          <NumberSlider
            label={L('Paragraphs', 'पैराग्राफ़')}
            min={1}
            max={12}
            value={paragraphs}
            onChange={setParagraphs}
          />
          <label className="switch">
            <input type="checkbox" checked={html} onChange={(event) => setHtml(event.target.checked)} />
            {L('With <p> tags', '<p> टैग के साथ')}
          </label>
          <div className="row">
            <button type="button" className="btn" onClick={() => setSeed((value) => value + 1)}>
              {L('Different words', 'दूसरे शब्द')}
            </button>
          </div>
          <p className="hint" role="status">
            {L(
              `${counts.words} words, ${counts.graphemes} characters`,
              `${counts.words} शब्द, ${counts.graphemes} अक्षर`,
            )}
          </p>
        </section>
        <section className="panel stack">
          <label className="field">
            <span>{L('Your filler text', 'आपका नमूना टेक्स्ट')}</span>
            <textarea className="text-input" rows={12} readOnly value={text} />
          </label>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void copy(text)}>
              {copied ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() =>
                void downloadNamed(
                  new Blob([text], { type: html ? 'text/html' : 'text/plain' }),
                  `lorem.${html ? 'html' : 'txt'}`,
                )
              }
            >
              {L('Download', 'डाउनलोड करें')}
            </button>
          </div>
        </section>
      </div>
      <SendTo from="lorem" text={text} />
    </ToolLayout>
  )
}
