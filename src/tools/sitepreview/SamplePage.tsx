import type { CSSProperties, ReactNode } from 'react'
import { Check, Search } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { PLACES, quietText, wordsOn, type Place, type SiteColours } from '../../lib/siteColours'

type Props = {
  colours: SiteColours
  heading: string
  body: string
  /** Marked with their number on the page. */
  weak: Place[]
  dark: boolean
}

const BARS = [38, 56, 47, 72, 64, 90]

/** A small made-up home page. It is a picture: nothing on it can be pressed. */
export function SamplePage({ colours, heading, body, weak, dark }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const style = {
    '--s-back': colours.background,
    '--s-card': colours.surface,
    '--s-text': colours.text,
    '--s-quiet': quietText(colours),
    '--s-main': colours.primary,
    '--s-on-main': wordsOn(colours.primary),
    '--s-accent': colours.accent,
    '--s-heading': heading,
    '--s-body': body,
  } as CSSProperties
  const mark = (place: Place): ReactNode =>
    weak.includes(place) ? <b className="site-mark">{PLACES.indexOf(place) + 1}</b> : null

  return (
    <div
      className="site-page"
      style={style}
      role="img"
      aria-label={
        dark
          ? L('Sample website in the dark colours', 'गहरे रंगों में नमूना वेबसाइट')
          : L('Sample website in the light colours', 'हल्के रंगों में नमूना वेबसाइट')
      }
    >
      <div className="site-head">
        <span className="site-logo">
          <i />
          {L('Green Leaf', 'हरी पत्ती')}
        </span>
        <span className="site-nav">
          <span>{L('Plants', 'पौधे')}</span>
          <span>{L('Care', 'देखभाल')}</span>
          <span className="site-link">
            {L('Visit us', 'यहाँ आएँ')}
            {mark('links')}
          </span>
        </span>
      </div>
      <div className="site-hero">
        <strong className="site-title">
          {L('Plants that are easy to keep', 'आसानी से पलने वाले पौधे')}
          {mark('words')}
        </strong>
        <span className="site-lede">
          {L(
            'Choose one by the light in your room. We send it with a pot, soil and a short note on water.',
            'अपने कमरे की रोशनी के हिसाब से चुनें। हम गमला, मिट्टी और पानी की छोटी पर्ची साथ भेजते हैं।',
          )}
        </span>
        <span className="site-buttons">
          <span className="site-button" data-main="true">
            {L('Shop plants', 'पौधे देखें')}
            {mark('button')}
          </span>
          <span className="site-button">{L('Read the guide', 'गाइड पढ़ें')}</span>
        </span>
      </div>
      <div className="site-cards">
        <div className="site-card">
          <strong>
            {L('Snake plant', 'स्नेक प्लांट')}
            {mark('cardWords')}
          </strong>
          <span className="site-quiet">
            {L('Low light, water every two weeks', 'कम रोशनी, दो हफ़्ते में पानी')}
            {mark('quiet')}
          </span>
          <span className="site-row">
            <span>₹450</span>
            <span className="site-tag">{L('New', 'नया')}</span>
          </span>
        </div>
        <div className="site-card">
          <strong>{L('Sales this week', 'इस हफ़्ते की बिक्री')}</strong>
          <span className="site-chart">
            {BARS.map((height, at) => (
              <i key={at} data-second={at % 2 === 1 || undefined} style={{ height: `${height}%` }} />
            ))}
            {mark('chart')}
          </span>
          <span className="site-key">
            <i /> {L('Shop', 'दुकान')} <i data-second="true" /> {L('Online', 'ऑनलाइन')}
          </span>
        </div>
        <div className="site-card">
          <strong>{L('Find a plant', 'पौधा खोजें')}</strong>
          <span className="site-field">
            <Search size={14} /> {L('Name or room', 'नाम या कमरा')}
          </span>
          <span className="site-row">
            <span className="site-check">
              <Check size={12} />
            </span>
            <span>{L('Safe for pets', 'पालतू जानवरों के लिए सुरक्षित')}</span>
          </span>
        </div>
      </div>
    </div>
  )
}
