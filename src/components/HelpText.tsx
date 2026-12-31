import { RichText } from '../app/pages/RichText'
import type { Language } from '../lib/i18n'
import type { PageHelp } from '../lib/pageHelp'
import './helpText.css'

function Lines({ lines }: { lines: string[] }) {
  return (
    <ul>
      {lines.map((line) => (
        <li key={line}>
          <RichText text={line} />
        </li>
      ))}
    </ul>
  )
}

/** What a tool is for, how to use it, and answers to common questions. Used by the app and by the static pages. */
export function HelpText({ title, help, language }: { title: string; help: PageHelp; language: Language }) {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <div className="help-text">
      <section>
        <h2>{L(`About ${title}`, `${title}: परिचय`)}</h2>
        <p>
          <RichText text={help.about} />
        </p>
      </section>
      <section>
        <h2>
          {help.game
            ? L(`How to play ${title}`, `${title}: कैसे खेलें`)
            : L(`How to use ${title}`, `${title}: कैसे इस्तेमाल करें`)}
        </h2>
        <ol>
          {help.steps.map((step) => (
            <li key={step}>
              <RichText text={step} />
            </li>
          ))}
        </ol>
      </section>
      {help.formula ? (
        <>
          <section>
            <h2>{L('The formula', 'सूत्र')}</h2>
            {help.formula.sum.map((line) => (
              <p key={line} className="help-formula">
                {line}
              </p>
            ))}
            {help.formula.letters ? <Lines lines={help.formula.letters} /> : null}
          </section>
          <section>
            <h2>{L('Worked example', 'हल किया उदाहरण')}</h2>
            <Lines lines={help.formula.example} />
          </section>
        </>
      ) : null}
      {help.rules ? (
        <section>
          <h2>{L('Rules', 'नियम')}</h2>
          <Lines lines={help.rules} />
        </section>
      ) : null}
      {help.tips ? (
        <section>
          <h2>{L('Tips', 'सुझाव')}</h2>
          <Lines lines={help.tips} />
          {help.example ? (
            <p className="help-example">
              <strong>{L('Example:', 'उदाहरण:')}</strong> {help.example}
            </p>
          ) : null}
        </section>
      ) : null}
      <section>
        <h2>{L('Good to know', 'जानने लायक बातें')}</h2>
        <Lines lines={help.facts} />
      </section>
      {help.questions?.length ? (
        <section className="help-questions">
          <h2>{L('Questions', 'सवाल-जवाब')}</h2>
          {help.questions.map(({ q, a }) => (
            <div key={q}>
              <h3>{q}</h3>
              <p>
                <RichText text={a} />
              </p>
            </div>
          ))}
        </section>
      ) : null}
    </div>
  )
}
