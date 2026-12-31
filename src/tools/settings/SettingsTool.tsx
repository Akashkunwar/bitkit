import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useTheme } from '../../app/useTheme'
import { StatusText } from '../../components/StatusText'
import { ToolLayout } from '../../components/ToolLayout'
import { reloadHiddenCategories } from '../../lib/hiddenCategories'
import { initialLanguage, useI18n } from '../../lib/i18n'
import { numberStyle, setNumberStyle } from '../../lib/numberStyle'
import { setSingleKeysOn, singleKeysOn } from '../../lib/singleKeys'
import { reloadPins } from '../../lib/usePins'
import { AppearancePanel } from './AppearancePanel'
import { BackupPanel } from './BackupPanel'
import { CategoriesPanel } from './CategoriesPanel'
import { CLEARED, ClearPanel } from './ClearPanel'
import { GamesPanel } from './GamesPanel'
import { HistoryPanel } from './HistoryPanel'
import { InstallPanel } from './InstallPanel'
import { KeysPanel } from './KeysPanel'
import { LanguagePanel } from './LanguagePanel'
import { NumbersPanel } from './NumbersPanel'
import { OfflinePanel } from './OfflinePanel'
import { RestorePanel } from './RestorePanel'
import { StoragePanel } from './StoragePanel'
import './settings.css'

export default function SettingsTool() {
  const { syncFromStorage } = useTheme()
  const { language, setLanguage } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [cleared] = useState(() => params.has(CLEARED))
  /** Goes up when stored values changed underneath the panels, which then read them again. */
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (params.has(CLEARED)) navigate({ search: '' }, { replace: true })
  }, [params, navigate])

  // Restoring writes storage directly. Without this the page would keep showing
  // the old theme, language and pins.
  const resync = () => {
    syncFromStorage()
    setLanguage(initialLanguage())
    void reloadPins()
    reloadHiddenCategories()
    setSingleKeysOn(singleKeysOn())
    setNumberStyle(numberStyle())
    setVersion((now) => now + 1)
  }

  return (
    <ToolLayout
      title="Data & settings"
      lede="How BitKit looks, and everything it keeps in this browser. Back it up, move it to another device, or clear it."
    >
      <div className="settings">
        <StatusText>
          {cleared
            ? L(
                'Everything is cleared. This is BitKit as on a first visit.',
                'सब मिटा दिया गया। BitKit अब पहली बार जैसा है।',
              )
            : null}
        </StatusText>
        <LanguagePanel />
        <AppearancePanel />
        <NumbersPanel key={`numbers-${version}`} />
        <KeysPanel key={`keys-${version}`} />
        <CategoriesPanel />
        <InstallPanel />
        <BackupPanel version={version} />
        <RestorePanel onRestored={resync} />
        <OfflinePanel version={version} />
        <StoragePanel version={version} />
        <HistoryPanel version={version} />
        <GamesPanel version={version} />
        <ClearPanel />
      </div>
    </ToolLayout>
  )
}
