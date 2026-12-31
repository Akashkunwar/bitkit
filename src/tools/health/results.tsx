import type { ReactNode } from 'react'
import { Peek } from '../../components/Peek'
import { Segmented } from '../../components/Segmented'
import {
  bacPercent,
  BodyError,
  DEVINE_FROM_CM,
  devineWeight,
  formatPace,
  heartZones,
  KM_PER_MILE,
  maxHeartRate,
  navyBodyFat,
  runningPace,
  type BodyProblem,
  type ZoneName,
} from '../../lib/body'
import {
  ASIAN_BANDS,
  bandFor,
  bmi,
  BMI_BANDS,
  bmiGroup,
  bmiText,
  bmr,
  calorieTarget,
  GOALS,
  healthyRangeIn,
  LB_PER_KG,
  macrosFor,
  tdee,
  waterLitres,
  type Activity,
  type BmiScale,
  type Goal,
  type Sex,
} from '../../lib/health'
import type { Words } from './words'
import type { Units } from './useBody'
import { showNumber } from '../../lib/numberStyle'

const BAND_HI: Record<string, string> = {
  Underweight: 'कम वज़न',
  Healthy: 'सामान्य',
  Overweight: 'ज़्यादा वज़न',
  Obese: 'मोटापा',
}

const kcal = (value: number) => showNumber(Math.round(value))

function Stat({ label, children, tone }: { label: string; children: ReactNode; tone?: 'accent' }) {
  return (
    <div className="stat" data-tone={tone}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{children}</span>
    </div>
  )
}

/** Runs a formula and turns its refusal into words. */
function attempt<T>(run: () => T): { value: T; problem: null } | { value: null; problem: BodyProblem } {
  try {
    return { value: run(), problem: null }
  } catch (err) {
    if (err instanceof BodyError) return { value: null, problem: err.problem }
    throw err
  }
}

export type BmiProps = {
  kg: number
  cm: number
  age: number
  units: Units
  scale: BmiScale
  onScale: (scale: BmiScale) => void
  L: Words
}

export function BmiResult({ kg, cm, age, units, scale, onScale, L }: BmiProps) {
  const group = bmiGroup(age)
  if (group === 'baby') {
    return (
      <p>
        {L(
          'BMI is not used under the age of 2. A doctor or nurse checks a baby’s growth on a weight and length chart.',
          '2 साल से कम उम्र में BMI नहीं देखा जाता। बच्चे की बढ़त डॉक्टर या नर्स वज़न और लंबाई के चार्ट से जाँचते हैं।',
        )}
      </p>
    )
  }

  const value = bmi(kg, cm)
  if (group === 'child') {
    return (
      <>
        <div className="big-answer">
          <strong>{value.toFixed(1)}</strong>
        </div>
        <Peek label="BMI">{value.toFixed(1)}</Peek>
        <p className="health-caution">
          {L(
            'There is no label here on purpose. From 2 to 19, the same BMI can be healthy at one age and not at another, so it has to be read on a growth chart for the child’s age and sex. A doctor or school nurse can do that with this number.',
            'यहाँ जान-बूझकर कोई लेबल नहीं है। 2 से 19 साल में वही BMI एक उम्र में ठीक और दूसरी में ठीक नहीं हो सकता, इसलिए इसे बच्चे की उम्र और लिंग के ग्रोथ चार्ट पर देखा जाता है। यह अंक डॉक्टर को दिखाएँ।',
          )}
        </p>
      </>
    )
  }

  const bands = scale === 'asian' ? ASIAN_BANDS : BMI_BANDS
  const band = bandFor(value, bands)
  const shown = bmiText(value, bands)
  const unit = units === 'metric' ? 'kg' : 'lb'
  const range = healthyRangeIn(cm, bands, unit)
  const name = (label: string) => L(label, BAND_HI[label] ?? label)
  const scaleName =
    scale === 'asian'
      ? L('WHO Asian scale', 'WHO एशियाई पैमाना')
      : L('WHO international scale', 'WHO अंतरराष्ट्रीय पैमाना')
  return (
    <>
      <div className="big-answer">
        <strong>{shown}</strong> <span>{name(band.label)}</span>
      </div>
      <Peek label="BMI">
        {shown}, {name(band.label)}
      </Peek>
      <p className="health-scale-name">{scaleName}</p>
      <div className="bmi-scale" role="img" aria-label={`BMI ${shown}, ${name(band.label)}, ${scaleName}`}>
        {bands.map((item) => (
          <span key={item.label} className="bmi-band" data-tone={item.tone} data-current={item.label === band.label}>
            {name(item.label)}
            <small>
              {item.to === Infinity
                ? `${item.from}+`
                : item.from === 0
                  ? `< ${item.to}`
                  : `${item.from}–${(item.to - 0.1).toFixed(1)}`}
            </small>
          </span>
        ))}
      </div>
      <p className="health-range">
        {L('Healthy weight for your height:', 'आपकी ऊँचाई के लिए सही वज़न:')}{' '}
        <strong>
          {range.min}–{range.max} {unit === 'kg' ? L('kg', 'किलो') : L('lb', 'पाउंड')}
        </strong>
      </p>
      <Segmented
        block
        label={L('BMI scale', 'BMI पैमाना')}
        value={scale}
        options={[
          { value: 'who' as BmiScale, label: L('International', 'अंतरराष्ट्रीय') },
          { value: 'asian' as BmiScale, label: L('Asian', 'एशियाई') },
        ]}
        onChange={onScale}
      />
      <p className="hint">
        {L(
          'The Asian scale calls 23 and over overweight, because health problems start at a lower BMI for many people of South, Southeast and East Asian descent.',
          'एशियाई पैमाने पर 23 से ज़्यादा वज़न माना जाता है, क्योंकि दक्षिण, दक्षिण-पूर्व और पूर्वी एशियाई मूल के कई लोगों में सेहत की दिक्कतें कम BMI पर शुरू होती हैं।',
        )}
      </p>
      <p className="hint">
        {L(
          'BMI cannot tell muscle from fat, so it reads badly for athletes, older people and in pregnancy.',
          'BMI मांसपेशी और चर्बी में फ़र्क नहीं कर सकता, इसलिए खिलाड़ियों, बुज़ुर्गों और गर्भावस्था में यह ठीक नहीं बताता।',
        )}
      </p>
    </>
  )
}

