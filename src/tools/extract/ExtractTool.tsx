import { useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useDraft } from '../../lib/drafts'
import { useI18n } from '../../lib/i18n'
import { oldTextAddress } from '../../lib/oldTextLinks'
import { useShareLink } from '../../lib/shareLink'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import { CleanPanel } from './CleanPanel'
import { FindPanel } from './FindPanel'
import { RedactPanel } from './RedactPanel'
import { ReplacePanel } from './ReplacePanel'

const MODE_IDS = ['extract', 'clean', 'replace', 'redact'] as const
type Mode = (typeof MODE_IDS)[number]

const SAMPLE = `Launch day! Thanks @asha_r and @ravi.k for the help. #Launch #भारत #smallbusiness
Orders up 18.5% this week: ₹1,25,000 from 342 customers, refunds -₹2,400.
Call +91 98765 43210 or 022 2345 6789, US support (415) 555-0123.
Write to hello@example.com or visit https://example.com/launch.
Card on file 4111 1111 1111 1111, PAN ABCDE1234F, IFSC HDFC0001234.`

/** Pulls things out of a text, tidies it, swaps words in it, and hides what is private. */
export default function ExtractTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<Mode>(MODE_IDS, 'extract')
  const [text, setText] = useState(SAMPLE)
  useDraft('extract', text, setText)
  useShareLink({ text: [text, setText] })
  useHandoff((payload) => {
    if (payload.text) setText(payload.text)
    else if (payload.files?.[0]) void payload.files[0].text().then(setText)
  })

  const [params] = useSearchParams()
  const moved = oldTextAddress('/text-extract', params.get('mode'))
  if (moved) return <Navigate to={moved} replace />

  return (
    <ToolLayout
      title="Clean & extract text"
      lede="Pull out emails, phone numbers and hashtags, tidy spaces and lines, swap words, or hide private details."
    >
      <label className="field">
        <span>{L('Your text', 'आपका टेक्स्ट')}</span>
        <textarea
          className="code-area ext-input"
          rows={8}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <Segmented
        label={L('What to do', 'क्या करना है')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'extract', label: L('Extract', 'निकालें') },
          { value: 'clean', label: L('Clean', 'साफ़ करें') },
          { value: 'replace', label: L('Find and replace', 'खोजें और बदलें') },
          { value: 'redact', label: L('Hide private details', 'निजी जानकारी छिपाएँ') },
        ]}
      />
      <div className="ext-section">
        {mode === 'extract' ? <FindPanel text={text} /> : null}
        {mode === 'clean' ? <CleanPanel text={text} onUse={setText} /> : null}
        {mode === 'replace' ? <ReplacePanel text={text} setText={setText} /> : null}
        {mode === 'redact' ? <RedactPanel text={text} /> : null}
      </div>
    </ToolLayout>
  )
}
