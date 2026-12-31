import type { ReactNode } from 'react'
import { SendTo } from '../../components/SendTo'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { useCopied } from '../../lib/useCopied'

type Props = {
  text: string
  /** What it was made from, to say whether anything changed. */
  source: string
  fileName: string
  label?: string
  /** Puts the result back into the box above, to do something else with it. */
  onUse?: (text: string) => void
  children?: ReactNode
}

export function Result({ text, source, fileName, label, onUse, children }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { copied, copy } = useCopied()
  const same = text === source
  return (
    <>
      <label className="field">
        <span>{label ?? L('Result', 'नतीजा')}</span>
        <textarea className="code-area ext-output" rows={8} readOnly value={text} />
      </label>
      {children}
      <p className="hint" role="status">
        {!source ? null : same ? L('Nothing needed changing.', 'कुछ बदलने की ज़रूरत नहीं थी।') : null}
      </p>
      <div className="row">
        <button type="button" className="btn btn-primary" disabled={!text} onClick={() => void copy(text)}>
          {copied ? L('Copied', 'कॉपी हुआ') : L('Copy', 'कॉपी करें')}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!text}
          onClick={() => void downloadNamed(new Blob([text], { type: 'text/plain' }), fileName)}
        >
          {L('Download', 'डाउनलोड करें')}
        </button>
        {onUse ? (
          <button type="button" className="btn" disabled={same} onClick={() => onUse(text)}>
            {L('Use as the text', 'इसे ऊपर रखें')}
          </button>
        ) : null}
      </div>
      <SendTo from="extract" text={text} share={!same} />
    </>
  )
}
