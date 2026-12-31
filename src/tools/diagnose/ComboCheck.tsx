import { Check, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { KEY_COMBOS, viewCombo } from '../../lib/inputTest'
import type { Words } from './words'

/** Time for all the fingers to land before a key that is still up counts as missing. */
const SETTLE_MS = 1200

type Outcome = { missing: string[]; extra: string[] }

export function ComboCheck({
  held,
  labels,
  onPick,
  L,
}: {
  held: string[]
  labels: Map<string, string>
  onPick: () => void
  L: Words
}) {
  const [current, setCurrent] = useState(0)
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({})
  const answered = useRef(false)
  const combo = KEY_COMBOS[current]
  const view = useMemo(() => viewCombo(combo, held), [combo, held])
  const name = (code: string) => labels.get(code) ?? code
  const list = (codes: readonly string[]) => codes.map(name).join(' + ')

  useEffect(() => {
    if (view.state === 'waiting') return
    const settle = window.setTimeout(
      () => {
        answered.current = true
        setOutcomes((all) => {
          // Letting go one finger at a time looks like a missing key, so a pass stands.
          if (view.missing.length && all[current]?.missing.length === 0) return all
          return { ...all, [current]: { missing: view.missing, extra: view.extra } }
        })
      },
      view.state === 'pass' ? 0 : SETTLE_MS,
    )
    return () => window.clearTimeout(settle)
  }, [view, current])

  useEffect(() => {
    // The next set waits until every finger is up, or keys still held would count towards it.
    if (held.length || !answered.current) return
    answered.current = false
    setCurrent((now) => {
      const later = KEY_COMBOS.findIndex((_, index) => index > now && !outcomes[index])
      const any = KEY_COMBOS.findIndex((_, index) => !outcomes[index])
      return later >= 0 ? later : any >= 0 ? any : now
    })
  }, [held, outcomes])

  const pick = (index: number) => {
    answered.current = false
    setCurrent(index)
    setOutcomes(({ [index]: _old, ...rest }) => rest)
    onPick()
  }

  const outcome = outcomes[current]
  const failed = Object.entries(outcomes).filter(([, item]) => item.missing.length)
  const ghosts = [...new Set(Object.values(outcomes).flatMap((item) => item.extra))]
  const done = Object.keys(outcomes).length

  return (
    <div className="diag-combos">
      <h3 className="diag-sub">{L('Keys held together', 'एक साथ दबी चाबियाँ')}</h3>
      <p className="hint">
        {L(
          'Many keyboards drop a key when certain others are held. Hold each set below for a second, then let go.',
          'कुछ चाबियाँ साथ दबाने पर कई कीबोर्ड एक चाबी छोड़ देते हैं। नीचे का हर सेट एक सेकंड दबाकर रखें, फिर छोड़ें।',
        )}
      </p>
      <p className="diag-combo-now">
        <span>{L('Hold', 'दबाकर रखें')}</span>
        {combo.map((code) => (
          <span key={code} className="diag-key" data-held={held.includes(code) ? '' : undefined}>
            {name(code)}
          </span>
        ))}
      </p>
      <p className="diag-combo-say" role="status">
        {outcome?.missing.length
          ? L(
              outcome.missing.length === 1
                ? `${list(outcome.missing)} is not getting through. If you are pressing it, this keyboard cannot send these keys together.`
                : `${list(outcome.missing)} are not getting through. If you are pressing them, this keyboard cannot send these keys together.`,
              outcome.missing.length === 1
                ? `${list(outcome.missing)} नहीं पहुँच रही। अगर आप उसे दबा रहे हैं, तो यह कीबोर्ड ये चाबियाँ साथ नहीं भेज सकता।`
                : `${list(outcome.missing)} नहीं पहुँच रहीं। अगर आप उन्हें दबा रहे हैं, तो यह कीबोर्ड ये चाबियाँ साथ नहीं भेज सकता।`,
            )
          : outcome
            ? L('All of them came through.', 'सभी पहुँच गईं।')
            : done === KEY_COMBOS.length
              ? L('All sets are done.', 'सभी सेट हो गए।')
              : ''}
      </p>
      <div className="diag-combo-list" role="group" aria-label={L('Sets of keys', 'चाबियों के सेट')}>
        {KEY_COMBOS.map((codes, index) => {
          const result = outcomes[index]
          return (
            <button
              key={codes.join()}
              type="button"
              className="diag-combo"
              aria-current={index === current ? 'true' : undefined}
              data-result={result ? (result.missing.length ? 'missing' : 'pass') : undefined}
              // Keeps the keyboard listening, which a normal click would end.
              onPointerDown={(event) => event.preventDefault()}
              onClick={() => pick(index)}
            >
              {result ? (
                result.missing.length ? (
                  <X size={15} aria-hidden="true" />
                ) : (
                  <Check size={15} aria-hidden="true" />
                )
              ) : null}
              <span>
                {list(codes)}
                {result ? (
                  <span className="visually-hidden">
                    {result.missing.length
                      ? L(', a key was missing', ', एक चाबी नहीं पहुँची')
                      : L(', works', ', ठीक है')}
                  </span>
                ) : null}
              </span>
            </button>
          )
        })}
      </div>
      {failed.length ? (
        <p className="diag-warn">
          <strong>{L('Dropped keys:', 'छूटी चाबियाँ:')}</strong>{' '}
          {failed
            .map(([index, item]) => {
              const all = list(KEY_COMBOS[Number(index)])
              return L(`${list(item.missing)} in ${all}`, `${all} में ${list(item.missing)}`)
            })
            .join('; ')}
        </p>
      ) : null}
      {ghosts.length ? (
        <p className="diag-warn">
          <strong>{L('Keys you were not asked to press:', 'जो चाबियाँ माँगी नहीं गई थीं:')}</strong> {list(ghosts)}.{' '}
          {L(
            'If you did not touch them, the keyboard made them up.',
            'अगर आपने उन्हें नहीं छुआ, तो कीबोर्ड ने ख़ुद भेजीं।',
          )}
        </p>
      ) : null}
    </div>
  )
}
