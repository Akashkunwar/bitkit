import { useMemo, useState } from 'react'
import { ToolLayout } from '../../components/ToolLayout'
import { Segmented } from '../../components/Segmented'
import { colourHex } from '../../lib/pasteKind'
import { isColourText, readColourList } from '../../lib/colourText'
import { useI18n } from '../../lib/i18n'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { useQueryMode } from '../../lib/useQueryMode'
import { useShareLink } from '../../lib/shareLink'
import { useHandoff } from '../../lib/useHandoff'
import { ContrastGrid } from './ContrastGrid'
import { ContrastPair } from './ContrastPair'
import { CONTRAST_DEFAULTS, GOALS, type ContrastSettings } from './settings'
import './contrast.css'

const MODES = ['pair', 'grid'] as const

const RULES: SettingRules<ContrastSettings> = {
  fg: isColourText,
  bg: isColourText,
  goal: GOALS,
  list: (text) => text.length <= 20_000,
}

export default function ContrastTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode(MODES, 'pair')
  const { settings, update, preview } = useToolSettings('contrast', CONTRAST_DEFAULTS, RULES)
  useShareLink({
    fg: [settings.fg, (fg) => preview({ fg }), isColourText],
    bg: [settings.bg, (bg) => preview({ bg }), isColourText],
    apca: [settings.apca, (apca) => preview({ apca })],
    goal: [settings.goal, (goal) => preview({ goal }), GOALS],
    list: [settings.list, (list) => preview({ list }), (list) => list.length <= 20_000],
  })

  const { files, clear } = useIncoming((text) => {
    const colour = colourHex(text.trim())
    if (colour) return preview({ fg: colour })
    if (readColourList(text).colours.length > 1) {
      preview({ list: text.slice(0, 20_000) })
      setMode('grid')
    }
  })

  return (
    <ToolLayout
      title="Contrast checker"
      lede="Check whether text, icons and borders are easy to see, for one pair of colours or a whole palette."
    >
      <Segmented
        label={L('Check', 'जाँचें')}
        value={mode}
        onChange={setMode}
        options={[
          { value: 'pair', label: L('One pair', 'एक जोड़ी') },
          { value: 'grid', label: L('A whole palette', 'पूरा पैलेट') },
        ]}
      />
      {mode === 'pair' ? (
        <ContrastPair settings={settings} update={update} incoming={files} onTaken={clear} />
      ) : (
        <ContrastGrid
          settings={settings}
          update={update}
          onOpen={(fg, bg) => {
            update({ fg, bg })
            setMode('pair')
          }}
        />
      )}
    </ToolLayout>
  )
}

/** A screenshot or a colour sent from another tool. */
function useIncoming(onText: (text: string) => void) {
  const [files, setFiles] = useState<File[] | null>(null)
  useHandoff((payload) => {
    if (payload.files?.length) setFiles(payload.files)
    if (payload.text) onText(payload.text)
  })
  return useMemo(() => ({ files, clear: () => setFiles(null) }), [files])
}
