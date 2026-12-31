import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { MixPanel } from './MixPanel'
import { PalettePanel } from './PalettePanel'
import './mix.css'

export default function MixTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode(['generate', 'mix'] as const, 'generate')
  return (
    <ToolLayout
      title="Palette generator"
      lede="Colours that go together. Lock the ones you like and ask for more, or mix two of your own."
    >
      <Segmented
        label={L('What to make', 'क्या बनाएँ')}
        hideLabel
        value={mode}
        onChange={setMode}
        options={[
          { value: 'generate', label: L('Palette', 'पैलेट') },
          { value: 'mix', label: L('Mix and shades', 'मिश्रण और शेड') },
        ]}
      />
      {mode === 'generate' ? <PalettePanel /> : <MixPanel />}
    </ToolLayout>
  )
}