const GOAL_HI: Record<Goal, string> = { lose: 'वज़न घटाना', maintain: 'वज़न बनाए रखना', gain: 'मांसपेशी बढ़ाना' }

export type CalorieProps = {
  kg: number
  cm: number
  age: number
  sex: Sex
  activity: Activity
  goal: Goal
  onGoal: (goal: Goal) => void
  L: Words
}

export function CalorieResult({ kg, cm, age, sex, activity, goal, onGoal, L }: CalorieProps) {
  if (age < 18) {
    return (
      <p className="health-caution">
        {L(
          'These sums were worked out from adults, so no calorie numbers are shown under 18. Children and teenagers need energy to grow. If weight is a worry, a doctor or dietitian can make a safe plan.',
          'ये हिसाब बड़ों के लिए बने हैं, इसलिए 18 से कम उम्र में कैलोरी नहीं दिखाई जाती। बच्चों को बढ़ने के लिए ऊर्जा चाहिए। वज़न की चिंता हो तो डॉक्टर या आहार विशेषज्ञ से सुरक्षित योजना बनवाएँ।',
        )}
      </p>
    )
  }
  const resting = bmr(kg, cm, age, sex)
  if (resting <= 0) {
    return (
      <p className="status-bad" role="alert">
        {L(
          'Those numbers do not go together. Check height, weight and age.',
          'ये अंक आपस में मेल नहीं खाते। ऊँचाई, वज़न और उम्र जाँचें।',
        )}
      </p>
    )
  }
  const daily = tdee(resting, activity)
  const plan = calorieTarget(daily, goal, sex)
  const macros = macrosFor(daily, kg, goal, sex)
  const thin = age >= 20 && bmi(kg, cm) < 18.5
  const floor = kcal(plan.floor)
  let caution = ''
  if (plan.state === 'raised') {
    caution = L(
      `This goal works out at ${kcal(plan.wanted)} kcal, which is too low to follow on your own, so we stopped at ${kcal(plan.target)}. See a doctor or dietitian before eating less than about ${floor} kcal a day.`,
      `इस लक्ष्य का हिसाब ${kcal(plan.wanted)} kcal आता है, जो अपने आप अपनाने के लिए बहुत कम है, इसलिए हमने ${kcal(plan.target)} kcal रखा है। दिन में करीब ${floor} kcal से कम खाने से पहले डॉक्टर या आहार विशेषज्ञ से मिलें।`,
    )
  } else if (plan.state === 'low') {
    caution = L(
      `Your body uses about ${kcal(daily)} kcal a day. That is already under the ${floor} kcal most ${sex === 'female' ? 'women' : 'men'} need to eat well, so nothing has been cut. See a doctor before eating less.`,
      `आपका शरीर दिन में करीब ${kcal(daily)} kcal खर्च करता है। यह पहले से ही ${floor} kcal से कम है, जितना ज़्यादातर ${sex === 'female' ? 'महिलाओं' : 'पुरुषों'} को पूरे पोषण के लिए चाहिए, इसलिए कुछ घटाया नहीं गया। इससे कम खाने से पहले डॉक्टर से मिलें।`,
    )
  }
  return (
    <>
      <div className="stat-grid health-stats">
        <Stat label={L('At rest', 'आराम में')}>{kcal(resting)} kcal</Stat>
        <Stat label={L('To stay the same weight', 'वज़न बनाए रखने के लिए')}>{kcal(daily)} kcal</Stat>
        <Stat label={L('Water', 'पानी')}>
          {waterLitres(kg).toFixed(1)} {L('litres', 'लीटर')}
        </Stat>
      </div>

      <div className="health-goal">
        <span className="field-label" id="health-goal">
          {L('Goal', 'लक्ष्य')}
        </span>
        <div className="health-goals" role="group" aria-labelledby="health-goal">
          {GOALS.map((item) => (
            <button
              key={item.value}
              type="button"
              className={goal === item.value ? 'chip chip-on' : 'chip'}
              aria-pressed={goal === item.value}
              onClick={() => onGoal(item.value)}
            >
              {L(item.label, GOAL_HI[item.value])}
            </button>
          ))}
        </div>
      </div>

      <div className="big-answer">
        <strong>{kcal(plan.target)}</strong> <span>{L('kcal a day', 'kcal रोज़')}</span>
      </div>
      <Peek label={L(GOALS.find((item) => item.value === goal)?.label ?? '', GOAL_HI[goal])}>
        {kcal(plan.target)} {L('kcal a day', 'kcal रोज़')}
      </Peek>
      {caution ? <p className="health-caution">{caution}</p> : null}
      {goal === 'lose' && thin ? (
        <p className="health-caution">
          {L(
            'Your BMI is already below the healthy range, so losing weight could harm you. Please talk to a doctor first.',
            'आपका BMI पहले से ही सही सीमा से नीचे है, इसलिए वज़न घटाना नुकसान कर सकता है। पहले डॉक्टर से बात करें।',
          )}
        </p>
      ) : null}
      <div className="macro-bar" aria-hidden="true">
        <span className="macro-p" style={{ flex: macros.protein * 4 }} />
        <span className="macro-c" style={{ flex: macros.carbs * 4 }} />
        <span className="macro-f" style={{ flex: macros.fat * 9 }} />
      </div>
      <div className="pill-row">
        <span className="pill">
          <i className="macro-key macro-p" aria-hidden="true" />
          {L('Protein', 'प्रोटीन')} <strong>{macros.protein} g</strong>
        </span>
        <span className="pill">
          <i className="macro-key macro-c" aria-hidden="true" />
          {L('Carbs', 'कार्ब')} <strong>{macros.carbs} g</strong>
        </span>
        <span className="pill">
          <i className="macro-key macro-f" aria-hidden="true" />
          {L('Fat', 'फ़ैट')} <strong>{macros.fat} g</strong>
        </span>
      </div>
      <p className="hint">
        {L(
          'Uses the Mifflin–St Jeor formula and your activity level. Losing weight is planned at 20% below, building muscle at 12% above. Not for pregnancy or breastfeeding.',
          'मिफ़लिन–सेंट ज्योर फ़ॉर्मूले और आपकी गतिविधि से। वज़न घटाने के लिए 20% कम और मांसपेशी बढ़ाने के लिए 12% ज़्यादा। गर्भावस्था या स्तनपान के लिए नहीं।',
        )}
      </p>
    </>
  )
}

