import { Link } from 'react-router-dom'
import { useI18n } from '../../lib/i18n'
import { setSingleKeysOn, useSingleKeys } from '../../lib/singleKeys'

/** A way out for people whose voice typing or shaking hands set off the shortcuts of one key. */
export function KeysPanel() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const on = useSingleKeys()
  return (
    <section className="panel" id="keys" aria-labelledby="keys-title">
      <h2 id="keys-title">{L('Keyboard', 'कीबोर्ड')}</h2>
      <label className="switch">
        <input
          type="checkbox"
          checked={on}
          aria-describedby="keys-hint"
          onChange={(event) => setSingleKeysOn(event.target.checked)}
        />
        {L('Shortcuts of one key, such as / and G', 'एक कुंजी वाले शॉर्टकट, जैसे / और G')}
      </label>
      <p className="hint" id="keys-hint">
        {L(
          'Switch these off if you dictate text, or if pages open by accident. Search still opens with Ctrl K or ⌘K. Games keep their own keys.',
          'अगर आप बोलकर लिखते हैं या पेज गलती से खुल जाते हैं तो इन्हें बंद करें। खोज Ctrl K या ⌘K से खुलती रहेगी। खेलों की अपनी कुंजियाँ चलती रहेंगी।',
        )}{' '}
        {on ? <Link to="/my-tools">{L('Only the number keys', 'सिर्फ़ अंकों वाली कुंजियाँ')}</Link> : null}
      </p>
    </section>
  )
}
