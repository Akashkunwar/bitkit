import type { FieldId, Problem, Units } from './useBody'

export type Words = (en: string, hi: string) => string

export const NAMES: Record<FieldId, { label: [string, string]; name: [string, string] }> = {
  height: { label: ['Height', 'ऊँचाई'], name: ['your height', 'अपनी ऊँचाई'] },
  weight: { label: ['Weight', 'वज़न'], name: ['your weight', 'अपना वज़न'] },
  neck: {
    label: ['Neck, just below the voice box', 'गर्दन, कंठ के ठीक नीचे'],
    name: ['your neck size', 'गर्दन का नाप'],
  },
  waist: { label: ['Waist, at the navel', 'कमर, नाभि पर'], name: ['your waist size', 'कमर का नाप'] },
  hip: { label: ['Hips, at the widest part', 'कूल्हे, सबसे चौड़ी जगह पर'], name: ['your hip size', 'कूल्हों का नाप'] },
  age: { label: ['Age', 'उम्र'], name: ['your age', 'अपनी उम्र'] },
  resting: {
    label: ['Resting heart rate', 'आराम के समय हृदय गति'],
    name: ['your resting heart rate', 'आराम के समय की हृदय गति'],
  },
  ml: { label: ['How much you drank', 'कितना पिया'], name: ['how much you drank', 'पिए गए पेय की मात्रा'] },
  abv: { label: ['Alcohol in the drink', 'पेय में अल्कोहल'], name: ['the alcohol percent', 'अल्कोहल का प्रतिशत'] },
  hours: { label: ['Hours since you started', 'शुरू किए कितने घंटे हुए'], name: ['the hours', 'घंटे'] },
  distance: { label: ['Distance', 'दूरी'], name: ['the distance', 'दूरी'] },
  runHours: { label: ['Hours', 'घंटे'], name: ['the hours', 'घंटे'] },
  runMinutes: { label: ['Minutes', 'मिनट'], name: ['the minutes', 'मिनट'] },
  runSeconds: { label: ['Seconds', 'सेकंड'], name: ['the seconds', 'सेकंड'] },
}

const TIME = new Set<FieldId>(['hours', 'runHours', 'runMinutes', 'runSeconds'])

export function unitFor(id: FieldId, units: Units, L: Words): string {
  const metric = units === 'metric'
  switch (id) {
    case 'height':
      return metric ? L('cm', 'सेमी') : L('feet', 'फ़ुट')
    case 'weight':
      return metric ? L('kg', 'किलो') : L('lb', 'पाउंड')
    case 'neck':
    case 'waist':
    case 'hip':
      return metric ? L('cm', 'सेमी') : L('inches', 'इंच')
    case 'distance':
      return metric ? L('km', 'किमी') : L('miles', 'मील')
    case 'age':
      return L('years', 'साल')
    case 'resting':
      return L('beats a minute', 'धड़कन प्रति मिनट')
    case 'ml':
      return 'ml'
    case 'abv':
      return '%'
    default:
      return ''
  }
}

export function problemText(id: FieldId, problem: Problem, units: Units, L: Words): string {
  const [en, hi] = NAMES[id].name
  if (problem.kind === 'blank') {
    if (TIME.has(id)) return L(`Enter ${en}. Type 0 if there are none.`, `${hi} भरें। न हों तो 0 लिखें।`)
    if (id === 'height' && units === 'imperial') {
      return L(
        'Enter your height in feet and inches. Type 0 for no inches.',
        'ऊँचाई फ़ुट और इंच में भरें। इंच न हों तो 0 लिखें।',
      )
    }
    return L(`Enter ${en}.`, `${hi} भरें।`)
  }
  if (problem.kind === 'text') return L(`Write ${en} as a number, such as 72.5.`, `${hi} अंकों में लिखें, जैसे 72.5।`)
  if (problem.kind === 'inches') {
    return L('Inches go from 0 to 11.9. Add the rest to the feet.', 'इंच 0 से 11.9 तक होते हैं। बाकी फ़ुट में जोड़ें।')
  }
  const unit = unitFor(id, units, L)
  return L(
    `Check ${en}. It should be between ${problem.min} and ${problem.max} ${unit}.`.replace(' .', '.'),
    `${hi} जाँचें। यह ${problem.min} से ${problem.max} ${unit} के बीच होना चाहिए।`.replace('  ', ' '),
  )
}
