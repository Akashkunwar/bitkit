import { Globe, MoreVertical, X } from 'lucide-react'
import { useI18n } from '../../lib/i18n'

export type SceneIcons = {
  /** For the tab of a light and a dark browser. */
  tab: string
  tabDark: string
  android: string
  apple: string
  /** Drawn at exactly 16 pixels, to be looked at enlarged. */
  tiny: string
}

/** The icon where people will meet it: small, among others, on light and dark. */
export function IconScenes({ icons, name, shortName }: { icons: SceneIcons; name: string; shortName: string }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const title = name.trim() || L('My app', 'मेरा ऐप')
  const short = shortName.trim() || title
  const address = `${
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .slice(0, 24) || 'example'
  }.com`

  const tabs = (dark: boolean) => (
    <figure>
      <div className="ico-tabs" data-dark={dark || undefined} aria-hidden="true">
        <span className="ico-tab" data-open="true">
          <img src={dark ? icons.tabDark : icons.tab} alt="" width={16} height={16} />
          <span dir="auto">{title}</span>
          <X size={12} />
        </span>
        <span className="ico-tab">
          <Globe size={15} />
          <span>{L('Another page', 'दूसरा पेज')}</span>
        </span>
      </div>
      <figcaption>
        {dark ? L('Browser tab, dark', 'ब्राउज़र टैब, गहरा') : L('Browser tab, light', 'ब्राउज़र टैब, हल्का')}
      </figcaption>
    </figure>
  )

  const home = (kind: 'android' | 'apple') => (
    <figure>
      <div className="ico-home" data-kind={kind} aria-hidden="true">
        {[0, 1, 2, 3, 4, 5, 6, 7].map((at) =>
          at === 1 ? (
            <span key={at}>
              <img src={icons[kind]} alt="" width={52} height={52} />
              <span dir="auto">{short}</span>
            </span>
          ) : (
            <span key={at}>
              <i />
              <b />
            </span>
          ),
        )}
      </div>
      <figcaption>
        {kind === 'android'
          ? L('Android home screen', 'Android होम स्क्रीन')
          : L('iPhone home screen', 'iPhone होम स्क्रीन')}
      </figcaption>
    </figure>
  )

  return (
    <div className="ico-scenes">
      {tabs(false)}
      {tabs(true)}
      {home('android')}
      {home('apple')}
      <figure>
        <div className="ico-result" aria-hidden="true">
          <span className="ico-result-site">
            <span className="ico-result-mark">
              <img src={icons.tab} alt="" width={18} height={18} />
            </span>
            <span>
              <strong dir="auto">{title}</strong>
              <small>https://{address}</small>
            </span>
            <MoreVertical size={14} />
          </span>
          <span className="ico-result-title" dir="auto">
            {title}
          </span>
          <span className="ico-result-line">
            {L('The words that describe your page show here.', 'आपके पेज के बारे में शब्द यहाँ दिखते हैं।')}
          </span>
        </div>
        <figcaption>{L('Search result', 'खोज का नतीजा')}</figcaption>
      </figure>
      <figure>
        <div className="ico-tiny checker" aria-hidden="true">
          <img src={icons.tiny} alt="" width={96} height={96} />
        </div>
        <figcaption>{L('16 px, enlarged', '16 px, बड़ा करके')}</figcaption>
      </figure>
    </div>
  )
}
