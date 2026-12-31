import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useHandoff } from '../../lib/useHandoff'
import { useQueryMode } from '../../lib/useQueryMode'
import '../signrequest/signrequest.css'
import { CheckPanel } from './CheckPanel'
import { SignPanel } from './SignPanel'
import './pdfsign.css'

const MODES = ['sign', 'check'] as const

export default function PdfSignTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<(typeof MODES)[number]>(MODES, 'sign')
  const [first, setFirst] = useState<File | null>(null)
  useHandoff((payload) => {
    if (payload.files?.[0]) setFirst(payload.files[0])
  })

  return (
    <ToolLayout
      title={L('Digital signature for PDF', 'PDF पर डिजिटल हस्ताक्षर')}
      lede={L(
        'Sign a PDF with your certificate, or check whether a signed PDF was changed.',
        'अपने सर्टिफ़िकेट से PDF पर हस्ताक्षर करें, या देखें कि हस्ताक्षर वाली PDF बदली तो नहीं गई।',
      )}
    >
      <Segmented
        label={L('What to do', 'क्या करना है')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'sign', label: L('Sign', 'हस्ताक्षर करें') },
          { value: 'check', label: L('Check signatures', 'हस्ताक्षर जाँचें') },
        ]}
      />
      {mode === 'sign' ? <SignPanel first={first} /> : <CheckPanel first={first} />}
    </ToolLayout>
  )
}
