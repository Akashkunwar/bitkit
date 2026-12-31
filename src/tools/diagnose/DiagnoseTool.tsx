import { useState } from 'react'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { useI18n } from '../../lib/i18n'
import { useQueryMode } from '../../lib/useQueryMode'
import './diagnose.css'
import { KeyboardCheck } from './KeyboardCheck'
import { MouseCheck } from './MouseCheck'
import { PadCheck } from './PadCheck'
import { ScreenCheck } from './ScreenCheck'
import { SoundCheck } from './SoundCheck'
import { TouchCheck } from './TouchCheck'

const DESK = ['keyboard', 'mouse', 'touch', 'controller', 'screen', 'sound'] as const
/** A phone has no keyboard to press, so the checks it can use come first. */
const HANDHELD = ['screen', 'touch', 'sound', 'controller', 'keyboard', 'mouse'] as const

export default function DiagnoseTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [modes] = useState(() => (window.matchMedia?.('(pointer: coarse)').matches ? HANDHELD : DESK))
  const [mode, setMode] = useQueryMode(modes, modes[0])
  const labels = {
    keyboard: L('Keyboard', 'कीबोर्ड'),
    mouse: L('Mouse', 'माउस'),
    touch: L('Touch', 'टच'),
    controller: L('Controller', 'कंट्रोलर'),
    screen: L('Screen', 'स्क्रीन'),
    sound: L('Speakers', 'स्पीकर'),
  }

  return (
    <ToolLayout
      title="Device check"
      lede="See whether the keyboard, mouse, touchscreen, controller, screen and speakers work. Nothing is recorded."
    >
      <div className="diag-tool">
        <Segmented
          label={L('Check', 'जाँच')}
          value={mode}
          options={modes.map((id) => ({ value: id, label: labels[id] }))}
          onChange={setMode}
          block
        />
        {mode === 'keyboard' ? <KeyboardCheck L={L} /> : null}
        {mode === 'mouse' ? <MouseCheck L={L} /> : null}
        {mode === 'touch' ? <TouchCheck L={L} /> : null}
        {mode === 'controller' ? <PadCheck L={L} /> : null}
        {mode === 'screen' ? <ScreenCheck L={L} /> : null}
        {mode === 'sound' ? <SoundCheck L={L} /> : null}
      </div>
    </ToolLayout>
  )
}
