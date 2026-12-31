import { useI18n } from '../../lib/i18n'
import { attempt } from '../../lib/moneyError'
import { retirementNeed } from '../../lib/retirement'
import type { Money } from '../finance/money'
import { NumberBox } from '../finance/NumberBox'
import { Panels, Problem, Stat, YearBars } from '../finance/parts'
import { ScheduleTable } from '../finance/ScheduleTable'
import { MOST_MONEY } from '../finance/settings'
import type { Settings, Update } from './settings'

/** What life after work will cost, and whether the plan of today covers it. */
export function NeedPanel({ s, update, money }: { s: Settings; update: Update; money: Money }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { show, words } = money
  const result = attempt(() => retirementNeed(s))
  const need = result.value

  const amount = (
    label: string,
    key: 'spending' | 'income' | 'savings' | 'investing',
    hint: string,
    slider?: { min?: number; max: number; step: number },
  ) => (
    <NumberBox
      label={label}
      prefix={money.symbol}
      locale={money.locale}
      value={s[key]}
      onChange={(value) => update({ [key]: value })}
      max={MOST_MONEY}
      hint={hint}
      slider={slider}
    />
  )
  const rate = (label: string, key: 'inflation' | 'returnBefore' | 'returnAfter' | 'step', hint?: string) => (
    <NumberBox
      label={label}
      suffix="%"
      value={s[key]}
      onChange={(value) => update({ [key]: value })}
      max={30}
      hint={hint}
    />
  )

  return (
    <Panels
      inputs={
        <>
          <NumberBox
            label={L('Your age now', 'अभी आपकी उम्र')}
            value={s.age}
            onChange={(age) => update({ age })}
            max={110}
            whole
            slider={{ min: 18, max: 75, step: 1 }}
          />
          <NumberBox
            label={L('Stop working at', 'काम छोड़ने की उम्र')}
            value={s.retireAt}
            onChange={(retireAt) => update({ retireAt })}
            max={110}
            whole
            slider={{ min: 40, max: 75, step: 1 }}
          />
          <NumberBox
            label={L('Money should last to age', 'पैसा किस उम्र तक चले')}
            value={s.until}
            onChange={(until) => update({ until })}
            max={120}
            whole
            slider={{ min: 65, max: 105, step: 1 }}
          />
          {amount(
            L('Monthly spending', 'महीने का ख़र्च'),
            'spending',
            L('What life after work would cost at today’s prices.', 'काम छोड़ने के बाद का ख़र्च, आज की कीमतों में।'),
            { min: 5_000, max: 300_000, step: 1_000 },
          )}
          {amount(
            L('You have saved', 'अब तक की बचत'),
            'savings',
            words(s.savings) || L('Only what is meant for this.', 'सिर्फ़ वह जो इसी काम के लिए है।'),
          )}
          {amount(
            L('You invest a month', 'हर महीने लगाते हैं'),
            'investing',
            L('PF, NPS and funds together.', 'PF, NPS और फ़ंड सब मिलाकर।'),
          )}
          <details className="finance-more">
            <summary>{L('Prices, returns and other income', 'महँगाई, रिटर्न और दूसरी आय')}</summary>
            {rate(L('Prices rise every year', 'हर साल महँगाई'), 'inflation')}
            {rate(
              L('Return until you stop working', 'काम छोड़ने तक रिटर्न'),
              'returnBefore',
              L('A year, after costs.', 'सालाना, ख़र्च घटाकर।'),
            )}
            {rate(
              L('Return after that', 'उसके बाद रिटर्न'),
              'returnAfter',
              L(
                'Usually lower, because the money is kept safer.',
                'आम तौर पर कम, क्योंकि पैसा ज़्यादा सुरक्षित रखा जाता है।',
              ),
            )}
            {rate(
              L('You invest more every year', 'हर साल निवेश में बढ़ोतरी'),
              'step',
              L('For example as your pay goes up.', 'जैसे वेतन बढ़ने पर।'),
            )}
            {amount(
              L('Other monthly income later', 'बाद में महीने की दूसरी आय'),
              'income',
              L(
                'A pension or rent, at today’s prices. It is taken to rise with prices.',
                'पेंशन या किराया, आज की कीमतों में। माना गया है कि यह महँगाई के साथ बढ़ेगी।',
              ),
            )}
          </details>
          <p className="hint">
            {L(
              'All rates are your own guess. Try a lower return and higher prices, to see a harder case.',
              'सभी दरें आपका अपना अनुमान हैं। कम रिटर्न और ज़्यादा महँगाई डालकर मुश्किल हालत भी देखें।',
            )}
          </p>
        </>
      }
      results={
        need ? (
          <>
            <div className="stat-grid">
              <Stat
                label={L(`You need at ${s.retireAt}`, `${s.retireAt} की उम्र में चाहिए`)}
                value={show(need.corpus)}
                sub={words(need.corpus)}
                tone="accent"
                peek
              />
              <Stat
                label={L(`Your plan reaches`, 'आपकी योजना से बनेंगे')}
                value={show(need.reached)}
                sub={words(need.reached)}
              />
              <Stat
                label={L('Monthly spending by then', 'तब महीने का ख़र्च')}
                value={show(need.spendingThen)}
                sub={L('With prices risen', 'महँगाई के साथ')}
              />
              {need.monthly !== null && !need.enough ? (
                <Stat
                  label={
                    s.step > 0
                      ? L('Invest a month, first year', 'पहले साल हर महीने लगाएँ')
                      : L('Invest a month', 'हर महीने लगाएँ')
                  }
                  value={show(need.monthly)}
                  sub={L(
                    `${show(Math.max(0, need.monthly - s.investing))} more than now`,
                    `अभी से ${show(Math.max(0, need.monthly - s.investing))} ज़्यादा`,
                  )}
                />
              ) : null}
              {need.enough ? null : (
                <Stat
                  label={
                    need.monthly === null
                      ? L('Missing today', 'आज कम हैं')
                      : L('Or add once, today', 'या आज एक बार जोड़ें')
                  }
                  value={show(need.once)}
                  sub={
                    need.monthly === null ? words(need.once) : L('With no monthly investing', 'हर महीने कुछ न लगाएँ तो')
                  }
                />
              )}
            </div>
            <p className="finance-warning" role="status">
              {need.enough
                ? L(
                    `On these numbers your plan lasts past ${s.until}, with ${show(need.rows.at(-1)!.left)} left.`,
                    `इन अंकों पर आपकी योजना ${s.until} के बाद भी चलती है, और ${show(need.rows.at(-1)!.left)} बचते हैं।`,
                  )
                : need.lastsTo > s.retireAt
                  ? L(
                      `On these numbers your money runs out at the age of ${need.lastsTo}.`,
                      `इन अंकों पर आपका पैसा ${need.lastsTo} की उम्र में ख़त्म हो जाता है।`,
                    )
                  : L(
                      'On these numbers your money does not last the first year without work.',
                      'इन अंकों पर आपका पैसा काम छोड़ने के बाद एक साल भी नहीं चलता।',
                    )}
            </p>
            <YearBars
              rows={need.rows.map((row, index) => ({ year: index + 1, base: 0, total: row.left }))}
              money={money}
              rest={L('Money at the end of each year', 'हर साल के अंत में पैसा')}
            />
            <ScheduleTable
              title={L('Your plan, year by year', 'आपकी योजना, साल-दर-साल')}
              fileName="retirement-plan"
              money={money}
              columns={[
                { label: L('Age', 'उम्र') },
                { label: L('Put in', 'लगाया'), money: true },
                { label: L('Taken out', 'निकाला'), money: true },
                { label: L('Left', 'बाकी'), money: true },
              ]}
              rows={need.rows.map((row) => [row.age, row.put, row.taken, row.left])}
            />
          </>
        ) : (
          <Problem problem={result.problem} />
        )
      }
    />
  )
}
