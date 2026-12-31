import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { BinauralPanel } from './BinauralPanel'
import { DtmfPanel } from './DtmfPanel'
import { MetronomePanel } from './MetronomePanel'
import { SweepPanel } from './SweepPanel'
import { TonePanel } from './TonePanel'

const TABS = ['metronome', 'sweep', 'binaural', 'dtmf'] as const

export default function BeatTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [tab, setTab] = useQueryMode(TABS, 'metronome')

  // Each panel owns its sound, so leaving one silences it.
  return (
    <ToolLayout
      title="Metronome & tone generator"
      lede="A metronome with time signatures, tap tempo, a steady tone, frequency sweeps, binaural beats and phone keypad tones."
    >
      <Segmented
        label={L('Tool', 'उपकरण')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'metronome', label: L('Metronome', 'मेट्रोनोम') },
          { value: 'sweep', label: L('Sweep', 'चढ़ता सुर') },
          { value: 'binaural', label: L('Binaural', 'बाइनॉरल') },
          { value: 'dtmf', label: L('Keypad', 'फ़ोन कीपैड'), title: 'DTMF' },
        ]}
      />
      {tab === 'sweep' ? <SweepPanel /> : null}
      {tab === 'binaural' ? <BinauralPanel /> : null}
      {tab === 'dtmf' ? <DtmfPanel /> : null}
      {tab === 'metronome' ? (
        <>
          <MetronomePanel />
          <TonePanel />
        </>
      ) : null}
    </ToolLayout>
  )
}