const PROBLEMS: Record<BodyProblem, [string, string]> = {
  waist: [
    'The waist has to be bigger than the neck. Check both.',
    'कमर का नाप गर्दन से बड़ा होना चाहिए। दोनों जाँचें।',
  ],
  hips: [
    'Waist and hips together have to be bigger than the neck. Check all three.',
    'कमर और कूल्हे मिलाकर गर्दन से बड़े होने चाहिए। तीनों जाँचें।',
  ],
  measurements: [
    'These sizes do not give a usable body fat number. Check them against the height.',
    'इन नापों से बॉडी फ़ैट नहीं निकल सकता। इन्हें ऊँचाई के साथ फिर जाँचें।',
  ],
  resting: [
    'The resting heart rate has to be lower than the highest rate for this age. Check both.',
    'आराम की हृदय गति इस उम्र की सबसे ऊँची गति से कम होनी चाहिए। दोनों जाँचें।',
  ],
  height: [
    'This formula does not work for heights under 140 cm (4 ft 7 in).',
    'यह फ़ॉर्मूला 140 सेमी (4 फ़ुट 7 इंच) से कम ऊँचाई पर काम नहीं करता।',
  ],
}

function Refusal({ problem, L }: { problem: BodyProblem; L: Words }) {
  return (
    <p className="status-bad" role="alert">
      {L(...PROBLEMS[problem])}
    </p>
  )
}

