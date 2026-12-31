import { useEffect, useRef, type ReactNode } from 'react'
import { PeekArea, PeekBar } from '../../components/Peek'
import { Segmented } from '../../components/Segmented'
import { ToolLayout } from '../../components/ToolLayout'
import { ACTIVITIES, defaultBmiScale, type Activity, type BmiScale, type Goal } from '../../lib/health'
import { useI18n } from '../../lib/i18n'
import { useToolSettings, type SettingRules } from '../../lib/prefs'
import { useQueryMode } from '../../lib/useQueryMode'
import { DuePanel } from './DuePanel'
import { BodyField, SexField } from './fields'
import './health.css'
import { AlcoholResult, BmiResult, CalorieResult, FatResult, HeartResult, IdealResult, PaceResult } from './results'
import { isSavedBody, useBody, type FieldId, type SavedBody, type Units } from './useBody'
import { problemText } from './words'

const MODES = ['bmi', 'calories', 'fat', 'ideal', 'heart', 'pace', 'due', 'alcohol'] as const
type Mode = (typeof MODES)[number]

/** The boxes each calculator needs, in the order they are shown. */
const NEEDS: Record<Exclude<Mode, 'due'>, FieldId[]> = {
  bmi: ['height', 'weight', 'age'],
  calories: ['height', 'weight', 'age'],
  fat: ['height', 'neck', 'waist', 'hip'],
  ideal: ['height'],
  heart: ['age', 'resting'],
  pace: ['distance', 'runHours', 'runMinutes', 'runSeconds'],
  alcohol: ['weight', 'ml', 'abv', 'hours'],
}

const NEEDS_SEX = new Set<Mode>(['calories', 'fat', 'ideal', 'alcohol'])
const HAS_UNITS = new Set<Mode>(['bmi', 'calories', 'fat', 'ideal', 'pace', 'alcohol'])

const ACTIVITY_HI: Record<Activity, string> = {
  sedentary: 'बैठे-बैठे का काम, कसरत कम',
  light: 'हफ़्ते में 1–3 दिन कसरत',
  moderate: 'हफ़्ते में 3–5 दिन कसरत',
  active: 'हफ़्ते में 6–7 दिन कड़ी कसरत',
  athlete: 'मेहनत का काम या दिन में दो बार अभ्यास',
}

type Settings = {
  units: Units
  /** Null until the visitor picks one, so the region decides. */
  scale: BmiScale | null
  activity: Activity
  goal: Goal
  /** Body measurements are only kept when the visitor asks for it. */
  body: SavedBody | null
}

const DEFAULTS: Settings = { units: 'metric', scale: null, activity: 'light', goal: 'maintain', body: null }

const RULES: SettingRules<Settings> = {
  units: ['metric', 'imperial'],
  scale: ['who', 'asian', null],
  activity: ACTIVITIES.map((item) => item.value),
  goal: ['lose', 'maintain', 'gain'],
  body: isSavedBody,
}

