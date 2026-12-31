import { ColourInput } from '../../components/ColourInput'
import { ErrorText } from '../../components/ErrorText'
import { NumberSlider } from '../../components/NumberSlider'
import { Segmented } from '../../components/Segmented'
import { CHECKED, FORM_PRESETS, PRESET_GROUPS, type FormPreset } from '../../lib/image/formPresets'
import { toPixels } from '../../lib/image/size'
import { useI18n } from '../../lib/i18n'
import { typedNumber } from '../../lib/typedNumber'
import { problemsIn, STRENGTHS, strengthOf, type Setup, type SetupProblem } from './settings'

type Props = {
  setup: Setup
  change: (next: Partial<Setup>) => void
  preset: string
  onPreset: (id: string) => void
  /** Whether any picture will be saved as PNG, and any as JPEG or WebP. */
  makes: { png: boolean; lossy: boolean; jpeg: boolean; webp: boolean }
}

/** The date in the visitor's own way of writing it. */
const dayOf = (iso: string, language: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString(language === 'hi' ? 'hi-IN' : 'en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })

const PLAIN_PADS = ['#ffffff', '#000000', 'transparent']

export function SettingsPanel({ setup, change, preset, onPreset, makes }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const problems = problemsIn(setup)
  const wrong = (name: SetupProblem) => problems.includes(name)
  const chosen = FORM_PRESETS.find((item) => item.id === preset)
  const { unit, sizing, fit, pad } = setup
  const dpi = typedNumber(setup.dpi) || 300
  const paper = unit !== 'px'
  const sides = [setup.width, setup.height].map((text) =>
    typedNumber(text) > 0 ? toPixels(typedNumber(text), unit, dpi) : null,
  )
  const padKind = PLAIN_PADS.includes(pad) ? pad : 'own'

  const words: Record<SetupProblem, string> = {
    width: L(
      'The width has to be a number that gives 1 to 16,000 pixels.',
      'चौड़ाई ऐसी संख्या हो जिससे 1 से 16,000 पिक्सेल बनें।',
    ),
    height: L(
      'The height has to be a number that gives 1 to 16,000 pixels.',
      'ऊँचाई ऐसी संख्या हो जिससे 1 से 16,000 पिक्सेल बनें।',
    ),
    percent: L('Type a percentage from 1 to 400.', '1 से 400 के बीच प्रतिशत लिखें।'),
    dpi: L('Type a DPI from 10 to 2400.', '10 से 2400 के बीच DPI लिखें।'),
    most: L('Type a size such as 50 KB or 2 MB.', 'आकार ऐसे लिखें: 50 KB या 2 MB।'),
    least: L('Type a size such as 20 KB.', 'आकार ऐसे लिखें: 20 KB।'),
    order: L('The smallest size is above the largest one.', 'सबसे छोटा आकार सबसे बड़े से ज़्यादा है।'),
    nosize: L('Type a width, a height or both.', 'चौड़ाई, ऊँचाई या दोनों लिखें।'),
  }
  const problem = (...names: SetupProblem[]) =>
    names.filter(wrong).map((name) => (
      <ErrorText key={name} report={false}>
        {words[name]}
      </ErrorText>
    ))

  const field = (
    name: 'width' | 'height' | 'dpi' | 'percent' | 'most' | 'least',
    label: string,
    placeholder: string,
  ) => (
    <label className="field">
      <span>{label}</span>
      <input
        value={setup[name]}
        inputMode={name === 'most' || name === 'least' ? 'text' : 'decimal'}
        autoComplete="off"
        placeholder={placeholder}
        aria-invalid={wrong(name) || undefined}
        onChange={(event) => change({ [name]: event.target.value })}
      />
    </label>
  )

  return (
    <>
      <Segmented
        label={L('What do you need?', 'आपको क्या चाहिए?')}
        value={setup.aim}
        block
        options={[
          { value: 'quality', label: L('A smaller file', 'छोटी फ़ाइल') },
          { value: 'limit', label: L('A size limit', 'तय सीमा') },
        ]}
        onChange={(aim) =>
          change({ aim, ...(aim === 'limit' && setup.format === 'same' ? { format: 'image/jpeg' } : {}) })
        }
      />

      {setup.aim === 'quality' ? (
        <>
          <Segmented
            label={L('Quality', 'क्वालिटी')}
            value={strengthOf(setup)}
            block
            options={[
              { value: 'small', label: L('Small', 'सबसे छोटी') },
              { value: 'balanced', label: L('Balanced', 'संतुलित') },
              { value: 'best', label: L('Best', 'सबसे अच्छी') },
            ]}
            onChange={(strength) => change(STRENGTHS[strength])}
          />
          {makes.lossy ? (
            <NumberSlider
              label={
                makes.png
                  ? L('Quality of JPEG and WebP', 'JPEG और WebP की क्वालिटी')
                  : L('Exact quality', 'सटीक क्वालिटी')
              }
              value={setup.quality}
              min={10}
              max={100}
              onChange={(quality) => change({ quality })}
            />
          ) : null}
          {makes.png && setup.colours ? (
            <NumberSlider
              label={L('Colours in a PNG', 'PNG में रंग')}
              value={setup.colours}
              min={2}
              max={256}
              onChange={(colours) => change({ colours })}
            />
          ) : null}
          {makes.png ? (
            <p className="hint">
              {setup.colours
                ? L(
                    'Fewer colours make a PNG much smaller. Screenshots and logos hardly change. Pick Best to keep every colour.',
                    'कम रंगों से PNG बहुत छोटी हो जाती है। स्क्रीनशॉट और लोगो में फ़र्क़ मुश्किल से दिखता है। हर रंग रखने के लिए “सबसे अच्छी” चुनें।',
                  )
                : L(
                    'Every pixel of a PNG stays exactly the same. It is only packed more tightly.',
                    'PNG का हर पिक्सेल वैसा ही रहता है। बस उसे ज़्यादा कसकर पैक किया जाता है।',
                  )}
            </p>
          ) : null}
        </>
      ) : (
        <>
          <label className="field">
            <span>{L('Ready sizes', 'तैयार आकार')}</span>
            <select value={preset} onChange={(event) => onPreset(event.target.value)}>
              <option value="custom">{L('My own', 'अपना आकार')}</option>
              {(Object.keys(PRESET_GROUPS) as FormPreset['group'][]).map((group) => (
                <optgroup key={group} label={PRESET_GROUPS[group][language]}>
                  {FORM_PRESETS.filter((item) => item.group === group).map((item) => (
                    <option key={item.id} value={item.id}>
                      {/* A closed list shows the choice alone, so an exam's name goes with it. */}
                      {item.source ? `${PRESET_GROUPS[group][language]}: ${item[language]}` : item[language]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {chosen?.source ? (
            <p className="hint">
              {chosen.note ? `${chosen.note[language]} ` : ''}
              {L(
                `From the official notice, read on ${dayOf(CHECKED, language)}. Sizes change, so check the current notice for your exam or form.`,
                `आधिकारिक सूचना से, ${dayOf(CHECKED, language)} को देखा गया। आकार बदलते रहते हैं, इसलिए अपनी परीक्षा या फ़ॉर्म की ताज़ा सूचना ज़रूर देखें।`,
              )}{' '}
              <a href={chosen.source} target="_blank" rel="noreferrer">
                {L('Open the notice', 'सूचना खोलें')}
              </a>
            </p>
          ) : null}
          <div className="cmp-dims">
            {field('most', L('Largest file', 'सबसे बड़ी फ़ाइल'), '50 KB')}
            {field('least', L('Smallest file', 'सबसे छोटी फ़ाइल'), L('No limit', 'कोई सीमा नहीं'))}
          </div>
          {problem('most', 'least', 'order')}
        </>
      )}

      <Segmented
        label={L('Width and height', 'चौड़ाई और ऊँचाई')}
        value={sizing}
        block
        options={[
          { value: 'same', label: L('Keep', 'वही रखें') },
          { value: 'exact', label: L('Set a size', 'आकार तय करें') },
          { value: 'percent', label: L('Percent', 'प्रतिशत') },
        ]}
        onChange={(next) => change({ sizing: next })}
      />
      {sizing === 'percent' ? (
        <>
          {field('percent', L('Percent of the original', 'मूल का कितना प्रतिशत'), '50')}
          {problem('percent')}
        </>
      ) : null}
      {sizing === 'exact' ? (
        <>
          <div className="cmp-dims">
            {field('width', L('Width', 'चौड़ाई'), L('Any', 'कोई भी'))}
            {field('height', L('Height', 'ऊँचाई'), L('Any', 'कोई भी'))}
            <label className="field">
              <span>{L('Unit', 'इकाई')}</span>
              <select
                value={unit}
                onChange={(event) => {
                  const next = event.target.value as Setup['unit']
                  change({ unit: next, dpi: next !== 'px' && !setup.dpi.trim() ? '300' : setup.dpi })
                }}
              >
                <option value="px">{L('pixels', 'पिक्सेल')}</option>
                <option value="cm">cm</option>
                <option value="mm">mm</option>
                <option value="in">{L('inches', 'इंच')}</option>
              </select>
            </label>
            {field('dpi', 'DPI', paper ? '300' : L('Not set', 'तय नहीं'))}
          </div>
          {problem('width', 'height', 'dpi', 'nosize')}
          {paper && !problems.length ? (
            <p className="hint">
              {L('That is ', 'यानी ')}
              {sides[0] && sides[1]
                ? `${sides[0]} × ${sides[1]} `
                : sides[0]
                  ? L(`${sides[0]} wide, in `, `चौड़ाई ${sides[0]} `)
                  : L(`${sides[1]} high, in `, `ऊँचाई ${sides[1]} `)}
              {L('pixels.', 'पिक्सेल।')}
            </p>
          ) : null}
          {setup.dpi.trim() && makes.webp ? (
            <p className="hint">
              {L(
                'A WebP file has no place for the DPI. Pick JPEG or PNG to save it.',
                'WebP फ़ाइल में DPI की जगह नहीं होती। उसे सेव करने के लिए JPEG या PNG चुनें।',
              )}
            </p>
          ) : null}
          <Segmented
            label={L('If the shape differs', 'अगर अनुपात अलग हो')}
            value={fit}
            block
            className="cmp-fit"
            options={[
              { value: 'contain', label: L('Fit inside', 'अंदर समाएँ') },
              { value: 'cover', label: L('Fill and crop', 'भरें और काटें') },
              { value: 'pad', label: L('Add borders', 'किनारा जोड़ें') },
              { value: 'stretch', label: L('Stretch', 'खींचें') },
            ]}
            onChange={(next) => change({ fit: next })}
          />
          {fit === 'pad' ? (
            <>
              <Segmented
                label={L('Border colour', 'किनारे का रंग')}
                value={padKind}
                block
                className="cmp-fit"
                options={[
                  { value: '#ffffff', label: L('White', 'सफ़ेद') },
                  { value: '#000000', label: L('Black', 'काला') },
                  { value: 'own', label: L('My colour', 'अपना रंग') },
                  { value: 'transparent', label: L('See-through', 'पारदर्शी') },
                ]}
                onChange={(next) => change({ pad: next === 'own' ? '#d9e8f5' : next })}
              />
              {padKind === 'own' ? (
                <ColourInput
                  label={L('Colour', 'रंग')}
                  value={pad}
                  fallback="#ffffff"
                  onChange={(next) => change({ pad: next })}
                />
              ) : null}
              {pad === 'transparent' && makes.jpeg ? (
                <p className="hint">
                  {L(
                    'JPEG cannot be see-through, so the border turns white. Pick PNG or WebP.',
                    'JPEG पारदर्शी नहीं हो सकती, इसलिए किनारा सफ़ेद होगा। PNG या WebP चुनें।',
                  )}
                </p>
              ) : null}
            </>
          ) : null}
        </>
      ) : null}

      <Segmented
        label={L('Save as', 'किस फ़ॉर्मैट में')}
        value={setup.format}
        block
        className="cmp-four"
        options={[
          { value: 'same', label: L('Same', 'वही') },
          { value: 'image/jpeg', label: 'JPEG' },
          { value: 'image/webp', label: 'WebP' },
          { value: 'image/png', label: 'PNG' },
        ]}
        onChange={(format) => change({ format })}
      />
    </>
  )
}
