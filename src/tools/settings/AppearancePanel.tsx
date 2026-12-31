import { ThemeChip } from '../../app/ThemeMenu'
import { useTheme } from '../../app/useTheme'
import { Segmented } from '../../components/Segmented'
import { useI18n } from '../../lib/i18n'
import { useMedia } from '../../lib/useMedia'
import { TEXT_SCALES, THEMES, type ThemeId, type ThemeMeta } from '../../lib/theme'

const THEME_HI: Record<ThemeId, { name: string; hint: string }> = {
  light: { name: 'हल्की', hint: 'शुरू में यही रहती है' },
  dark: { name: 'गहरी', hint: 'गहरे रंग, पर पूरी काली नहीं' },
  paper: { name: 'काग़ज़', hint: 'गरम रंग, पढ़ने और लिखने के लिए' },
  midnight: { name: 'आधी रात', hint: 'पूरी काली, OLED फ़ोन की बैटरी बचाती है' },
  contrast: { name: 'तेज़ कंट्रास्ट', hint: 'सबसे साफ़ अक्षर, बिना छाया' },
}
const SCALE_HI: Record<string, string> = { Small: 'छोटे', Default: 'सामान्य', Large: 'बड़े', Largest: 'सबसे बड़े' }

/**
 * Appearance lives here as well as in the top bar: the menu there is for
 * switching theme quickly, this is where the rest of the choices have room to
 * explain themselves.
 */
export function AppearancePanel() {
  const { mode, systemTheme, pair, prefs, setMode, setPair, setPrefs } = useTheme()
  const { language } = useI18n()
  const hindi = language === 'hi'
  const L = (en: string, hi: string) => (hindi ? hi : en)
  const nameOf = (theme: ThemeMeta) => (hindi ? THEME_HI[theme.id].name : theme.label)
  const hintOf = (theme: ThemeMeta) => (hindi ? THEME_HI[theme.id].hint : theme.hint)
  const moreContrast = useMedia('(prefers-contrast: more)')
  const now = THEMES.find((theme) => theme.id === systemTheme)
  const choices = (appearance: ThemeMeta['appearance']) =>
    THEMES.filter((theme) => theme.appearance === appearance).map((theme) => (
      <option key={theme.id} value={theme.id}>
        {nameOf(theme)}
      </option>
    ))

  return (
    <section className="panel" aria-labelledby="appearance-title">
      <h2 id="appearance-title">{L('Appearance', 'रूप')}</h2>

      <div className="theme-grid" role="radiogroup" aria-label={L('Theme', 'थीम')}>
        {THEMES.map((theme) => (
          <button
            key={theme.id}
            type="button"
            role="radio"
            className="theme-option"
            aria-checked={mode === theme.id}
            onClick={() => setMode(theme.id)}
          >
            <ThemeChip id={theme.id} />
            <span className="theme-option-text">
              <span className="theme-name">{nameOf(theme)}</span>
              <span className="theme-option-hint">{hintOf(theme)}</span>
            </span>
          </button>
        ))}
        <button
          type="button"
          role="radio"
          className="theme-option"
          aria-checked={mode === 'system'}
          onClick={() => setMode('system')}
        >
          <ThemeChip id={systemTheme} />
          <span className="theme-option-text">
            <span className="theme-name">{L('Match this device', 'डिवाइस जैसी')}</span>
            <span className="theme-option-hint">
              {now
                ? L(
                    `Changes when your device does. Right now that is ${nameOf(now)}.`,
                    `डिवाइस के साथ बदलती है। अभी: ${nameOf(now)}।`,
                  )
                : null}
            </span>
          </span>
        </button>
      </div>

      {mode === 'system' && moreContrast ? (
        <p className="hint">
          {L(
            'This device asks for more contrast, so the clearest themes stand in for Light and Dark.',
            'इस डिवाइस पर ज़्यादा कंट्रास्ट चालू है, इसलिए हल्की और गहरी की जगह सबसे साफ़ थीम चलती हैं।',
          )}
        </p>
      ) : null}
      {mode === 'system' ? (
        <div className="row settings-pair">
          <label className="field">
            <span>{L('When the device is light', 'जब डिवाइस हल्के रंग में हो')}</span>
            <select value={pair.light} onChange={(event) => setPair({ ...pair, light: event.target.value as ThemeId })}>
              {choices('light')}
            </select>
          </label>
          <label className="field">
            <span>{L('When the device is dark', 'जब डिवाइस गहरे रंग में हो')}</span>
            <select value={pair.dark} onChange={(event) => setPair({ ...pair, dark: event.target.value as ThemeId })}>
              {choices('dark')}
            </select>
          </label>
        </div>
      ) : null}

      <Segmented
        label={L('Text size', 'अक्षरों का आकार')}
        value={String(prefs.textScale)}
        options={TEXT_SCALES.map(({ value, label }) => ({
          value: String(value),
          label: L(label, SCALE_HI[label] ?? label),
        }))}
        onChange={(value) => setPrefs({ textScale: Number(value) })}
      />
      <Segmented
        label={L('Spacing', 'जगह')}
        value={prefs.density}
        options={[
          { value: 'comfortable', label: L('Comfortable', 'खुली') },
          { value: 'compact', label: L('Compact', 'कम') },
        ]}
        onChange={(density) => setPrefs({ density })}
      />
      <Segmented
        label={L('Motion', 'हलचल')}
        value={prefs.motion}
        options={[
          { value: 'system', label: L('Match this device', 'डिवाइस जैसी') },
          { value: 'off', label: L('Less motion', 'कम हलचल') },
        ]}
        onChange={(motion) => setPrefs({ motion })}
      />
    </section>
  )
}
