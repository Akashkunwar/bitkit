import { useMemo, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { SendTo } from '../../components/SendTo'
import { ToolLayout } from '../../components/ToolLayout'
import { downloadNamed } from '../../lib/download'
import { useDraft } from '../../lib/drafts'
import { useI18n } from '../../lib/i18n'
import { oldTextAddress } from '../../lib/oldTextLinks'
import { useShareLink } from '../../lib/shareLink'
import { applyCase, type CaseMode } from '../../lib/textbench'
import { useCopied } from '../../lib/useCopied'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import './case.css'

type Choice = { id: CaseMode; en: string; hi: string }

const WRITING: Choice[] = [
  { id: 'upper', en: 'UPPER CASE', hi: 'UPPER CASE (सब बड़े)' },
  { id: 'lower', en: 'lower case', hi: 'lower case (सब छोटे)' },
  { id: 'title', en: 'Title Case', hi: 'Title Case (हर शब्द बड़ा)' },
  { id: 'sentence', en: 'Sentence case', hi: 'Sentence case (वाक्य का पहला)' },
]
const CODE: Choice[] = [
  { id: 'camel', en: 'camelCase', hi: 'camelCase' },
  { id: 'pascal', en: 'PascalCase', hi: 'PascalCase' },
  { id: 'snake', en: 'snake_case', hi: 'snake_case' },
  { id: 'kebab', en: 'kebab-case (web address)', hi: 'kebab-case (वेब पता)' },
]
const CASE_IDS = [...WRITING, ...CODE].map((choice) => choice.id)

export default function CaseTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<CaseMode>(CASE_IDS, 'upper')
  const [text, setText] = useState('')
  useDraft('text', text, setText)
  useShareLink({ input: [text, setText] })
  const { copied, copy } = useCopied()
  useHandoff((payload) => {
    if (payload.text) setText(payload.text)
    else if (payload.files?.[0]) void payload.files[0].text().then(setText)
  })
  const output = useMemo(() => applyCase(text, mode), [text, mode])

  const [params] = useSearchParams()
  const moved = oldTextAddress('/case-converter', params.get('mode'))
  if (moved) return <Navigate to={moved} replace />

  const group = (label: string, choices: Choice[]) => (
    <div role="group" aria-label={label} className="case-group">
      <span className="field-label" aria-hidden="true">
        {label}
      </span>
      <div className="case-choices">
        {choices.map((choice) => (
          <button
            key={choice.id}
            type="button"
            className="case-choice"
            aria-pressed={mode === choice.id}
            onClick={() => setMode(choice.id)}
          >
            {L(choice.en, choice.hi)}
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <ToolLayout title="Case converter" lede="Change text to capitals, small letters, title case, or a style for code.">
      {group(L('For writing', 'लिखने के लिए'), WRITING)}
      {group(L('For code and file names', 'कोड और फ़ाइल के नाम के लिए'), CODE)}
      <div className="case-panes">
        <label className="field">
          <span>{L('Your text', 'आपका टेक्स्ट')}</span>
          <textarea
            className="code-area"
            rows={12}
            value={text}
            placeholder={L('Type or paste here', 'यहाँ लिखें या पेस्ट करें')}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div>
          <label className="field">
            <span>{L('Result', 'नतीजा')}</span>
            <textarea className="code-area" rows={12} readOnly value={output} />
          </label>
          {output ? (
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={() => void copy(output)}>
                {copied ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => void downloadNamed(new Blob([output], { type: 'text/plain' }), 'text.txt')}
              >
                {L('Download', 'डाउनलोड करें')}
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <SendTo from="text" text={output} />
    </ToolLayout>
  )
}
