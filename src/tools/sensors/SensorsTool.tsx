import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import { CameraCheck } from './CameraCheck'
import { MicCheck } from './MicCheck'
import './sensors.css'
import { StickCheck } from './StickCheck'

const MODES = ['camera', 'mic', 'stick'] as const

export default function SensorsTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode(MODES, 'camera')
  const labels = {
    camera: L('Camera', 'कैमरा'),
    mic: L('Microphone', 'माइक्रोफ़ोन'),
    stick: L('Stick drift', 'स्टिक ड्रिफ्ट'),
  }

  return (
    <ToolLayout
      title="Sensors"
      lede="Test the camera or the microphone, or see how far a controller stick rests from the centre. Nothing is recorded."
    >
      <div className="sensors-tool">
        <Segmented
          label={L('Check', 'जाँच')}
          value={mode}
          options={MODES.map((id) => ({ value: id, label: labels[id] }))}
          onChange={setMode}
        />
        {mode === 'camera' ? <CameraCheck L={L} /> : null}
        {mode === 'mic' ? <MicCheck L={L} /> : null}
        {mode === 'stick' ? <StickCheck L={L} /> : null}
      </div>
    </ToolLayout>
  )
}