export function FatResult(props: { sex: Sex; cm: number; neck: number; waist: number; hip: number; L: Words }) {
  const { sex, cm, neck, waist, hip, L } = props
  const { value, problem } = attempt(() => navyBodyFat(sex, cm, neck, waist, hip))
  if (problem) return <Refusal problem={problem} L={L} />
  return (
    <>
      <div className="big-answer">
        <strong>{value.toFixed(1)}%</strong> <span>{L('body fat', 'बॉडी फ़ैट')}</span>
      </div>
      <Peek label={L('Body fat', 'बॉडी फ़ैट')}>{value.toFixed(1)}%</Peek>
      <p className="hint">
        {L(
          'Uses the US Navy tape method for adults. It can be out by 3 or 4 points either way. Keep the tape level, and do not pull it tight.',
          'यह बड़ों के लिए अमेरिकी नौसेना का फ़ीते वाला तरीका है। इसमें 3-4 अंक का फ़र्क आ सकता है। फ़ीता सीधा रखें और कसकर न खींचें।',
        )}
      </p>
    </>
  )
}

export function IdealResult({
  sex,
  cm,
  units,
  scale,
  L,
}: {
  sex: Sex
  cm: number
  units: Units
  scale: BmiScale
  L: Words
}) {
  const { value, problem } = attempt(() => devineWeight(sex, cm))
  const unit = units === 'metric' ? 'kg' : 'lb'
  const unitName = unit === 'kg' ? L('kg', 'किलो') : L('lb', 'पाउंड')
  const range = healthyRangeIn(cm, scale === 'asian' ? ASIAN_BANDS : BMI_BANDS, unit)
  return (
    <>
      {problem ? (
        <Refusal problem={problem} L={L} />
      ) : (
        <div className="big-answer">
          <strong>
            {(unit === 'lb' ? value * LB_PER_KG : value).toFixed(1)} {unitName}
          </strong>{' '}
          <span>{L('Devine formula', 'डेवाइन फ़ॉर्मूला')}</span>
        </div>
      )}
      <Peek label={L('Healthy weight', 'सही वज़न')}>
        {range.min}–{range.max} {unitName}
      </Peek>
      <p className="health-range">
        {L('Healthy weight range by BMI:', 'BMI के हिसाब से सही वज़न:')}{' '}
        <strong>
          {range.min}–{range.max} {unitName}
        </strong>{' '}
        ({scale === 'asian' ? L('Asian scale', 'एशियाई पैमाना') : L('international scale', 'अंतरराष्ट्रीय पैमाना')})
      </p>
      <p className="hint">
        {L(
          'Doctors use the Devine formula to work out medicine doses for adults. It is not a goal you have to reach, and any weight in the BMI range is fine.',
          'डॉक्टर डेवाइन फ़ॉर्मूले से बड़ों की दवा की मात्रा निकालते हैं। यह कोई लक्ष्य नहीं है, BMI की सीमा में कोई भी वज़न ठीक है।',
        )}
        {!problem && cm < DEVINE_FROM_CM
          ? ` ${L('It was made for people over 152 cm (5 ft), so it is less sure here.', 'यह 152 सेमी (5 फ़ुट) से लंबे लोगों के लिए बना था, इसलिए यहाँ कम भरोसेमंद है।')}`
          : ''}
      </p>
    </>
  )
}

const ZONES: Record<ZoneName, [string, string]> = {
  recovery: ['Easy, for warming up', 'आसान, शुरुआत के लिए'],
  aerobic: ['Steady, you can talk', 'स्थिर, बात कर सकते हैं'],
  tempo: ['Moderate', 'मध्यम'],
  threshold: ['Hard', 'कठिन'],
  peak: ['All out', 'पूरा ज़ोर'],
}

