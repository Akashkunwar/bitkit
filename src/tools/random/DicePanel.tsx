import { useI18n } from '../../lib/i18n'
import { flipCoins, rollDice, SIDES } from '../../lib/randomize'
import { CountField } from '../timers/fields'

type Props = {
  sides: number
  onSides: (sides: number) => void
  count: number
  onCount: (count: number) => void
  dice: number[]
  onDice: (dice: number[]) => void
  coins: string[]
  onCoins: (coins: string[]) => void
}

export function DicePanel({ sides, onSides, count, onCount, dice, onDice, coins, onCoins }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  return (
    <>
      <div className="random-pair">
        <label className="field">
          <span>{L('Sides', 'फलक')}</span>
          <select className="text-input" value={sides} onChange={(event) => onSides(Number(event.target.value))}>
            {SIDES.map((value) => (
              <option key={value} value={value}>
                d{value}
              </option>
            ))}
          </select>
        </label>
        <CountField label={L('How many', 'कितने')} value={count} low={1} high={20} onChange={onCount} />
      </div>
      <div className="random-actions">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            onDice(rollDice(sides, count))
            onCoins([])
          }}
        >
          {L('Roll', 'पासा फेंकें')}
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            onCoins(flipCoins(count))
            onDice([])
          }}
        >
          {L(`Flip ${count} ${count === 1 ? 'coin' : 'coins'}`, `${count} ${count === 1 ? 'सिक्का' : 'सिक्के'} उछालें`)}
        </button>
      </div>
      <div role="status">
        {dice.length ? (
          <>
            <div className="dice-row">
              {dice.map((value, i) => (
                <span key={i} className="die">
                  {value}
                </span>
              ))}
            </div>
            <div className="pill-row">
              <span className="pill">
                {L('Total', 'कुल')} {dice.reduce((a, b) => a + b, 0)}
              </span>
              <span className="pill">
                {L('Highest', 'सबसे बड़ा')} {Math.max(...dice)}
              </span>
              <span className="pill">
                {L('Lowest', 'सबसे छोटा')} {Math.min(...dice)}
              </span>
            </div>
          </>
        ) : null}
        {coins.length ? (
          <div className="dice-row">
            {coins.map((face, i) => (
              <span key={i} className="die" data-wide="true">
                {face === 'Heads' ? L('Heads', 'चित') : L('Tails', 'पट')}
              </span>
            ))}
          </div>
        ) : null}
      </div>
    </>
  )
}
