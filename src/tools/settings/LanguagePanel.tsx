import { LanguageSelect } from '../../components/LanguageSelect'
import { useI18n } from '../../lib/i18n'

export function LanguagePanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <div className="panel">
      <label className="field">
        {/* The English word stays beside the Hindi one, for someone who landed in the wrong language. */}
        <span>{L('Language', 'भाषा (Language)')}</span>
        <LanguageSelect className="text-input" labelled />
      </label>
      <p className="hint">
        {L(
          'Changes the menus, the home page and tool names. Some tools still have English buttons.',
          'मेन्यू, होम पेज और उपकरणों के नाम बदल जाते हैं। कुछ उपकरणों के बटन अभी अंग्रेज़ी में हैं।',
        )}
      </p>
    </div>
  )
}