export function HeartResult({ age, resting, L }: { age: number; resting: number; L: Words }) {
  const { value, problem } = attempt(() => heartZones(age, resting))
  if (problem) return <Refusal problem={problem} L={L} />
  return (
    <>
      <div className="big-answer">
        <strong>{Math.round(maxHeartRate(age))}</strong>{' '}
        <span>{L('beats a minute at most', 'धड़कन प्रति मिनट, सबसे ज़्यादा')}</span>
      </div>
      <Peek label={L('Beats a minute at most', 'धड़कन प्रति मिनट, सबसे ज़्यादा')}>{Math.round(maxHeartRate(age))}</Peek>
      <dl className="health-rows">
        {value.map((zone, index) => (
          <div key={zone.name}>
            <dt>
              {L('Zone', 'ज़ोन')} {index + 1}: {L(...ZONES[zone.name])}
            </dt>
            <dd>
              {zone.low}–{zone.high}
            </dd>
          </div>
        ))}
      </dl>
      <p className="hint">
        {L(
          'The highest rate is taken as 220 minus age, which can be 10 or more beats out. Stop and get help if you feel chest pain or faint.',
          'सबसे ऊँची गति 220 में से उम्र घटाकर ली गई है, इसमें 10 या ज़्यादा धड़कन का फ़र्क हो सकता है। सीने में दर्द या चक्कर हो तो रुकें और मदद लें।',
        )}
      </p>
    </>
  )
}

export function PaceResult({
  distance,
  seconds,
  units,
  L,
}: {
  distance: number
  seconds: number
  units: Units
  L: Words
}) {
  if (seconds <= 0) {
    return (
      <p className="status-bad" role="alert">
        {L('Enter how long the run took.', 'दौड़ में लगा समय भरें।')}
      </p>
    )
  }
  const metric = units === 'metric'
  const pace = runningPace(metric ? distance : distance * KM_PER_MILE, seconds)
  const perKm = `${formatPace(pace.perKm)} / ${L('km', 'किमी')}`
  const perMile = `${formatPace(pace.perMile)} / ${L('mile', 'मील')}`
  const kmh = `${pace.kmh.toFixed(2)} ${L('km/h', 'किमी/घंटा')}`
  const mph = `${pace.mph.toFixed(2)} ${L('mph', 'मील/घंटा')}`
  return (
    <>
      <div className="big-answer">
        <strong>{metric ? perKm : perMile}</strong>
      </div>
      <Peek label={L('Pace', 'गति')}>{metric ? perKm : perMile}</Peek>
      <dl className="health-rows">
        <div>
          <dt>{L('Speed', 'गति')}</dt>
          <dd>{metric ? kmh : mph}</dd>
        </div>
        <div>
          <dt>{metric ? L('Pace for a mile', 'एक मील की गति') : L('Pace for a kilometre', 'एक किमी की गति')}</dt>
          <dd>{metric ? perMile : perKm}</dd>
        </div>
      </dl>
    </>
  )
}

export function AlcoholResult(props: { sex: Sex; kg: number; ml: number; abv: number; hours: number; L: Words }) {
  const { sex, kg, ml, abv, hours, L } = props
  const value = bacPercent(sex, kg, ml, abv, hours)
  return (
    <>
      <div className="big-answer">
        <strong>{value.toFixed(3)}%</strong> <span>{L('estimated BAC', 'अनुमानित BAC')}</span>
      </div>
      <Peek label={L('Estimated BAC. Do not drive', 'अनुमानित BAC। गाड़ी न चलाएँ')}>{value.toFixed(3)}%</Peek>
      <p className="health-caution">
        {L(
          'Never use this to decide whether to drive. Your real level can be higher. If you have been drinking, do not drive, even if this shows 0.',
          'गाड़ी चलाने का फ़ैसला इससे कभी न करें। असली स्तर ज़्यादा हो सकता है। पी है तो गाड़ी न चलाएँ, चाहे यहाँ 0 दिखे।',
        )}
      </p>
      <p className="hint">
        {L(
          'A Widmark estimate. It knows nothing about food, medicines or how fast your body works. If someone cannot be woken after drinking, call for medical help.',
          'यह विडमार्क अनुमान है। इसे खाने, दवाओं या शरीर की रफ़्तार का पता नहीं। पीने के बाद कोई न जागे तो तुरंत डॉक्टरी मदद बुलाएँ।',
        )}
      </p>
    </>
  )
}
