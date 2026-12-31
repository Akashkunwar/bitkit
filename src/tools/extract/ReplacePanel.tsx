import { useMemo, useState } from 'react'
import { ErrorText } from '../../components/ErrorText'
import { useI18n } from '../../lib/i18n'
import { findReplace } from '../../lib/lines'
import { useShareLink } from '../../lib/shareLink'
import { Result } from './Result'
import { Switch } from './Switch'

type Props = { text: string; setText: (text: string) => void }

export function ReplacePanel({ text, setText }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [find, setFind] = useState('')
  const [replace, setReplace] = useState('')
  const [useRegex, setUseRegex] = useState(false)
  const [caseSensitive, setCaseSensitive] = useState(false)
  useShareLink({
    find: [find, setFind],
    replace: [replace, setReplace],
    useRegex: [useRegex, setUseRegex],
    caseSensitive: [caseSensitive, setCaseSensitive],
  })

  const output = useMemo(() => {
    try {
      return findReplace(text, find, replace, { regex: useRegex, caseSensitive })
    } catch {
      return null
    }
  }, [text, find, replace, useRegex, caseSensitive])

  return (
    <>
      <div className="grid-2">
        <label className="field">
          <span>{L('Find', 'खोजें')}</span>
          <input
            className="text-input"
            value={find}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => setFind(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{L('Replace with', 'इससे बदलें')}</span>
          <input
            className="text-input"
            value={replace}
            autoCapitalize="none"
            spellCheck={false}
            onChange={(event) => setReplace(event.target.value)}
          />
        </label>
      </div>
      <div className="row ext-switches">
        <Switch
          label={L('Match capitals', 'बड़े-छोटे अक्षर मिलाएँ')}
          checked={caseSensitive}
          onChange={setCaseSensitive}
        />
        <Switch label={L('Regular expression', 'रेगुलर एक्सप्रेशन')} checked={useRegex} onChange={setUseRegex} />
      </div>
      {output === null ? (
        <ErrorText>
          {L('This pattern is not complete. Check its brackets.', 'यह पैटर्न अधूरा है। इसके ब्रैकेट देखें।')}
        </ErrorText>
      ) : (
        <Result text={output} source={text} fileName="replaced.txt" onUse={setText} />
      )}
    </>
  )
}
