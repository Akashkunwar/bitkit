import { BriefcaseBusiness } from 'lucide-react'
import { StatusText } from '../../components/StatusText'
import { setCategoryHidden, showAllCategories, useHiddenCategories } from '../../lib/hiddenCategories'
import { useI18n } from '../../lib/i18n'
import { CATEGORIES, categoryTools } from '../../registry'

/** Which categories are shown on Home, in the menu and in search. */
export function CategoriesPanel() {
  const { language, t } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const hidden = useHiddenCategories()
  const others = CATEGORIES.filter((category) => category !== 'Games')
  const all = hidden.size === CATEGORIES.length

  return (
    <section className="panel" id="categories" aria-labelledby="categories-title">
      <h2 id="categories-title">{L('What BitKit shows', 'BitKit में क्या दिखे')}</h2>
      <label className="settings-check">
        <input
          type="checkbox"
          checked={hidden.has('Games')}
          onChange={(event) => setCategoryHidden('Games', event.target.checked)}
        />
        <span>
          <strong className="settings-work">
            <BriefcaseBusiness size={16} aria-hidden="true" />
            {L('Work mode', 'काम का मोड')}
          </strong>
          <span className="hint">
            {L(
              'Hides all games from Home, the menu and search. Good for school or the office.',
              'सारे गेम होम, मेन्यू और खोज से छिपाता है। स्कूल या दफ़्तर के लिए अच्छा।',
            )}
          </span>
        </span>
      </label>
      <fieldset className="settings-choice">
        <legend>{L('Categories to show', 'कौन सी श्रेणियाँ दिखें')}</legend>
        <div className="settings-categories">
          {others.map((category) => (
            <label key={category} className="settings-check">
              <input
                type="checkbox"
                checked={!hidden.has(category)}
                onChange={(event) => setCategoryHidden(category, !event.target.checked)}
              />
              <span>
                {t(`category.${category}`)} <span className="muted">({categoryTools(category).length})</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="hint">
        {L(
          'A hidden tool still opens from its link, its shortcut or a pin.',
          'छिपा हुआ उपकरण अपने लिंक, शॉर्टकट या पिन से फिर भी खुलता है।',
        )}
      </p>
      <StatusText>
        {all
          ? L('Every category is hidden, so Home is almost empty.', 'सभी श्रेणियाँ छिपी हैं, इसलिए होम लगभग खाली है।')
          : hidden.size
            ? L(
                `${hidden.size} ${hidden.size === 1 ? 'category is' : 'categories are'} hidden.`,
                `${hidden.size} श्रेणियाँ छिपी हैं।`,
              )
            : null}
      </StatusText>
      {hidden.size ? (
        <div className="row">
          <button type="button" className="btn" onClick={showAllCategories}>
            {L('Show everything', 'सब कुछ दिखाएँ')}
          </button>
        </div>
      ) : null}
    </section>
  )
}
