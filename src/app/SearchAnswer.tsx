import type { CSSProperties } from 'react'
import { Check, CloudOff, Copy } from 'lucide-react'
import type { CannotDo } from '../catalog/cannotDo'
import { useI18n } from '../lib/i18n'
import type { Answer } from '../lib/searchAnswer'
import { useCopied } from '../lib/useCopied'
import { answerForm } from './answerText'
import './searchAnswer.css'

/** The result of a search that was a sum, a conversion or a colour. */
export function AnswerCard({ answer }: { answer: Answer }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied(1600)
  return (
    <div className="search-answer" role="group" aria-label={L('Answer', 'जवाब')}>
      {answer.hex ? (
        <span className="search-answer-swatch" style={{ '--swatch': answer.hex } as CSSProperties} aria-hidden="true" />
      ) : null}
      <p className="search-answer-main">
        {answer.kind === 'colour' ? null : (
          <span>
            {answer.asked} {answer.rounded ? '≈' : '='}
          </span>
        )}
        <strong>{answer.shown}</strong>
        {answer.note ? <span>{answer.note[language]}</span> : null}
      </p>
      <button
        type="button"
        className="btn btn-primary"
        aria-label={L(`Copy ${answer.shown}`, `${answer.shown} कॉपी करें`)}
        onClick={() => void copy(answer.copy, 'main')}
      >
        {copied === 'main' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {copied === 'main' ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
      </button>
      {answer.also.length ? (
        <div className="search-answer-also">
          {answer.also.map((line) => {
            const text = answerForm(line, language)
            return (
              <button
                key={text}
                type="button"
                className="chip"
                aria-label={L(`Copy ${text}`, `${text} कॉपी करें`)}
                onClick={() => void copy(line.copy, text)}
              >
                {text}
                {copied === text ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              </button>
            )
          })}
        </div>
      ) : null}
      <p className="visually-hidden" role="status">
        {copied ? L('Copied', 'कॉपी हुआ') : ''}
      </p>
    </div>
  )
}

/** Why a popular request cannot be done here. The nearest tools follow it. */
export function CannotCard({ cannot }: { cannot: CannotDo }) {
  const { language } = useI18n()
  return (
    <div className="search-cannot">
      <CloudOff size={20} aria-hidden="true" />
      <div>
        <h3>{cannot.title[language]}</h3>
        <p>{cannot.why[language]}</p>
      </div>
    </div>
  )
}