export default function HealthTool() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [mode, setMode] = useQueryMode(MODES, 'bmi')
  const { settings, update, ready } = useToolSettings<Settings>('health', DEFAULTS, RULES)
  const { units, activity, goal } = settings
  const body = useBody(units)
  const scale = settings.scale ?? defaultBmiScale([language, ...(navigator.languages ?? [navigator.language])])
  const remember = settings.body !== null

  const loaded = useRef(false)
  useEffect(() => {
    if (!ready || loaded.current) return
    loaded.current = true
    if (settings.body) body.load(settings.body, settings.units)
    else if (settings.units === 'imperial') body.showIn('imperial')
  }, [ready, settings, body])

  const { texts, sex } = body
  const saved = settings.body
  useEffect(() => {
    if (!loaded.current || !saved || (saved.texts === texts && saved.sex === sex)) return
    update({ body: { texts, sex } })
  }, [saved, texts, sex, update])

  const setUnits = (next: Units) => {
    if (next === units) return
    body.showIn(next)
    update({ units: next })
  }

  const needs = mode === 'due' ? [] : NEEDS[mode].filter((id) => id !== 'hip' || sex === 'female')
  const readings = needs.map((id) => ({ id, ...body.read(id) }))
  const wrong = readings.find((reading) => reading.problem)
  const value = (id: FieldId) => readings.find((reading) => reading.id === id)?.value ?? 0

  const result = (): ReactNode => {
    if (wrong?.problem) {
      return (
        <p className="status-bad" role="alert">
          {problemText(wrong.id, wrong.problem, units, L)}
        </p>
      )
    }
    const cm = value('height')
    const kg = value('weight')
    const age = value('age')
    switch (mode) {
      case 'bmi':
        return <BmiResult {...{ cm, kg, age, units, scale, L }} onScale={(next) => update({ scale: next })} />
      case 'calories':
        return <CalorieResult {...{ cm, kg, age, sex, activity, goal, L }} onGoal={(next) => update({ goal: next })} />
      case 'fat':
        return <FatResult {...{ sex, cm, L }} neck={value('neck')} waist={value('waist')} hip={value('hip')} />
      case 'ideal':
        return <IdealResult {...{ sex, cm, units, scale, L }} />
      case 'heart':
        return <HeartResult {...{ age, L }} resting={value('resting')} />
      case 'pace':
        return (
          <PaceResult
            {...{ units, L }}
            distance={value('distance')}
            seconds={value('runHours') * 3600 + value('runMinutes') * 60 + value('runSeconds')}
          />
        )
      case 'alcohol':
        return <AlcoholResult {...{ sex, kg, L }} ml={value('ml')} abv={value('abv')} hours={value('hours')} />
      default:
        return null
    }
  }

  const TITLES: Record<Mode, string> = {
    bmi: 'BMI',
    calories: L('Calories', 'कैलोरी'),
    fat: L('Body fat', 'बॉडी फ़ैट'),
    ideal: L('Ideal weight', 'सही वज़न'),
    heart: L('Heart rate', 'हृदय गति'),
    pace: L('Running pace', 'दौड़ की गति'),
    due: L('Due date', 'डिलीवरी तारीख़'),
    alcohol: L('Alcohol', 'अल्कोहल'),
  }

  return (
    <ToolLayout
      title="Health calculators"
      lede="BMI, calories, body fat, ideal weight, heart rate, running pace, due date and blood alcohol. For planning, not medical advice."
    >
      <div className="health-tool">
        <Segmented
          block
          hideLabel
          label={L('Calculator', 'कैलकुलेटर')}
          value={mode}
          options={MODES.map((id) => ({ value: id, label: TITLES[id] }))}
          onChange={setMode}
        />

        {mode === 'due' ? (
          <DuePanel L={L} language={language} />
        ) : (
          <PeekArea className="split daily-split" silent>
            <section className="panel">
              <PeekBar />
              {HAS_UNITS.has(mode) ? (
                <Segmented
                  label={L('Units', 'इकाइयाँ')}
                  value={units}
                  options={
                    mode === 'pace'
                      ? [
                          { value: 'metric' as Units, label: L('Kilometres', 'किलोमीटर') },
                          { value: 'imperial' as Units, label: L('Miles', 'मील') },
                        ]
                      : [
                          { value: 'metric' as Units, label: L('cm and kg', 'सेमी और किलो') },
                          { value: 'imperial' as Units, label: L('ft and lb', 'फ़ुट और पाउंड') },
                        ]
                  }
                  onChange={setUnits}
                />
              ) : null}

              {NEEDS_SEX.has(mode) ? <SexField body={body} L={L} /> : null}

              <div className="health-fields" data-mode={mode}>
                {needs.map((id) => (
                  <BodyField key={id} id={id} body={body} units={units} L={L} />
                ))}
              </div>

              {mode === 'calories' ? (
                <label className="field">
                  <span>{L('Activity', 'गतिविधि')}</span>
                  <select
                    className="text-input"
                    value={activity}
                    onChange={(event) => update({ activity: event.target.value as Activity })}
                  >
                    {ACTIVITIES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {L(`${item.label}: ${item.note.toLowerCase()}`, ACTIVITY_HI[item.value])}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              {mode === 'alcohol' ? (
                <p className="hint">
                  {L(
                    'Add up everything you drank. One US fluid ounce is about 30 ml. Beer is near 5%, wine 12% and spirits 40%.',
                    'जो कुछ पिया उसका जोड़ लिखें। बीयर में करीब 5%, वाइन में 12% और तेज़ शराब में 40% अल्कोहल होता है।',
                  )}
                </p>
              ) : null}

              {mode === 'pace' ? null : (
                <label className="health-check">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(event) => update({ body: event.target.checked ? { texts, sex } : null })}
                  />
                  <span>
                    {L(
                      'Remember my details in this browser. Leave this off on a shared device.',
                      'मेरी जानकारी इस ब्राउज़र में याद रखें। साझा डिवाइस पर इसे बंद रखें।',
                    )}
                  </span>
                </label>
              )}
            </section>

            <aside className="panel health-result" aria-live="polite" data-result>
              <span className="field-label">{TITLES[mode]}</span>
              {result()}
            </aside>
          </PeekArea>
        )}

        <p className="hint">
          {L(
            'These are estimates for planning. Talk to a doctor or dietitian before you act on them.',
            'ये योजना बनाने के लिए अनुमान हैं। इन पर चलने से पहले डॉक्टर या आहार विशेषज्ञ से बात करें।',
          )}
        </p>
      </div>
    </ToolLayout>
  )
}
