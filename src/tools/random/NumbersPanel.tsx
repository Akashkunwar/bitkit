import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { showNumber } from '../../lib/numberStyle'
import { drawNumbers, MOST_NUMBERS, type DrawProblem } from '../../lib/randomize'

type Props = {
  /** As they were typed, so that an empty box stays empty. */
  min: string
  max: string
  howMany: string
  unique: boolean
  onMin: (text: string) => void
  onMax: (text: string) => void
  onHowMany: (text: string) => void
  onUnique: (on: boolean) => void
  result: number[] | DrawProblem | null
  onResult: (result: number[] | DrawProblem) => void
}

const read = (text: string) => (text.trim() ? Number(text) : Number.NaN)

export function NumbersPanel({
  min,
  max,
  howMany,
  unique,
  onMin,
  onMax,
  onHowMany,
  onUnique,
  result,
  onResult,
}: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const numbers = Array.isArray(result) ? result : []

  const words = (problem: DrawProblem): string => {
    if (problem.kind === 'range') {
      const most = showNumber(Number.MAX_SAFE_INTEGER)
      return L(
        `From and To have to be whole numbers, up to ${most}.`,
        `“से” और “तक” में पूरी संख्या लिखें, ज़्यादा से ज़्यादा ${most}।`,
      )
    }
    if (problem.kind === 'count')
      return L(
        `Draw from 1 to ${showNumber(MOST_NUMBERS)} numbers at a time.`,
        `एक बार में 1 से ${showNumber(MOST_NUMBERS)} तक संख्याएँ निकालें।`,
      )
    const size = showNumber(problem.size)
    return L(
      `This range has only ${size} different ${problem.size === 1 ? 'number' : 'numbers'}. Draw fewer, or allow repeats.`,
      `इस सीमा में सिर्फ़ ${size} अलग संख्याएँ हैं। कम निकालें, या दोहराने दें।`,
    )
  }

  const box = (label: string, value: string, change: (text: string) => void, limits = {}) => (
    <label className="field">
      <span>{label}</span>
      <input
        className="text-input"
        type="number"
        step={1}
        value={value}
        onChange={(event) => change(event.target.value)}
        {...limits}
      />
    </label>
  )

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        onResult(drawNumbers(read(min), read(max), read(howMany), unique))
      }}
    >
      <div className="random-fields">
        {box(L('From', 'से'), min, onMin)}
        {box(L('To', 'तक'), max, onMax)}
        {box(L('How many', 'कितनी'), howMany, onHowMany, { min: 1, max: MOST_NUMBERS, inputMode: 'numeric' })}
      </div>
      <div className="random-actions">
        <label className="random-check">
          <input type="checkbox" checked={unique} onChange={(event) => onUnique(event.target.checked)} />
          {L('No repeats', 'दोहराव नहीं')}
        </label>
        <button type="submit" className="btn btn-primary">
          {L('Draw', 'निकालें')}
        </button>
      </div>
      <ErrorText>{result && !Array.isArray(result) ? words(result) : null}</ErrorText>
      <div className="dice-row random-numbers" role="status">
        {numbers.map((n, i) => (
          <span key={i} className="die" data-wide="true">
            {n}
          </span>
        ))}
      </div>
    </form>
  )
}
