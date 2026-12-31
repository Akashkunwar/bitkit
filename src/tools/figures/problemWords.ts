import type { GradeProblem } from '../../lib/figures'
import type { Language } from '../../lib/i18n'

/** Why there is no average yet, and what to fill in. */
export function problemWords(
  problem: GradeProblem,
  rows: 'courses' | 'semesters',
  top: number,
  language: Language,
): string {
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  if (problem === 'empty')
    return rows === 'courses'
      ? L('Type the credits of at least one course.', 'कम से कम एक कोर्स के क्रेडिट लिखें।')
      : L('Type the SGPA of at least one semester.', 'कम से कम एक सेमेस्टर का SGPA लिखें।')
  if (problem === 'points')
    return rows === 'courses'
      ? L(`Grade points go from 0 to ${top}, such as 8.5.`, `ग्रेड पॉइंट 0 से ${top} तक होते हैं, जैसे 8.5।`)
      : L(
          `Every semester needs an SGPA from 0 to ${top}, such as 8.24.`,
          `हर सेमेस्टर का SGPA 0 से ${top} के बीच लिखें, जैसे 8.24।`,
        )
  if (problem === 'some-credits')
    return L(
      'Type the credits of every semester, or leave them all empty.',
      'हर सेमेस्टर के क्रेडिट लिखें, या सभी खाली छोड़ दें।',
    )
  return L('Credits have to be a number above 0, such as 4.', 'क्रेडिट 0 से बड़े अंक में लिखें, जैसे 4।')
}
