import { Activity, useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { FillForm } from './FillForm'
import { MakeForm } from './MakeForm'
import { useSide } from './sides'
import './forms.css'

const MODES = ['fill', 'make'] as const

export default function FormsTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode<(typeof MODES)[number]>(MODES, 'fill')
  const fill = useSide()
  const make = useSide()
  const [made, setMade] = useState<File | null>(null)
  const [bare, setBare] = useState<File | null>(null)

  return (
    <ToolLayout
      title={L('PDF forms', 'PDF फ़ॉर्म')}
      lede={L(
        'Fill in a PDF form on its own pages, or put fields on a PDF to make a form.',
        'PDF फ़ॉर्म उसी के पेज पर भरें, या PDF पर खाने लगाकर फ़ॉर्म बनाएँ।',
      )}
    >
      <Segmented
        label={L('What to do', 'क्या करना है')}
        hideLabel
        value={mode}
        options={[
          { value: 'fill', label: L('Fill in a form', 'फ़ॉर्म भरें') },
          { value: 'make', label: L('Make a form', 'फ़ॉर्म बनाएँ') },
        ]}
        onChange={setMode}
      />
      {/* Each side keeps its work while the other is on show. */}
      <Activity mode={mode === 'fill' ? 'visible' : 'hidden'}>
        <FillForm
          {...fill}
          arrived={made}
          onArrived={() => setMade(null)}
          onMake={(file) => {
            setBare(file)
            setMode('make')
          }}
        />
      </Activity>
      <Activity mode={mode === 'make' ? 'visible' : 'hidden'}>
        <MakeForm
          {...make}
          arrived={bare}
          onArrived={() => setBare(null)}
          onTry={(file) => {
            setMade(file)
            setMode('fill')
          }}
        />
      </Activity>
    </ToolLayout>
  )
}
