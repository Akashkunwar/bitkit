import { Lightbulb, Map as MapIcon, ThumbsUp } from 'lucide-react'
import { ROADMAP, ROADMAP_UPDATED } from '../../content/roadmap'
import { IDEAS_URL, OWNER_FACTS, isWebAddress, newIssueUrl } from '../../content/site'
import { useI18n } from '../../lib/i18n'
import { RichText } from './RichText'
import { SitePage } from './SitePage'

export function Roadmap() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const votes = isWebAddress(OWNER_FACTS.votingUrl) ? OWNER_FACTS.votingUrl : IDEAS_URL
  return (
    <SitePage
      icon={MapIcon}
      badge={L('Roadmap', 'आगे की योजना')}
      title={L('What we want to do next', 'हम आगे क्या करना चाहते हैं')}
      lede={
        <RichText
          text={L(
            'These are plans, not promises, and the order can change. What is already done is on [What’s new](/whats-new).',
            'ये योजनाएँ हैं, वादे नहीं, और क्रम बदल सकता है। जो हो चुका है वह [नया क्या है](/whats-new) पर है।',
          )}
        />
      }
      updated={ROADMAP_UPDATED}
    >
      <section className="site-prose site-note" aria-labelledby="roadmap-vote">
        <h2 id="roadmap-vote">{L('Have your say', 'अपनी राय दें')}</h2>
        <p>
          {L(
            'Ideas are collected in public on GitHub. Give a thumbs up to the ones you want, and the most wanted rise to the top. Anyone can look. To vote or write you need a free GitHub account.',
            'विचार GitHub पर सबके सामने जमा होते हैं। जो चाहिए उस पर थम्स-अप दें, सबसे ज़्यादा चाहे गए विचार ऊपर आते हैं। देख कोई भी सकता है। वोट देने या लिखने के लिए GitHub का मुफ़्त अकाउंट चाहिए।',
          )}
        </p>
        <p className="site-links">
          <a className="btn btn-primary" href={votes} target="_blank" rel="noreferrer noopener">
            <ThumbsUp size={16} aria-hidden="true" />
            {L('See ideas and vote', 'विचार देखें और वोट दें')}
          </a>
          <a className="btn" href={newIssueUrl('Idea: ')} target="_blank" rel="noreferrer noopener">
            <Lightbulb size={16} aria-hidden="true" />
            {L('Suggest an idea', 'विचार सुझाएँ')}
          </a>
        </p>
      </section>
      {ROADMAP.map((group) => (
        <section key={group.id} className="site-prose" aria-labelledby={group.id}>
          <h2 id={group.id}>{group.title[language]}</h2>
          <p>{group.intro[language]}</p>
          <ul className="idea-list">
            {group.ideas.map((idea) => (
              <li key={idea.title.en}>
                <h3>{idea.title[language]}</h3>
                <p>
                  <RichText text={idea.text[language]} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </SitePage>
  )
}
