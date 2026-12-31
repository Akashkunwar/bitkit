import { refusal, type FormFieldView, type RefusedValue } from '../../lib/pdfFormField'

export type Say = (en: string, hi: string) => string

export function reasonText({ why, longest }: Pick<RefusedValue, 'why' | 'longest'>, L: Say): string {
  if (why === 'long')
    return L(
      `Too long. It takes ${longest} letters at most.`,
      `बहुत लंबा। इसमें ज़्यादा से ज़्यादा ${longest} अक्षर आते हैं।`,
    )
  if (why === 'option') return L('Not one of the answers it offers.', 'यह इसके दिए गए विकल्पों में से नहीं है।')
  if (why === 'locked') return L('Closed to changes by its author.', 'बनाने वाले ने इसे बदलने से रोका है।')
  return L('The field itself is broken.', 'यह खाना ख़ुद ख़राब है।')
}

export function refusalText(field: FormFieldView, value: string, L: Say): string | null {
  const why = refusal(field, value)
  return why ? reasonText({ why, longest: field.longest }, L) : null
}
