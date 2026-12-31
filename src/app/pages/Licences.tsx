import { useMemo, useState } from 'react'
import { FileText, Scale } from 'lucide-react'
import { SOURCE_URL } from '../../content/site'
import extra from '../../content/licences-extra.json'
import packages from '../../content/licences.json'
import { useI18n } from '../../lib/i18n'
import { RichText } from './RichText'
import { SitePage } from './SitePage'

type Part = { name: string; licence: string; url: string }
type Package = Part & { version: string; inside?: Part[] }

const PACKAGES: Package[] = packages

/** Terms that ask for more than a notice, so people can find that work first. */
const SHARE_ALIKE = /\b(?:LGPL|MPL)-/

function Name({ name, url }: { name: string; url: string }) {
  if (!url) return <b>{name}</b>
  return (
    <a href={url} target="_blank" rel="noreferrer noopener">
      {name}
    </a>
  )
}

export function Licences() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [query, setQuery] = useState('')

  const parts = PACKAGES.flatMap((item) => (item.inside ?? []).map((part) => ({ ...part, host: item.name })))
  const replaceable = [...PACKAGES, ...parts].filter((item) => SHARE_ALIKE.test(item.licence))
  const shown = useMemo(() => {
    const words = query.trim().toLowerCase()
    const holds = (part: Part) => `${part.name} ${part.licence}`.toLowerCase().includes(words)
    return PACKAGES.filter((item) => holds(item) || item.inside?.some(holds))
  }, [query])

  return (
    <SitePage
      icon={Scale}
      badge={L('Licences', 'लाइसेंस')}
      title={L('The work BitKit is built on', 'जिस काम पर BitKit बना है')}
      lede={L(
        'BitKit exists because other people gave their work away. This page names that work and the terms it comes under.',
        'BitKit इसलिए बन पाया क्योंकि दूसरों ने अपना काम सबके लिए खुला रखा। इस पेज पर उस काम के नाम और उसकी शर्तें हैं।',
      )}
    >
      <section className="site-prose">
        <h2>{L('BitKit itself', 'खुद BitKit')}</h2>
        <p>
          <RichText
            text={L(
              `BitKit’s own code is under the [MIT licence](${SOURCE_URL}/blob/main/LICENSE). You may use it, change it and share it, as long as you keep the notice. The code is [on GitHub](${SOURCE_URL}).`,
              `BitKit का अपना कोड [MIT लाइसेंस](${SOURCE_URL}/blob/main/LICENSE) के तहत है। नोटिस बनाए रखें, तो आप इसे इस्तेमाल कर सकते हैं, बदल सकते हैं और बाँट सकते हैं। कोड [GitHub पर](${SOURCE_URL}) है।`,
            )}
          />
        </p>
        <p className="site-links">
          <a className="btn" href="/licences.txt" target="_blank" rel="noopener">
            <FileText size={16} aria-hidden="true" />
            {L('Every licence text in full', 'हर लाइसेंस का पूरा टेक्स्ट')}
          </a>
        </p>
      </section>

      <section className="site-prose">
        <h2>{L('Models, data and adapted code', 'मॉडल, डेटा और बदला हुआ कोड')}</h2>
        <ul className="licence-list">
          {extra.map((item) => (
            <li key={item.name}>
              <Name name={item.name} url={item.url} />
              <span>{item.licence}</span>
              <small>{item.use[language]}</small>
            </li>
          ))}
        </ul>
      </section>

      <section className="site-prose">
        <h2>{L('Parts you may replace', 'हिस्से जिन्हें आप बदल सकते हैं')}</h2>
        <p>
          <RichText
            text={L(
              `The LGPL and MPL let you change that part and use your own version of it. Each name leads to its source. BitKit loads each as a separate file or library, so you can [build BitKit](${SOURCE_URL}#develop) with your own copy.`,
              `LGPL और MPL के तहत आप उस हिस्से को बदलकर अपना रूप इस्तेमाल कर सकते हैं। हर नाम उसके सोर्स तक ले जाता है। BitKit इन्हें अलग फ़ाइल या लाइब्रेरी की तरह लोड करता है, इसलिए आप अपनी कॉपी के साथ [BitKit बना सकते हैं](${SOURCE_URL}#develop)।`,
            )}
          />
        </p>
        <ul className="licence-list">
          {replaceable.map((item) => (
            <li key={`${item.name} ${'host' in item ? item.host : ''}`}>
              <Name name={item.name} url={item.url} />
              <span>{item.licence}</span>
              {'host' in item ? <small>{L(`Inside ${item.host}`, `${item.host} के अंदर`)}</small> : null}
            </li>
          ))}
        </ul>
      </section>

      <section className="site-prose">
        <h2>{L(`All ${PACKAGES.length} packages`, `सभी ${PACKAGES.length} पैकेज`)}</h2>
        <label className="field">
          <span>{L('Find a package or a licence', 'पैकेज या लाइसेंस खोजें')}</span>
          <input
            className="text-input"
            type="search"
            value={query}
            placeholder={L('For example: pdf or Apache', 'जैसे: pdf या Apache')}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <p className="hint" role="status">
          {query.trim()
            ? shown.length
              ? L(`${shown.length} found`, `${shown.length} मिले`)
              : L('No package has that name or licence.', 'इस नाम या लाइसेंस का कोई पैकेज नहीं मिला।')
            : ''}
        </p>
        {shown.length ? (
          <ul className="licence-list">
            {shown.map((item) => (
              <li key={item.name}>
                <Name name={item.name} url={item.url} />
                <span>
                  {item.version} · {item.licence}
                </span>
                {item.inside ? (
                  <small>
                    {L('Holds ', 'इसमें है: ')}
                    {item.inside.map((part) => `${part.name} (${part.licence})`).join(', ')}
                  </small>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </SitePage>
  )
}
